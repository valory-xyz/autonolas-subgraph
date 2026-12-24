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

// UnixFS Data.Type values (unixfs.proto).
const UNIXFS_RAW: u64 = 0;
const UNIXFS_DIRECTORY: u64 = 1;
const UNIXFS_FILE: u64 = 2;

class ProtoReader {
  bytes: Bytes;
  pos: i32;
  end: i32;
  ok: bool;

  constructor(bytes: Bytes, start: i32, end: i32) {
    this.bytes = bytes;
    this.pos = start;
    this.end = end;
    this.ok = true;
  }

  atEnd(): bool {
    return this.pos >= this.end;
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

  // Returns the start of a length-delimited field and moves past it; -1 if it overruns.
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

const LINK_MALFORMED: i32 = -1;
const LINK_OTHER: i32 = 0;
const LINK_METADATA_FILE: i32 = 1;

// PBLink: Hash = 1 (bytes), Name = 2 (string), Tsize = 3 (varint).
function decodeLink(bytes: Bytes, start: i32, end: i32): i32 {
  let reader = new ProtoReader(bytes, start, end);
  let isMetadata = false;
  while (reader.ok && !reader.atEnd()) {
    let tag = reader.readVarint();
    if (!reader.ok) break;
    let field = tag >> 3;
    let wireType = (tag & 7) as u32;
    if (field == 1 && wireType == WIRE_LENGTH_DELIMITED) {
      reader.readLengthDelimited();
    } else if (field == 2 && wireType == WIRE_LENGTH_DELIMITED) {
      let nameStart = reader.readLengthDelimited();
      if (reader.ok) isMetadata = nameIsMetadataFile(bytes, nameStart, reader.pos);
    } else if (field == 3 && wireType == WIRE_VARINT) {
      reader.readVarint();
    } else {
      return LINK_MALFORMED;
    }
  }
  if (!reader.ok) return LINK_MALFORMED;
  return isMetadata ? LINK_METADATA_FILE : LINK_OTHER;
}

// PBNode: Data = 1 (bytes, at most once), Links = 2 (repeated PBLink). Unknown fields reject.
function decodeDagPbNode(bytes: Bytes): DagPbNode | null {
  let node = new DagPbNode();
  let reader = new ProtoReader(bytes, 0, bytes.length);
  while (reader.ok && !reader.atEnd()) {
    let tag = reader.readVarint();
    if (!reader.ok) break;
    let field = tag >> 3;
    let wireType = (tag & 7) as u32;
    if (wireType != WIRE_LENGTH_DELIMITED) return null;
    let start = reader.readLengthDelimited();
    if (!reader.ok) break;
    if (field == 1) {
      if (node.dataStart >= 0) return null;
      node.dataStart = start;
      node.dataEnd = reader.pos;
    } else if (field == 2) {
      let link = decodeLink(bytes, start, reader.pos);
      if (link == LINK_MALFORMED) return null;
      if (link == LINK_METADATA_FILE) node.hasMetadataLink = true;
    } else {
      return null;
    }
  }
  if (!reader.ok || node.dataStart < 0) return null;
  return node;
}

// UnixFS Data: Type = 1 (varint, required); fields 2-8 are read only to validate the message.
// Returns the type, or -1 if the message is malformed.
function decodeUnixFsType(bytes: Bytes, start: i32, end: i32): i64 {
  let reader = new ProtoReader(bytes, start, end);
  let unixFsType: i64 = -1;
  while (reader.ok && !reader.atEnd()) {
    let tag = reader.readVarint();
    if (!reader.ok) break;
    let field = tag >> 3;
    let wireType = (tag & 7) as u32;
    if (field == 1 && wireType == WIRE_VARINT) {
      unixFsType = reader.readVarint() as i64;
    } else if (field >= 2 && field <= 8) {
      reader.skip(wireType);
    } else {
      return -1;
    }
  }
  if (!reader.ok) return -1;
  return unixFsType;
}

export function classifyRequestFile(content: Bytes): RequestFileKind {
  if (!json.try_fromBytes(content).isError) return RequestFileKind.Json;

  let node = decodeDagPbNode(content);
  if (node === null) return RequestFileKind.RawNonJson;

  let unixFsType = decodeUnixFsType(content, node.dataStart, node.dataEnd);
  if (unixFsType < 0) return RequestFileKind.RawNonJson;

  let type = unixFsType as u64;
  if (type == UNIXFS_DIRECTORY) {
    return node.hasMetadataLink ? RequestFileKind.FolderWithMetadata : RequestFileKind.Unsupported;
  }
  if (type == UNIXFS_FILE || type == UNIXFS_RAW) return RequestFileKind.FileNode;
  return RequestFileKind.Unsupported;
}
