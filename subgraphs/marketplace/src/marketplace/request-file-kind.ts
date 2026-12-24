import { Bytes, json } from '@graphprotocol/graph-ts';

// Classifies the bytes fetched for a request's raw CID (`f01551220<digest>`). A raw-CID fetch
// returns the block as stored: a raw upload is the file itself, a dag-pb upload is the
// protobuf PBNode. Every read is bounds-checked: an abort in a file handler stops indexing.

export enum RequestFileKind {
  Json,
  FolderWithMetadata,
  FileNode,
  // Directory without a metadata.json link, HAMT shard, symlink or any other UnixFS type.
  Unsupported,
  RawNonJson,
}

export const METADATA_FILE_NAME = 'metadata.json';

const WIRE_VARINT: u32 = 0;
const WIRE_LENGTH_DELIMITED: u32 = 2;

// Field numbers (dag-pb.proto, unixfs.proto).
const PBLINK_HASH: u64 = 1;
const PBLINK_NAME: u64 = 2;
const PBLINK_TSIZE: u64 = 3;
const PBNODE_DATA: u64 = 1;
const PBNODE_LINKS: u64 = 2;
const UNIXFS_TYPE: u64 = 1;
const UNIXFS_LAST_FIELD: u64 = 8;

// UnixFS Data.Type values (unixfs.proto).
const UNIXFS_RAW: u64 = 0;
const UNIXFS_DIRECTORY: u64 = 1;
const UNIXFS_FILE: u64 = 2;

class ProtoReader {
  bytes: Bytes;
  pos: i32;
  end: i32;
  ok: bool;
  field: u64 = 0;
  wireType: u32 = 0;

  constructor(bytes: Bytes, start: i32, end: i32) {
    this.bytes = bytes;
    this.pos = start;
    this.end = end;
    this.ok = true;
  }

  // Reads the next tag into `field` and `wireType`; false at the end or once malformed.
  nextField(): bool {
    if (!this.ok || this.pos >= this.end) return false;
    let tag = this.readVarint();
    if (!this.ok) return false;
    this.field = tag >> 3;
    this.wireType = (tag & 7) as u32;
    return true;
  }

  readVarint(): u64 {
    let result: u64 = 0;
    for (let shift: u64 = 0; shift < 64; shift += 7) {
      if (this.pos >= this.end) break;
      let b = this.bytes[this.pos] as u64;
      this.pos++;
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) == 0) return result;
    }
    this.ok = false;
    return 0;
  }

  // Returns the field's start and moves past it; -1 if its length is malformed or overruns.
  readLengthDelimited(): i32 {
    let length = this.readVarint();
    if (!this.ok || length > ((this.end - this.pos) as u64)) {
      this.ok = false;
      return -1;
    }
    let start = this.pos;
    this.pos += length as i32;
    return start;
  }

  skip(wireType: u32): void {
    if (wireType == WIRE_VARINT) {
      this.readVarint();
    } else if (wireType == WIRE_LENGTH_DELIMITED) {
      this.readLengthDelimited();
    } else {
      this.ok = false;
    }
  }
}

class DagPbNode {
  hasMetadataLink: bool = false;
  dataStart: i32 = -1;
  dataEnd: i32 = -1;
}

function nameIsMetadataFile(bytes: Bytes, start: i32, end: i32): bool {
  if (end - start != METADATA_FILE_NAME.length) return false;
  for (let i = 0; i < METADATA_FILE_NAME.length; i++) {
    if ((bytes[start + i] as i32) != METADATA_FILE_NAME.charCodeAt(i)) return false;
  }
  return true;
}

enum LinkKind {
  Malformed,
  Other,
  MetadataFile,
}

function decodeLink(bytes: Bytes, start: i32, end: i32): LinkKind {
  let reader = new ProtoReader(bytes, start, end);
  let isMetadata = false;
  while (reader.nextField()) {
    let field = reader.field;
    let wireType = reader.wireType;
    if (field == PBLINK_HASH && wireType == WIRE_LENGTH_DELIMITED) {
      reader.readLengthDelimited();
    } else if (field == PBLINK_NAME && wireType == WIRE_LENGTH_DELIMITED) {
      let nameStart = reader.readLengthDelimited();
      if (reader.ok) isMetadata = nameIsMetadataFile(bytes, nameStart, reader.pos);
    } else if (field == PBLINK_TSIZE && wireType == WIRE_VARINT) {
      reader.readVarint();
    } else {
      return LinkKind.Malformed;
    }
  }
  if (!reader.ok) return LinkKind.Malformed;
  return isMetadata ? LinkKind.MetadataFile : LinkKind.Other;
}

// Data at most once, Links repeated; unknown fields reject.
function decodeDagPbNode(bytes: Bytes): DagPbNode | null {
  let node = new DagPbNode();
  let reader = new ProtoReader(bytes, 0, bytes.length);
  while (reader.nextField()) {
    let field = reader.field;
    if (reader.wireType != WIRE_LENGTH_DELIMITED) return null;
    let start = reader.readLengthDelimited();
    if (!reader.ok) return null;
    if (field == PBNODE_DATA) {
      if (node.dataStart >= 0) return null;
      node.dataStart = start;
      node.dataEnd = reader.pos;
    } else if (field == PBNODE_LINKS) {
      let link = decodeLink(bytes, start, reader.pos);
      if (link == LinkKind.Malformed) return null;
      if (link == LinkKind.MetadataFile) node.hasMetadataLink = true;
    } else {
      return null;
    }
  }
  if (!reader.ok || node.dataStart < 0) return null;
  return node;
}

const UNIXFS_MALFORMED: i64 = -1;

// Returns Data.Type, or UNIXFS_MALFORMED if it is missing or the message is malformed.
function decodeUnixFsType(bytes: Bytes, start: i32, end: i32): i64 {
  let reader = new ProtoReader(bytes, start, end);
  let unixFsType = UNIXFS_MALFORMED;
  while (reader.nextField()) {
    let field = reader.field;
    let wireType = reader.wireType;
    if (field == UNIXFS_TYPE && wireType == WIRE_VARINT) {
      let type = reader.readVarint();
      // A Type beyond i64 can't be a UnixFS type and would wrap to a negative value.
      unixFsType = type > (i64.MAX_VALUE as u64) ? UNIXFS_MALFORMED : (type as i64);
    } else if (field > UNIXFS_TYPE && field <= UNIXFS_LAST_FIELD) {
      reader.skip(wireType);
    } else {
      return UNIXFS_MALFORMED;
    }
  }
  if (!reader.ok) return UNIXFS_MALFORMED;
  return unixFsType;
}

export function classifyRequestFile(content: Bytes): RequestFileKind {
  if (!json.try_fromBytes(content).isError) return RequestFileKind.Json;

  let node = decodeDagPbNode(content);
  if (node === null) return RequestFileKind.RawNonJson;

  let unixFsType = decodeUnixFsType(content, node.dataStart, node.dataEnd);
  if (unixFsType == UNIXFS_MALFORMED) return RequestFileKind.RawNonJson;

  let type = unixFsType as u64;
  if (type == UNIXFS_DIRECTORY) {
    return node.hasMetadataLink ? RequestFileKind.FolderWithMetadata : RequestFileKind.Unsupported;
  }
  if (type == UNIXFS_FILE || type == UNIXFS_RAW) return RequestFileKind.FileNode;
  return RequestFileKind.Unsupported;
}
