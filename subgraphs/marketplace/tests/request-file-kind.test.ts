import { assert, describe, test, readFile } from "matchstick-as/assembly/index";
import { Bytes } from "@graphprotocol/graph-ts";
import { RequestFileKind, classifyRequestFile } from "../src/marketplace/request-file-kind";
import {
  DAG_PB_FILE,
  DAG_PB_FILE_THEN_CUT_OFF_LINK,
  DAG_PB_FILE_THEN_CUT_OFF_TAG,
  DAG_PB_FILE_WITH_MODE,
  DAG_PB_FILE_WITH_MTIME,
  DAG_PB_FILE_TRUNCATED,
  DAG_PB_FOLDER_CAPITALISED_METADATA,
  DAG_PB_FOLDER_METADATA_FIRST,
  DAG_PB_FOLDER_METADATA_LAST,
  DAG_PB_FOLDER_METADATA_BAK,
  DAG_PB_FOLDER_OTHER,
  DAG_PB_FOLDER_TRUNCATED,
  DAG_PB_FOLDER_WITH_METADATA,
  DAG_PB_DATA_TWICE,
  DAG_PB_HAMT_SHARD,
  DAG_PB_LINK_NAME_AS_VARINT,
  DAG_PB_LINK_UNKNOWN_FIELD,
  DAG_PB_LINKS_AS_VARINT,
  DAG_PB_NO_DATA,
  DAG_PB_UNIXFS_FIXED64_HIDES_FIELDS,
  DAG_PB_UNIXFS_NO_TYPE,
  DAG_PB_UNIXFS_RAW,
  DAG_PB_UNIXFS_TYPE_CUT_OFF,
  DAG_PB_UNIXFS_TYPE_I64_MAX,
  DAG_PB_UNIXFS_TYPE_OVER_I64,
  DAG_PB_SYMLINK,
  DAG_PB_UNIXFS_UNKNOWN_FIELD,
  DAG_PB_UNIXFS_WRONG_WIRE_TYPE,
  DAG_PB_UNKNOWN_FIELD,
  DAG_PB_UNKNOWN_LENGTH_DELIMITED_FIELD,
  RAW_INVALID_UTF8,
  RAW_TEXT,
  VARINT_CUT_OFF_LENGTH,
  VARINT_CUT_OFF_TAG,
  VARINT_OVERFLOW,
} from "./request-file-fixtures";

function assertKind(hex: string, expected: RequestFileKind): void {
  assert.i32Equals(expected, classifyRequestFile(Bytes.fromHexString(hex)));
}

describe("classifyRequestFile", () => {
  test("JSON metadata is Json", () => {
    assert.i32Equals(
      RequestFileKind.Json,
      classifyRequestFile(readFile("tests/ipfs_mocks/mech-request.json"))
    );
  });

  test("dag-pb directory with a metadata.json link is FolderWithMetadata", () => {
    assertKind(DAG_PB_FOLDER_WITH_METADATA, RequestFileKind.FolderWithMetadata);
  });

  test("a metadata.json link is found among several links, first or last", () => {
    assertKind(DAG_PB_FOLDER_METADATA_FIRST, RequestFileKind.FolderWithMetadata);
    assertKind(DAG_PB_FOLDER_METADATA_LAST, RequestFileKind.FolderWithMetadata);
  });

  test("dag-pb directory without a metadata.json link is Unsupported", () => {
    assertKind(DAG_PB_FOLDER_OTHER, RequestFileKind.Unsupported);
  });

  test("link names that only resemble metadata.json are not matched", () => {
    assertKind(DAG_PB_FOLDER_METADATA_BAK, RequestFileKind.Unsupported);
    assertKind(DAG_PB_FOLDER_CAPITALISED_METADATA, RequestFileKind.Unsupported);
  });

  test("dag-pb File and UnixFS Raw nodes are FileNode", () => {
    assertKind(DAG_PB_FILE, RequestFileKind.FileNode);
    assertKind(DAG_PB_UNIXFS_RAW, RequestFileKind.FileNode);
  });

  test("HAMT shard and symlink are Unsupported", () => {
    assertKind(DAG_PB_HAMT_SHARD, RequestFileKind.Unsupported);
    assertKind(DAG_PB_SYMLINK, RequestFileKind.Unsupported);
  });

  test("raw text and invalid UTF-8 are RawNonJson", () => {
    assertKind(RAW_TEXT, RequestFileKind.RawNonJson);
    assertKind(RAW_INVALID_UTF8, RequestFileKind.RawNonJson);
    assertKind("0x", RequestFileKind.RawNonJson);
  });

  test("cut-off dag-pb bytes are RawNonJson", () => {
    assertKind(DAG_PB_FOLDER_TRUNCATED, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_FILE_TRUNCATED, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_FILE_THEN_CUT_OFF_LINK, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_FILE_THEN_CUT_OFF_TAG, RequestFileKind.RawNonJson);
  });

  test("File nodes carrying UnixFS mode or mtime are FileNode", () => {
    assertKind(DAG_PB_FILE_WITH_MODE, RequestFileKind.FileNode);
    assertKind(DAG_PB_FILE_WITH_MTIME, RequestFileKind.FileNode);
  });

  test("PBNode or PBLink fields on the wrong wire type are RawNonJson", () => {
    assertKind(DAG_PB_LINKS_AS_VARINT, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_LINK_NAME_AS_VARINT, RequestFileKind.RawNonJson);
  });

  test("dag-pb without UnixFS data or with unknown fields is RawNonJson", () => {
    assertKind(DAG_PB_NO_DATA, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNKNOWN_FIELD, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNKNOWN_LENGTH_DELIMITED_FIELD, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_LINK_UNKNOWN_FIELD, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNIXFS_UNKNOWN_FIELD, RequestFileKind.RawNonJson);
  });

  test("varints cut off at the end of the bytes or longer than 64 bits are RawNonJson", () => {
    assertKind(VARINT_CUT_OFF_TAG, RequestFileKind.RawNonJson);
    assertKind(VARINT_CUT_OFF_LENGTH, RequestFileKind.RawNonJson);
    assertKind(VARINT_OVERFLOW, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNIXFS_TYPE_CUT_OFF, RequestFileKind.RawNonJson);
  });

  test("UnixFS Data without a Type or with a field on an unsupported wire type is RawNonJson", () => {
    assertKind(DAG_PB_UNIXFS_NO_TYPE, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNIXFS_WRONG_WIRE_TYPE, RequestFileKind.RawNonJson);
    assertKind(DAG_PB_UNIXFS_FIXED64_HIDES_FIELDS, RequestFileKind.RawNonJson);
  });

  test("a UnixFS Type up to i64 max is Unsupported, beyond it RawNonJson", () => {
    assertKind(DAG_PB_UNIXFS_TYPE_I64_MAX, RequestFileKind.Unsupported);
    assertKind(DAG_PB_UNIXFS_TYPE_OVER_I64, RequestFileKind.RawNonJson);
  });

  test("dag-pb with Data twice is RawNonJson", () => {
    assertKind(DAG_PB_DATA_TWICE, RequestFileKind.RawNonJson);
  });
});
