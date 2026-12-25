// Bytes a raw-CID fetch can return for a request file. dag-pb blocks are protobuf PBNode
// (Links = field 2, Data = field 1 holding a UnixFS message); each link points at a
// made-up CIDv0 multihash (0x1220 + 32 × 0xaa) with Tsize 100.

// Directory (UnixFS Type 1) with one link named "metadata.json".
export const DAG_PB_FOLDER_WITH_METADATA =
  "0x12350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d6d657461646174612e6a736f6e18640a020801";
// Directory with links "metadata.json" then "other.json".
export const DAG_PB_FOLDER_METADATA_FIRST =
  "0x12350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d6d657461646174612e6a736f6e186412320a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120a6f746865722e6a736f6e18640a020801";
// Directory with links "a.json" then "metadata.json".
export const DAG_PB_FOLDER_METADATA_LAST =
  "0x122e0a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1206612e6a736f6e186412350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d6d657461646174612e6a736f6e18640a020801";
// Directory with one link named "other.json".
export const DAG_PB_FOLDER_OTHER =
  "0x12320a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120a6f746865722e6a736f6e18640a020801";
// Directory with one link named "metadata.json.bak".
export const DAG_PB_FOLDER_METADATA_BAK =
  "0x12390a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa12116d657461646174612e6a736f6e2e62616b18640a020801";
// Directory with one link named "Metadata.json".
export const DAG_PB_FOLDER_CAPITALISED_METADATA =
  "0x12350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d4d657461646174612e6a736f6e18640a020801";
// File (UnixFS Type 2) holding '{"prompt": "p", "tool": "t"}', filesize 28.
export const DAG_PB_FILE =
  "0x0a220802121c7b2270726f6d7074223a202270222c2022746f6f6c223a202274227d181c";
// UnixFS Type 0 (Raw) holding "abc".
export const DAG_PB_UNIXFS_RAW = "0x0a0708001203616263";
// HAMTShard (UnixFS Type 5, fanout 256) with a link "00metadata.json".
export const DAG_PB_HAMT_SHARD =
  "0x12370a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120f30306d657461646174612e6a736f6e18640a050805308002";
// Symlink (UnixFS Type 4) to "/a".
export const DAG_PB_SYMLINK = "0x0a06080412022f61";
// A metadata.json link but no Data field, so not UnixFS.
export const DAG_PB_NO_DATA =
  "0x12350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d6d657461646174612e6a736f6e1864";
// File node followed by an unknown PBNode field 9.
export const DAG_PB_UNKNOWN_FIELD = "0x0a0208024801";
// Folder whose metadata.json link carries an unknown PBLink field 4.
export const DAG_PB_LINK_UNKNOWN_FIELD =
  "0x12370a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa120d6d657461646174612e6a736f6e186420010a020801";
// File node preceded by an empty unknown length-delimited PBNode field 5.
export const DAG_PB_UNKNOWN_LENGTH_DELIMITED_FIELD = "0x2a000a020802";
// File node with its Data field twice.
export const DAG_PB_DATA_TWICE = "0x0a0208020a020802";
// File node whose UnixFS Data carries an unknown field 9.
export const DAG_PB_UNIXFS_UNKNOWN_FIELD = "0x0a0408024801";
// Valid File Data followed by a Links field whose 10 declared bytes are missing.
export const DAG_PB_FILE_THEN_CUT_OFF_LINK = "0x0a020802120a";
// Valid File Data followed by a tag varint that is cut off.
export const DAG_PB_FILE_THEN_CUT_OFF_TAG = "0x0a02080280";
// File node carrying UnixFS mode (field 7).
export const DAG_PB_FILE_WITH_MODE = "0x0a0408023800";
// File node carrying an empty UnixFS mtime (field 8).
export const DAG_PB_FILE_WITH_MTIME = "0x0a0408024200";
// PBNode Links sent as a varint, then File Data.
export const DAG_PB_LINKS_AS_VARINT = "0x10000a020802";
// Directory whose one link has an empty Hash, Tsize 0 and its Name sent as a varint.
export const DAG_PB_LINK_NAME_AS_VARINT = "0x12060a00100018000a020801";
// DAG_PB_FOLDER_WITH_METADATA cut off inside the link's hash.
export const DAG_PB_FOLDER_TRUNCATED =
  "0x12350a221220aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
// DAG_PB_FILE cut off inside the file data.
export const DAG_PB_FILE_TRUNCATED = "0x0a220802121c7b2270726f6d";
// A lone continuation byte: the first tag's varint is cut off.
export const VARINT_CUT_OFF_TAG = "0x80";
// A Data tag whose length varint is cut off.
export const VARINT_CUT_OFF_LENGTH = "0x0a80";
// File node whose Data tag is an 11-byte varint: decodes as a valid node only past 64 bits.
export const VARINT_OVERFLOW = "0x8a80808080808080808000020802";
// UnixFS Data whose Type varint is cut off: reads as Type 0 (Raw) if the cut-off is ignored.
export const DAG_PB_UNIXFS_TYPE_CUT_OFF = "0x0a020882";
// File node whose fixed64 filesize hides valid field-2 tags if the wire type is skipped silently.
export const DAG_PB_UNIXFS_FIXED64_HIDES_FIELDS = "0x0a0b0802191000100010001000";
// UnixFS Type 2^63-1: the largest i64, an unknown UnixFS type.
export const DAG_PB_UNIXFS_TYPE_I64_MAX = "0x0a0a08ffffffffffffffff7f";
// UnixFS Type 2^63: wraps to a negative i64 unless rejected.
export const DAG_PB_UNIXFS_TYPE_OVER_I64 = "0x0a0b0880808080808080808001";
// UnixFS Data with Data "abc" but no Type field.
export const DAG_PB_UNIXFS_NO_TYPE = "0x0a051203616263";
// File node whose UnixFS filesize (field 3) is sent with wire type 1 (fixed64).
export const DAG_PB_UNIXFS_WRONG_WIRE_TYPE = "0x0a0b0802190000000000000000";
// "Will it rain tomorrow?"
export const RAW_TEXT = "0x57696c6c206974207261696e20746f6d6f72726f773f";
export const RAW_INVALID_UTF8 = "0xfffe0080";
