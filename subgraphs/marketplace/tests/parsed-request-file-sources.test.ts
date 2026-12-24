import { assert, clearStore, dataSourceMock, readFile, test } from "matchstick-as/assembly/index";
import { Bytes, DataSourceContext } from "@graphprotocol/graph-ts";
import { handleParsedRequest } from "../src/marketplace/parsed-request-file";
import {
  DAG_PB_FILE,
  DAG_PB_FILE_TRUNCATED,
  DAG_PB_FOLDER_CAPITALISED_METADATA,
  DAG_PB_FOLDER_METADATA_BAK,
  DAG_PB_FOLDER_OTHER,
  DAG_PB_FOLDER_TRUNCATED,
  DAG_PB_FOLDER_WITH_METADATA,
  DAG_PB_HAMT_SHARD,
  DAG_PB_SYMLINK,
  RAW_INVALID_UTF8,
  RAW_TEXT,
} from "./request-file-fixtures";

const UNHANDLED_TYPE = "[unhandled type]";
const MECH_REQUEST = "tests/ipfs_mocks/mech-request.json";

// The first source's context, as queueRequestFile writes it.
function firstFetch(requestId: string, baseHash: string): void {
  let ctx = new DataSourceContext();
  ctx.setString("requestId", requestId);
  ctx.setString("baseHash", baseHash);
  ctx.setString("fetch", "raw");
  dataSourceMock.setContext(ctx);
}

// A follow-up's context, and that of sources a graft copies from v6.4.1: no `fetch`.
function followUp(requestId: string, baseHash: string): void {
  let ctx = new DataSourceContext();
  ctx.setString("requestId", requestId);
  ctx.setString("baseHash", baseHash);
  dataSourceMock.setContext(ctx);
}

function handleHex(hex: string): void {
  handleParsedRequest(Bytes.fromHexString(hex));
}

function assertUnhandled(requestId: string): void {
  assert.fieldEquals("ParsedRequest", requestId, "prompt", UNHANDLED_TYPE);
  assert.fieldEquals("ParsedRequest", requestId, "tool", UNHANDLED_TYPE);
}

// Matchstick 0.6 retains spawned data sources across tests even after clearStore(), so the
// source-count assertions run as one scenario in their own test module.
test("first fetch parses JSON and raw bytes, and queues at most one dag-pb follow-up", () => {
  clearStore();

  // Raw JSON upload: parsed directly, no follow-up.
  firstFetch("0x01", "f01701220a1");
  handleParsedRequest(readFile(MECH_REQUEST));
  assert.fieldEquals("ParsedRequest", "0x01", "tool", "prediction-request-rag");
  assert.fieldEquals("ParsedRequest", "0x01", "hash", "f01701220a1");
  assert.dataSourceCount("ParsedRequestFile", 0);

  // Folder with metadata.json: one follow-up on <baseHash>/metadata.json, nothing recorded yet.
  firstFetch("0x02", "f01701220a2");
  handleHex(DAG_PB_FOLDER_WITH_METADATA);
  assert.notInStore("ParsedRequest", "0x02");
  assert.dataSourceCount("ParsedRequestFile", 1);
  assert.dataSourceExists("ParsedRequestFile", "f01701220a2/metadata.json");

  // That follow-up resolves to metadata.json and is parsed as before.
  followUp("0x02", "f01701220a2");
  handleParsedRequest(readFile(MECH_REQUEST));
  assert.fieldEquals("ParsedRequest", "0x02", "tool", "prediction-request-rag");
  assert.fieldEquals("ParsedRequest", "0x02", "hash", "f01701220a2");

  // dag-pb file node: one follow-up on <baseHash>.
  firstFetch("0x03", "f01701220a3");
  handleHex(DAG_PB_FILE);
  assert.notInStore("ParsedRequest", "0x03");
  assert.dataSourceCount("ParsedRequestFile", 2);
  assert.dataSourceExists("ParsedRequestFile", "f01701220a3");

  // Folders without an exact metadata.json link, HAMT shards and symlinks: nothing at all.
  const unsupported: string[] = [
    DAG_PB_FOLDER_OTHER,
    DAG_PB_FOLDER_METADATA_BAK,
    DAG_PB_FOLDER_CAPITALISED_METADATA,
    DAG_PB_HAMT_SHARD,
    DAG_PB_SYMLINK,
  ];
  for (let i = 0; i < unsupported.length; i++) {
    const requestId = "0x1" + i.toString();
    firstFetch(requestId, "f01701220b" + i.toString());
    handleHex(unsupported[i]);
    assert.notInStore("ParsedRequest", requestId);
  }
  assert.dataSourceCount("ParsedRequestFile", 2);

  // Raw non-JSON and cut-off dag-pb bytes: recorded as [unhandled type], no follow-up.
  firstFetch("0x20", "f01701220c0");
  handleHex(RAW_TEXT);
  assert.fieldEquals("ParsedRequest", "0x20", "content", "Will it rain tomorrow?");
  assertUnhandled("0x20");

  const rawNonJson: string[] = [RAW_INVALID_UTF8, DAG_PB_FOLDER_TRUNCATED, DAG_PB_FILE_TRUNCATED];
  for (let i = 0; i < rawNonJson.length; i++) {
    const requestId = "0x2" + (i + 1).toString();
    firstFetch(requestId, "f01701220c" + (i + 1).toString());
    handleHex(rawNonJson[i]);
    assertUnhandled(requestId);
  }
  assert.dataSourceCount("ParsedRequestFile", 2);

  // Without `fetch` (a follow-up or a source copied by the graft) bytes are never classified.
  followUp("0x30", "f01701220d0");
  handleHex(DAG_PB_FOLDER_WITH_METADATA);
  assertUnhandled("0x30");
  assert.dataSourceCount("ParsedRequestFile", 2);

  // A request that already has a ParsedRequest is a no-op, even on folder bytes.
  firstFetch("0x01", "f01701220a1");
  handleHex(DAG_PB_FOLDER_WITH_METADATA);
  assert.dataSourceCount("ParsedRequestFile", 2);

  // A context missing either request key is skipped rather than aborting.
  dataSourceMock.setContext(new DataSourceContext());
  handleParsedRequest(readFile(MECH_REQUEST));
  let onlyRequestId = new DataSourceContext();
  onlyRequestId.setString("requestId", "0x40");
  dataSourceMock.setContext(onlyRequestId);
  handleParsedRequest(readFile(MECH_REQUEST));
  let onlyBaseHash = new DataSourceContext();
  onlyBaseHash.setString("baseHash", "f01701220e0");
  dataSourceMock.setContext(onlyBaseHash);
  handleParsedRequest(readFile(MECH_REQUEST));
  assert.notInStore("ParsedRequest", "0x40");
  assert.entityCount("ParsedRequest", 7);

  clearStore();
  dataSourceMock.resetValues();
});
