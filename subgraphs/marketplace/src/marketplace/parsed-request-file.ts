import { Bytes, dataSource, log } from '@graphprotocol/graph-ts';

import { ParsedRequest } from '../../generated/schema';
import { METADATA_FILE_NAME, RequestFileKind, classifyRequestFile } from './request-file-kind';
import {
  CTX_BASE_HASH,
  CTX_FETCH,
  CTX_REQUEST_ID,
  parseRequestPayload,
  queueRequestFollowUp,
} from './request-metadata';

/**
 * Offchain file-data-source handler for a request's IPFS metadata.
 *
 * Each request queues one source on its raw CID (`queueRequestFile`, context carries
 * `fetch`). Those bytes are classified: JSON and raw non-JSON are parsed here; a dag-pb
 * folder with a metadata.json link or a dag-pb file node queues one follow-up on the dag-pb
 * CID (context without `fetch`), whose bytes are parsed as metadata. Sources without `fetch`
 * (follow-ups, and pending sources a graft copied from an older version) are parsed as-is.
 * graph-node fetches in the BACKGROUND, so an unavailable file never blocks a chain handler.
 *
 * Runs in its own causality region: it may only write entities declared for this template
 * (ParsedRequest) and cannot touch chain entities (Global/Sender/Request). The former
 * `totalPredictRequests` counter therefore no longer lives here — it is derivable from
 * `ParsedRequest.questionTitle` (count of non-empty). Parsing is shared with the chain path
 * via request-metadata.ts. `content` is the fetched file bytes.
 */
export function handleParsedRequest(content: Bytes): void {
  let ctx = dataSource.context();
  if (!ctx.isSet(CTX_REQUEST_ID) || !ctx.isSet(CTX_BASE_HASH)) {
    log.warning('ParsedRequestFile has no request context, skipping', []);
    return;
  }
  let requestId = ctx.getString(CTX_REQUEST_ID);
  let baseHash = ctx.getString(CTX_BASE_HASH);

  // Guard against a repeat invocation in this causality region.
  if (ParsedRequest.load(requestId) !== null) {
    return;
  }

  if (ctx.isSet(CTX_FETCH)) {
    let kind = classifyRequestFile(content);
    if (kind == RequestFileKind.FolderWithMetadata) {
      queueRequestFollowUp(requestId, baseHash, baseHash + '/' + METADATA_FILE_NAME);
      return;
    }
    if (kind == RequestFileKind.FileNode) {
      queueRequestFollowUp(requestId, baseHash, baseHash);
      return;
    }
    if (kind == RequestFileKind.Unsupported) {
      log.warning('Request {} file {} is a dag-pb node without request metadata, skipping', [
        requestId,
        baseHash,
      ]);
      return;
    }
  }

  let payload = parseRequestPayload(content);

  let parsedRequest = new ParsedRequest(requestId);
  parsedRequest.hash = baseHash;
  parsedRequest.request = requestId;
  parsedRequest.content = payload.content;
  parsedRequest.prompt = payload.prompt;
  parsedRequest.tool = payload.tool;
  parsedRequest.questionTitle = payload.questionTitle;
  parsedRequest.save();
}
