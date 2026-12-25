import { Bytes, DataSourceContext, JSONValueKind, json } from '@graphprotocol/graph-ts';

import { ParsedRequestFile } from '../../generated/templates';

// Chain-free helpers shared by the chain mappings and the file handler, so the two never
// drift; nothing here touches entities or contracts, so either causality region may import it.

// DataSourceContext keys. `getString` on a missing key aborts, so the reader checks `isSet`.
export const CTX_REQUEST_ID = 'requestId';
export const CTX_BASE_HASH = 'baseHash';
// Set only on a request's first source, whose bytes must be classified before parsing.
export const CTX_FETCH = 'fetch';
export const FETCH_RAW = 'raw';

// CIDv1 base16 prefixes for a sha2-256 digest: dag-pb (what consumers see) and raw (fetch).
export const DAG_PB_CID_PREFIX = 'f01701220';
export const RAW_CID_PREFIX = 'f01551220';

export function toDagPbCid(digest: Bytes): string {
  return DAG_PB_CID_PREFIX + digest.toHexString().slice(2);
}

export function toRawCid(digest: Bytes): string {
  return RAW_CID_PREFIX + digest.toHexString().slice(2);
}

function requestFileContext(requestId: string, baseHash: string): DataSourceContext {
  let ctx = new DataSourceContext();
  ctx.setString(CTX_REQUEST_ID, requestId);
  ctx.setString(CTX_BASE_HASH, baseHash);
  return ctx;
}

export function firstRequestFileContext(requestId: string, digest: Bytes): DataSourceContext {
  let ctx = requestFileContext(requestId, toDagPbCid(digest));
  ctx.setString(CTX_FETCH, FETCH_RAW);
  return ctx;
}

// The one source a request queues on the chain side: its raw CID, whatever the upload layout.
export function queueRequestFile(requestId: string, digest: Bytes): void {
  ParsedRequestFile.createWithContext(toRawCid(digest), firstRequestFileContext(requestId, digest));
}

// A dag-pb follow-up queued by the file handler; its bytes are parsed, not classified again.
export function queueRequestFollowUp(requestId: string, baseHash: string, path: string): void {
  ParsedRequestFile.createWithContext(path, requestFileContext(requestId, baseHash));
}

export const UNHANDLED_TYPE = '[unhandled type]';

// Known closing delimiters that follow the question's closing quote in prompt templates.
// Add new entries here when the prompt template changes.
const QUESTION_CLOSING_DELIMITERS: string[] = [
  '" and the', // 'With the given question "..." and the `yes` option...'
];

export function extractQuestionTitle(prompt: string): string {
  const marker = 'With the given question';
  const markerIndex = prompt.indexOf(marker);
  if (markerIndex === -1) return '';

  const afterMarker = prompt.slice(markerIndex + marker.length);
  const firstQuote = afterMarker.indexOf('"');
  if (firstQuote === -1) return '';

  // Try each closing delimiter pattern, pick the earliest match.
  // This handles questions with inner quotes like: "Will Trump say "Crypto"?"
  let closingIndex: i32 = -1;
  for (let i = 0; i < QUESTION_CLOSING_DELIMITERS.length; i++) {
    const idx = afterMarker.indexOf(QUESTION_CLOSING_DELIMITERS[i], firstQuote + 1);
    if (idx !== -1 && (closingIndex === -1 || idx < closingIndex)) {
      closingIndex = idx;
    }
  }
  if (closingIndex === -1) return '';

  return afterMarker.slice(firstQuote + 1, closingIndex);
}

export class RequestPayload {
  content: string;
  prompt: string;
  tool: string;
  questionTitle: string;

  constructor(content: string, prompt: string, tool: string, questionTitle: string) {
    this.content = content;
    this.prompt = prompt;
    this.tool = tool;
    this.questionTitle = questionTitle;
  }
}

// Parse request metadata bytes into content/prompt/tool/questionTitle. `content` is always
// kept; prompt/tool default to UNHANDLED_TYPE and questionTitle to '' on invalid or unexpected
// JSON, so the resulting ParsedRequest always satisfies the String! schema fields.
export function parseRequestPayload(data: Bytes): RequestPayload {
  let payload = new RequestPayload(data.toString(), UNHANDLED_TYPE, UNHANDLED_TYPE, '');

  let result = json.try_fromBytes(data);
  if (result.isError) {
    return payload;
  }

  let value = result.value;
  if (value.kind !== JSONValueKind.OBJECT) {
    return payload;
  }

  let obj = value.toObject();
  let promptValue = obj.get('prompt');
  if (promptValue !== null && promptValue.kind === JSONValueKind.STRING) {
    payload.prompt = promptValue.toString();
    payload.questionTitle = extractQuestionTitle(payload.prompt);
  }

  let toolValue = obj.get('tool');
  if (toolValue !== null && toolValue.kind === JSONValueKind.STRING) {
    payload.tool = toolValue.toString();
  }

  return payload;
}
