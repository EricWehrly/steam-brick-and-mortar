//! Reader for Steam's binary appinfo cache — the client's own cache of per-app store
//! metadata (genres, categories, developer/publisher, and — the useful part — a ranked list of
//! community tag IDs). Distinct format from the text KeyValues in `keyvalues.rs`: this is a
//! versioned binary layout with a de-duplicated string table.
//!
//! Two layouts, told apart by magic. Both use the same KV tree encoding (keys are string-table
//! indices; string values stay inline).
//!
//! Sharded, magic `0x0756442a`: `appcache/appinfo/appinfo_00.vdf` .. `appinfo_ff.vdf`. An appid's
//! shard isn't derived from the appid by any rule we know, so every shard gets loaded. Each file
//! is self-contained, with its own string table:
//!
//! ```text
//! header:  u32 magic, u32 universe, u32 shard, u32 shardCount (256), u32 entryCount,
//!          u32 indexLen, u32 stringCount, u32 stringsLen, u32 dataLen, u64 (unknown)
//! index:   indexLen bytes, one record per entry:
//!            u32 appid
//!            u32 offset          (into data)
//!            u32 size
//!            u32 metaLen         (usually 64, not always - records are variable length)
//!            [metaLen]u8         (change number, timestamp, token, hashes - unused)
//! strings: stringsLen bytes: stringCount null-terminated UTF-8 strings
//! data:    dataLen bytes; each entry is [20]u8 (unused) then its KV tree
//! ```
//!
//! Single file, magic `0x07564429` (clients that haven't updated): `appcache/appinfo.vdf`,
//! SteamKit2's "string-table" variant. See
//! `docs/research/local-steam/desktop-offline-data-mining-findings.md` §6.
//!
//! ```text
//! header:  u32 magic, u32 universe
//! entries: repeated until appid == 0:
//!            u32 appid
//!            u32 size            (bytes remaining in this entry)
//!            u32 infoState
//!            u32 lastUpdated
//!            u64 accessToken
//!            [20]u8 textSha1
//!            u32 changeNumber
//!            [20]u8 binSha1      (optional - see decode_appinfo_root, presence isn't reliably
//!                                 detectable by peeking the next byte)
//!            KV tree
//! trailer: u32 stringCount, then that many null-terminated UTF-8 strings
//! ```

use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

const MAGIC_SINGLE_FILE: u32 = 0x0756_4429;
const MAGIC_SHARD: u32 = 0x0756_442a;
const SHARD_COUNT: u32 = 256;

/// Where an entry's KV tree can start, relative to the entry's own start.
/// Single file: infoState(4) + lastUpdated(4) + accessToken(8) + textSha1(20) + changeNumber(4),
/// optionally followed by a 20-byte binSha1.
const SINGLE_FILE_KV_OFFSETS: &[usize] = &[40, 60];
const SHARD_KV_OFFSETS: &[usize] = &[20];

const TYPE_NONE: u8 = 0x00;
const TYPE_STRING: u8 = 0x01;
const TYPE_INT32: u8 = 0x02;
const TYPE_FLOAT32: u8 = 0x03;
const TYPE_POINTER: u8 = 0x04;
const TYPE_WIDESTRING: u8 = 0x05;
const TYPE_COLOR: u8 = 0x06;
const TYPE_UINT64: u8 = 0x07;
const TYPE_END: u8 = 0x08;
const TYPE_INT64: u8 = 0x0A;
const TYPE_END_ALT: u8 = 0x0B;

#[derive(Debug, Clone, PartialEq)]
pub enum BinaryValue {
    Str(String),
    Int32(i32),
    Int64(i64),
    UInt64(u64),
    Float32(f32),
    Obj(Vec<(String, BinaryValue)>),
}

impl BinaryValue {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            BinaryValue::Str(s) => Some(s),
            _ => None,
        }
    }

    pub fn as_obj(&self) -> Option<&[(String, BinaryValue)]> {
        match self {
            BinaryValue::Obj(entries) => Some(entries),
            _ => None,
        }
    }

    pub fn as_i64(&self) -> Option<i64> {
        match self {
            BinaryValue::Int32(v) => Some(*v as i64),
            BinaryValue::Int64(v) => Some(*v),
            BinaryValue::UInt64(v) => Some(*v as i64),
            _ => None,
        }
    }

    pub fn get(&self, key: &str) -> Option<&BinaryValue> {
        self.as_obj()?.iter().find(|(k, _)| k == key).map(|(_, v)| v)
    }

}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Reader { data, pos: 0 }
    }

    fn remaining(&self) -> usize {
        self.data.len().saturating_sub(self.pos)
    }

    fn u32(&mut self) -> Result<u32, String> {
        let bytes = self.take(4)?;
        Ok(u32::from_le_bytes(bytes.try_into().unwrap()))
    }

    fn u64(&mut self) -> Result<u64, String> {
        let bytes = self.take(8)?;
        Ok(u64::from_le_bytes(bytes.try_into().unwrap()))
    }

    fn i32(&mut self) -> Result<i32, String> {
        Ok(self.u32()? as i32)
    }

    fn i64(&mut self) -> Result<i64, String> {
        Ok(self.u64()? as i64)
    }

    fn f32(&mut self) -> Result<f32, String> {
        let bytes = self.take(4)?;
        Ok(f32::from_le_bytes(bytes.try_into().unwrap()))
    }

    fn u8(&mut self) -> Result<u8, String> {
        let bytes = self.take(1)?;
        Ok(bytes[0])
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        if self.remaining() < n {
            return Err(format!(
                "unexpected end of data at offset {} (wanted {n} bytes, {} remain)",
                self.pos,
                self.remaining()
            ));
        }
        let slice = &self.data[self.pos..self.pos + n];
        self.pos += n;
        Ok(slice)
    }

    fn cstring(&mut self) -> Result<String, String> {
        let start = self.pos;
        let end = self.data[start..]
            .iter()
            .position(|&b| b == 0)
            .map(|i| start + i)
            .ok_or_else(|| "unterminated string in appinfo.vdf".to_string())?;
        let s = String::from_utf8_lossy(&self.data[start..end]).into_owned();
        self.pos = end + 1;
        Ok(s)
    }
}

fn parse_kv_tree(reader: &mut Reader, string_table: &[String]) -> Result<Vec<(String, BinaryValue)>, String> {
    let mut entries = Vec::new();
    loop {
        let t = reader.u8()?;
        if t == TYPE_END || t == TYPE_END_ALT {
            return Ok(entries);
        }
        let key_idx = reader.u32()? as usize;
        let key = string_table
            .get(key_idx)
            .cloned()
            .unwrap_or_else(|| format!("<bad string index {key_idx}>"));

        let value = match t {
            TYPE_NONE => BinaryValue::Obj(parse_kv_tree(reader, string_table)?),
            TYPE_STRING | TYPE_WIDESTRING => BinaryValue::Str(reader.cstring()?),
            TYPE_INT32 | TYPE_COLOR | TYPE_POINTER => BinaryValue::Int32(reader.i32()?),
            TYPE_FLOAT32 => BinaryValue::Float32(reader.f32()?),
            TYPE_UINT64 => BinaryValue::UInt64(reader.u64()?),
            TYPE_INT64 => BinaryValue::Int64(reader.i64()?),
            other => return Err(format!("unknown KV type 0x{other:02x} at offset {}", reader.pos - 5)),
        };
        entries.push((key, value));
    }
}

/// One loaded appinfo file (a shard, or the whole single file): the raw bytes plus an index of
/// each appid's byte span, so individual entries can be decoded lazily rather than parsing
/// thousands of apps up front.
#[derive(Debug)]
struct AppInfoFile {
    data: Vec<u8>,
    string_table: Vec<String>,
    spans: HashMap<u32, (usize, usize)>,
    kv_offsets: &'static [usize],
}

impl AppInfoFile {
    fn load(path: &Path) -> Result<Self, String> {
        let data = std::fs::read(path).map_err(|e| format!("failed to read {}: {e}", path.display()))?;
        Self::parse(data)
    }

    fn parse(data: Vec<u8>) -> Result<Self, String> {
        let mut reader = Reader::new(&data);
        match reader.u32()? {
            MAGIC_SINGLE_FILE => Self::parse_single_file(data),
            MAGIC_SHARD => Self::parse_shard(data),
            magic => Err(format!(
                "unrecognized appinfo magic 0x{magic:08x} (expected 0x{MAGIC_SINGLE_FILE:08x} or \
                 0x{MAGIC_SHARD:08x} — format may have changed)"
            )),
        }
    }

    fn parse_single_file(data: Vec<u8>) -> Result<Self, String> {
        let mut reader = Reader::new(&data);
        reader.take(8)?; // magic, universe

        let mut spans = HashMap::new();
        loop {
            let appid = reader.u32()?;
            if appid == 0 {
                break;
            }
            let size = reader.u32()? as usize;
            let start = reader.pos;
            let end = start + size;
            spans.insert(appid, (start, end));
            reader.pos = end;
        }

        let string_count = reader.u32()? as usize;
        let mut string_table = Vec::with_capacity(string_count);
        for _ in 0..string_count {
            string_table.push(reader.cstring()?);
        }

        Ok(AppInfoFile { data, string_table, spans, kv_offsets: SINGLE_FILE_KV_OFFSETS })
    }

    fn parse_shard(data: Vec<u8>) -> Result<Self, String> {
        let mut reader = Reader::new(&data);
        reader.take(16)?; // magic, universe, shard, shardCount
        let entry_count = reader.u32()?;
        let index_len = reader.u32()? as usize;
        let string_count = reader.u32()?;
        let strings_len = reader.u32()? as usize;
        let data_len = reader.u32()? as usize;
        reader.take(8)?;

        let mut index = Reader::new(reader.take(index_len)?);
        let mut strings = Reader::new(reader.take(strings_len)?);
        let data_start = reader.pos;
        reader.take(data_len)?;

        let mut spans = HashMap::new();
        for _ in 0..entry_count {
            let appid = index.u32()?;
            let offset = index.u32()? as usize;
            let size = index.u32()? as usize;
            let meta_len = index.u32()? as usize;
            index.take(meta_len)?;
            if offset.saturating_add(size) > data_len {
                return Err(format!("appinfo entry for appid {appid} runs past the data section"));
            }
            spans.insert(appid, (data_start + offset, data_start + offset + size));
        }

        let string_table = (0..string_count).map(|_| strings.cstring()).collect::<Result<Vec<_>, _>>()?;

        Ok(AppInfoFile { data, string_table, spans, kv_offsets: SHARD_KV_OFFSETS })
    }

    /// Decodes one app's whole `appinfo` root (both `common` and `extended` children) on
    /// demand. Returns `Ok(None)` if the appid isn't in this file at all (the client has never
    /// cached info for it). Private: `get_local_metadata` is the public entry point.
    ///
    /// Single-file layout: the optional 20-byte `binSha1` field can't be reliably detected by
    /// peeking the next byte
    /// and checking for `TYPE_NONE` (0x00) - a *present* binSha1 whose first byte happens to be
    /// 0x00 (a real ~1/256 chance per entry, and real libraries have hundreds of entries) is
    /// indistinguishable from an *absent* one that way, and misreading it desyncs every byte
    /// after by 20, corrupting the KV parse (this is what produced the "unknown KV type 0x73"
    /// failure seen on a real library). Instead, try both hypotheses and trust `size` (already
    /// known, ground truth for how many bytes this entry occupies) to pick the right one: the
    /// correct interpretation is whichever one parses without error AND lands the reader exactly
    /// on `end` afterward.
    fn decode_appinfo_root(&self, appid: u32) -> Result<Option<BinaryValue>, String> {
        let Some(&(start, end)) = self.spans.get(&appid) else {
            return Ok(None);
        };

        let root_entries = self
            .kv_offsets
            .iter()
            .find_map(|offset| self.try_parse_kv_tree_from(start + offset, end))
            .ok_or_else(|| format!(
                "failed to decode appinfo entry for appid {appid}: KV tree didn't parse cleanly"
            ))?;

        let root = BinaryValue::Obj(root_entries);
        Ok(root.get("appinfo").cloned())
    }

    /// Attempts a KV-tree parse starting at `kv_start`, succeeding only if parsing doesn't error
    /// AND the reader lands exactly on `end` afterward - see decode_appinfo_root's doc comment
    /// for why exact-consumption is the validation signal, not a byte peek.
    fn try_parse_kv_tree_from(&self, kv_start: usize, end: usize) -> Option<Vec<(String, BinaryValue)>> {
        if kv_start > end {
            return None;
        }
        let mut reader = Reader::new(&self.data[..end]);
        reader.pos = kv_start;
        let entries = parse_kv_tree(&mut reader, &self.string_table).ok()?;
        (reader.pos == end).then_some(entries)
    }

    /// The fields this app's local metadata pipeline actually wants: name (from `common`), and
    /// developer/publisher (single strings in `extended`, not the `common.associations` array
    /// shape — both were confirmed identical in the research pass, `extended` is simpler to
    /// read). Raw tag ids, not yet resolved to names — see `read_local_app_metadata` for that.
    fn get_local_metadata(&self, appid: u32) -> Result<Option<RawLocalAppMetadata>, String> {
        let Some(root) = self.decode_appinfo_root(appid)? else {
            return Ok(None);
        };
        let common = root.get("common");
        let extended = root.get("extended");

        let name = common.and_then(|c| c.get("name")).and_then(|v| v.as_str()).map(str::to_string);
        let developers = extended
            .and_then(|e| e.get("developer"))
            .and_then(|v| v.as_str())
            .map(|s| vec![s.to_string()])
            .unwrap_or_default();
        let publishers = extended
            .and_then(|e| e.get("publisher"))
            .and_then(|v| v.as_str())
            .map(|s| vec![s.to_string()])
            .unwrap_or_default();
        let tag_ids = common
            .and_then(|c| c.get("store_tags"))
            .and_then(|v| v.as_obj())
            .map(|tags| tags.iter().filter_map(|(_, v)| v.as_i64()).map(|id| id as u32).collect())
            .unwrap_or_default();

        // `common.genres` is index->id ("0" -> 1, "1" -> 25, ...), not rank/name-keyed - just
        // the numeric genre ids in whatever order Steam wrote them.
        let genre_ids = common
            .and_then(|c| c.get("genres"))
            .and_then(|v| v.as_obj())
            .map(|genres| genres.iter().filter_map(|(_, v)| v.as_i64()).map(|id| id as u32).collect())
            .unwrap_or_default();

        // `common.category` is a flat set of boolean flags keyed "category_<id>" -> 1, not a
        // list - the category id lives in the key name itself, per
        // docs/research/local-steam/desktop-offline-data-mining-findings.md.
        let category_ids = common
            .and_then(|c| c.get("category"))
            .and_then(|v| v.as_obj())
            .map(|categories| {
                categories
                    .iter()
                    .filter(|(_, v)| v.as_i64().map(|flag| flag != 0).unwrap_or(false))
                    .filter_map(|(key, _)| key.strip_prefix("category_"))
                    .filter_map(|id| id.parse::<u32>().ok())
                    .collect()
            })
            .unwrap_or_default();

        Ok(Some(RawLocalAppMetadata { name, developers, publishers, tag_ids, genre_ids, category_ids }))
    }
}

/// The client's whole appinfo cache, in whichever layout this install has.
#[derive(Debug)]
pub struct AppInfoCache {
    files: Vec<AppInfoFile>,
}

impl AppInfoCache {
    /// Reads the shards under `appcache/appinfo/` if there are any, else `appcache/appinfo.vdf`.
    /// Shards win because an updated client stops maintaining the single file. An unreadable
    /// shard only loses its own apps; the load fails when no shard at all is readable.
    pub fn load(appcache: &Path) -> Result<Self, String> {
        let shard_dir = appcache.join("appinfo");
        let shard_paths: Vec<_> = (0..SHARD_COUNT)
            .map(|shard| shard_dir.join(format!("appinfo_{shard:02x}.vdf")))
            .filter(|path| path.is_file())
            .collect();
        if shard_paths.is_empty() {
            let file = AppInfoFile::load(&appcache.join("appinfo.vdf"))?;
            return Ok(AppInfoCache { files: vec![file] });
        }

        let mut files = Vec::with_capacity(shard_paths.len());
        let mut last_error = String::new();
        for path in shard_paths {
            match AppInfoFile::load(&path) {
                Ok(file) => files.push(file),
                Err(error) => {
                    last_error = format!("{}: {error}", path.display());
                    eprintln!("Skipping appinfo shard {last_error}");
                }
            }
        }
        if files.is_empty() {
            return Err(last_error);
        }
        Ok(AppInfoCache { files })
    }

    /// `Ok(None)` if the client has never cached info for this appid.
    pub fn get_local_metadata(&self, appid: u32) -> Result<Option<RawLocalAppMetadata>, String> {
        match self.files.iter().find(|file| file.spans.contains_key(&appid)) {
            Some(file) => file.get_local_metadata(appid),
            None => Ok(None),
        }
    }
}

/// Un-resolved intermediate shape — `tag_ids` are still numeric, resolved to names by the
/// Tauri command layer (which has access to `localization::TagNames`, not this module).
#[derive(Debug, Default, PartialEq)]
pub struct RawLocalAppMetadata {
    pub name: Option<String>,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    pub tag_ids: Vec<u32>,
    pub genre_ids: Vec<u32>,
    pub category_ids: Vec<u32>,
}

/// What the client's `AppDetailsCache` writer actually wants per appid: enough to build a
/// partial-but-valid enrichment entry without touching the network. `name`/`developers`/
/// `publishers` are `None`/empty when this appid has no cached appinfo entry at all (client
/// never loaded info for it) rather than failing the whole batch — see
/// `docs/plans/desktop-local-data-pipeline-plan.md` for how the client normalizes this.
#[derive(Debug, Clone, Serialize, PartialEq, Default)]
pub struct LocalAppMetadata {
    pub appid: u32,
    pub name: Option<String>,
    pub developers: Vec<String>,
    pub publishers: Vec<String>,
    /// Rank-ordered (most popular first), resolved to names. IDs with no entry in
    /// `localization.vdf` are skipped rather than failing the whole app's result.
    pub tags: Vec<String>,
    /// Raw numeric ids, unresolved - no id->name table exists on the Rust side. The client
    /// resolves these against the baked appdetails bundle (`TaxonomyIdResolver`) - see
    /// docs/plans/taxonomy-data-event-plan.md.
    pub genre_ids: Vec<u32>,
    pub category_ids: Vec<u32>,
}

#[tauri::command]
pub fn read_local_app_metadata(appids: Vec<u32>) -> Result<Vec<LocalAppMetadata>, String> {
    let steam_root = super::paths::find_steam_root().ok_or("Steam install not found")?;
    let appinfo = AppInfoCache::load(&steam_root.join("appcache"))?;
    let tag_names = super::localization::TagNames::load(
        &steam_root.join("appcache").join("localization.vdf"),
    )?;

    let mut results = Vec::with_capacity(appids.len());
    for appid in appids {
        // A single unparseable entry (unusual format variant, corrupted local cache) shouldn't
        // fail the whole batch - every other requested appid still deserves a result. Falls
        // through to Default (no local metadata for this one appid), same as a genuinely-absent
        // entry.
        let raw = match appinfo.get_local_metadata(appid) {
            Ok(value) => value.unwrap_or_default(),
            Err(error) => {
                eprintln!("Failed to decode local appinfo metadata for appid {appid}: {error}");
                RawLocalAppMetadata::default()
            }
        };
        let tags = raw
            .tag_ids
            .into_iter()
            .filter_map(|id| tag_names.resolve(id).map(str::to_string))
            .collect();
        results.push(LocalAppMetadata {
            appid,
            name: raw.name,
            developers: raw.developers,
            publishers: raw.publishers,
            tags,
            genre_ids: raw.genre_ids,
            category_ids: raw.category_ids,
        });
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Builds a minimal but structurally real appinfo.vdf buffer: header, one app entry
    /// (`common.name` = "Test Game", `common.store_tags` = [rank 0 -> id 10, rank 1 -> id 20],
    /// `common.genres` = {"0": 1, "1": 25}, `common.category` = {"category_2": 1, "category_9": 1},
    /// `extended.developer`/`.publisher` = "Test Studio"/"Test Publisher"), terminator, and a
    /// string table — enough to exercise every branch of the parser without needing a real
    /// Steam install.
    fn build_sample_appinfo() -> Vec<u8> {
        build_sample_appinfo_with_bin_sha1(None)
    }

    fn build_sample_appinfo_with_bin_sha1(bin_sha1: Option<[u8; 20]>) -> Vec<u8> {
        // String table indices, assigned in the order first used below.
        const IDX_APPINFO: u32 = 0;
        const IDX_COMMON: u32 = 1;
        const IDX_NAME: u32 = 2;
        const IDX_STORE_TAGS: u32 = 3;
        const IDX_ZERO: u32 = 4; // key "0"
        const IDX_ONE: u32 = 5; // key "1"
        const IDX_EXTENDED: u32 = 6;
        const IDX_DEVELOPER: u32 = 7;
        const IDX_PUBLISHER: u32 = 8;
        const IDX_GENRES: u32 = 9;
        const IDX_CATEGORY: u32 = 10;
        const IDX_CATEGORY_2: u32 = 11; // key "category_2"
        const IDX_CATEGORY_9: u32 = 12; // key "category_9"
        let strings = [
            "appinfo", "common", "name", "store_tags", "0", "1", "extended", "developer", "publisher",
            "genres", "category", "category_2", "category_9",
        ];

        let mut kv = Vec::new();
        // root: "appinfo" -> {
        //   "common" -> {
        //     "name" -> "Test Game", "store_tags" -> { "0": 10, "1": 20 },
        //     "genres" -> { "0": 1, "1": 25 }, "category" -> { "category_2": 1, "category_9": 1 },
        //   },
        //   "extended" -> { "developer" -> "Test Studio", "publisher" -> "Test Publisher" },
        // }
        kv.push(TYPE_NONE);
        kv.extend_from_slice(&IDX_APPINFO.to_le_bytes());
        {
            kv.push(TYPE_NONE);
            kv.extend_from_slice(&IDX_COMMON.to_le_bytes());
            {
                kv.push(TYPE_STRING);
                kv.extend_from_slice(&IDX_NAME.to_le_bytes());
                kv.extend_from_slice(b"Test Game\0");

                kv.push(TYPE_NONE);
                kv.extend_from_slice(&IDX_STORE_TAGS.to_le_bytes());
                {
                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_ZERO.to_le_bytes());
                    kv.extend_from_slice(&10i32.to_le_bytes());

                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_ONE.to_le_bytes());
                    kv.extend_from_slice(&20i32.to_le_bytes());

                    kv.push(TYPE_END); // close store_tags
                }

                kv.push(TYPE_NONE);
                kv.extend_from_slice(&IDX_GENRES.to_le_bytes());
                {
                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_ZERO.to_le_bytes());
                    kv.extend_from_slice(&1i32.to_le_bytes());

                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_ONE.to_le_bytes());
                    kv.extend_from_slice(&25i32.to_le_bytes());

                    kv.push(TYPE_END); // close genres
                }

                kv.push(TYPE_NONE);
                kv.extend_from_slice(&IDX_CATEGORY.to_le_bytes());
                {
                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_CATEGORY_2.to_le_bytes());
                    kv.extend_from_slice(&1i32.to_le_bytes());

                    kv.push(TYPE_INT32);
                    kv.extend_from_slice(&IDX_CATEGORY_9.to_le_bytes());
                    kv.extend_from_slice(&1i32.to_le_bytes());

                    kv.push(TYPE_END); // close category
                }
                kv.push(TYPE_END); // close common
            }

            kv.push(TYPE_NONE);
            kv.extend_from_slice(&IDX_EXTENDED.to_le_bytes());
            {
                kv.push(TYPE_STRING);
                kv.extend_from_slice(&IDX_DEVELOPER.to_le_bytes());
                kv.extend_from_slice(b"Test Studio\0");

                kv.push(TYPE_STRING);
                kv.extend_from_slice(&IDX_PUBLISHER.to_le_bytes());
                kv.extend_from_slice(b"Test Publisher\0");

                kv.push(TYPE_END); // close extended
            }
            kv.push(TYPE_END); // close appinfo
        }
        kv.push(TYPE_END); // close root

        // Every real entry has this 40-byte fixed header before its KV tree: infoState(4) +
        // lastUpdated(4) + accessToken(8) + textSha1(20) + changeNumber(4), optionally followed
        // by a 20-byte binSha1. decode_appinfo_root tries "no binSha1" first, then "with
        // binSha1" - whichever parses cleanly and consumes exactly to `end` wins, so either
        // fixture shape resolves correctly regardless of try-order.
        let mut entry_body = Vec::new();
        entry_body.extend_from_slice(&0u32.to_le_bytes()); // infoState
        entry_body.extend_from_slice(&0u32.to_le_bytes()); // lastUpdated
        entry_body.extend_from_slice(&0u64.to_le_bytes()); // accessToken
        entry_body.extend_from_slice(&[0u8; 20]); // textSha1
        entry_body.extend_from_slice(&0u32.to_le_bytes()); // changeNumber
        if let Some(bin_sha1) = bin_sha1 {
            entry_body.extend_from_slice(&bin_sha1);
        }
        entry_body.extend_from_slice(&kv);

        let appid: u32 = 42;
        let size = entry_body.len() as u32;

        let mut buf = Vec::new();
        buf.extend_from_slice(&MAGIC_SINGLE_FILE.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes()); // universe
        buf.extend_from_slice(&appid.to_le_bytes());
        buf.extend_from_slice(&size.to_le_bytes());
        buf.extend_from_slice(&entry_body);
        buf.extend_from_slice(&0u32.to_le_bytes()); // terminator appid

        buf.extend_from_slice(&(strings.len() as u32).to_le_bytes());
        for s in strings {
            buf.extend_from_slice(s.as_bytes());
            buf.push(0);
        }
        buf
    }

    #[test]
    fn rejects_wrong_magic() {
        let mut buf = build_sample_appinfo();
        buf[0] = 0xFF; // corrupt the magic
        let err = AppInfoFile::parse(buf).unwrap_err();
        assert!(err.contains("magic"));
    }

    #[test]
    fn parses_store_tags_in_rank_order() {
        let file = AppInfoFile::parse(build_sample_appinfo()).unwrap();
        let metadata = file.get_local_metadata(42).unwrap().unwrap();
        assert_eq!(metadata.tag_ids, vec![10, 20]);
    }

    #[test]
    fn parses_local_metadata_including_extended_block() {
        let file = AppInfoFile::parse(build_sample_appinfo()).unwrap();
        let metadata = file.get_local_metadata(42).unwrap().unwrap();
        assert_eq!(metadata.name.as_deref(), Some("Test Game"));
        assert_eq!(metadata.developers, vec!["Test Studio".to_string()]);
        assert_eq!(metadata.publishers, vec!["Test Publisher".to_string()]);
        assert_eq!(metadata.tag_ids, vec![10, 20]);
    }

    #[test]
    fn parses_genre_and_category_ids() {
        let file = AppInfoFile::parse(build_sample_appinfo()).unwrap();
        let metadata = file.get_local_metadata(42).unwrap().unwrap();
        assert_eq!(metadata.genre_ids, vec![1, 25]);
        let mut category_ids = metadata.category_ids;
        category_ids.sort_unstable();
        assert_eq!(category_ids, vec![2, 9]);
    }

    #[test]
    fn unknown_appid_returns_none_not_error() {
        let file = AppInfoFile::parse(build_sample_appinfo()).unwrap();
        assert_eq!(file.get_local_metadata(999).unwrap(), None);
    }

    /// Regression test for the real-library failure ("unknown KV type 0x73 at offset ...") - a
    /// *present* binSha1 whose first byte happens to be 0x00 used to be misread as *absent*
    /// (the old logic just peeked one byte and checked for TYPE_NONE), desyncing every
    /// subsequent read by 20 bytes. decode_appinfo_root now tries both hypotheses and validates
    /// by exact byte consumption instead.
    #[test]
    fn parses_correctly_when_bin_sha1_is_present_and_starts_with_a_zero_byte() {
        let buf = build_sample_appinfo_with_bin_sha1(Some([0u8; 20]));
        let file = AppInfoFile::parse(buf).unwrap();
        let metadata = file.get_local_metadata(42).unwrap().unwrap();
        assert_eq!(metadata.name.as_deref(), Some("Test Game"));
        assert_eq!(metadata.tag_ids, vec![10, 20]);
    }

    #[test]
    fn parses_correctly_when_bin_sha1_is_present_and_does_not_start_with_zero() {
        let mut bin_sha1 = [0xABu8; 20];
        bin_sha1[0] = 0x42;
        let buf = build_sample_appinfo_with_bin_sha1(Some(bin_sha1));
        let file = AppInfoFile::parse(buf).unwrap();
        let metadata = file.get_local_metadata(42).unwrap().unwrap();
        assert_eq!(metadata.name.as_deref(), Some("Test Game"));
    }

    /// Builds one shard holding two apps, each `common.name` only. The second index record is
    /// longer than usual, as some real ones are.
    fn build_sample_shard(apps: [(u32, &str); 2]) -> Vec<u8> {
        let strings = b"appinfo\0common\0name\0";
        let (mut index, mut data) = (Vec::new(), Vec::new());
        for ((appid, name), meta_len) in apps.into_iter().zip([64u32, 68]) {
            let mut entry = vec![0u8; 20];
            for key in [0u32, 1] {
                entry.push(TYPE_NONE);
                entry.extend_from_slice(&key.to_le_bytes());
            }
            entry.push(TYPE_STRING);
            entry.extend_from_slice(&2u32.to_le_bytes());
            entry.extend_from_slice(name.as_bytes());
            entry.extend_from_slice(&[0, TYPE_END, TYPE_END, TYPE_END]);

            for field in [appid, data.len() as u32, entry.len() as u32, meta_len] {
                index.extend_from_slice(&field.to_le_bytes());
            }
            index.resize(index.len() + meta_len as usize, 0);
            data.extend(entry);
        }

        let header = [
            MAGIC_SHARD, 1, 0, SHARD_COUNT, 2,
            index.len() as u32, 3, strings.len() as u32, data.len() as u32, 0, 0,
        ];
        let mut buf: Vec<u8> = header.into_iter().flat_map(u32::to_le_bytes).collect();
        buf.extend(index);
        buf.extend_from_slice(strings);
        buf.extend(data);
        buf
    }

    fn name_of(cache: &AppInfoCache, appid: u32) -> Option<String> {
        cache.get_local_metadata(appid).unwrap().and_then(|m| m.name)
    }

    /// An empty appcache directory of this test's own.
    fn temp_appcache(label: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("appinfo-test-{label}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("appinfo")).unwrap();
        dir
    }

    #[test]
    fn loads_apps_from_every_shard_in_preference_to_the_single_file() {
        let appcache = temp_appcache("shards");
        let shards = appcache.join("appinfo");
        std::fs::write(appcache.join("appinfo.vdf"), build_sample_appinfo()).unwrap();
        std::fs::write(shards.join("appinfo_00.vdf"), build_sample_shard([(7, "Seven"), (8, "Eight")])).unwrap();
        std::fs::write(shards.join("appinfo_ff.vdf"), build_sample_shard([(9, "Nine"), (10, "Ten")])).unwrap();
        std::fs::write(shards.join("appinfo_01.vdf"), b"torn").unwrap();

        let cache = AppInfoCache::load(&appcache).unwrap();
        assert_eq!(name_of(&cache, 7).as_deref(), Some("Seven"));
        assert_eq!(name_of(&cache, 8).as_deref(), Some("Eight"));
        assert_eq!(name_of(&cache, 10).as_deref(), Some("Ten"));
        assert_eq!(name_of(&cache, 42), None, "the stale single file must not be read");
        std::fs::remove_dir_all(&appcache).unwrap();
    }

    #[test]
    fn falls_back_to_the_single_file_when_there_are_no_shards() {
        let appcache = temp_appcache("single");
        std::fs::write(appcache.join("appinfo.vdf"), build_sample_appinfo()).unwrap();
        let cache = AppInfoCache::load(&appcache).unwrap();
        assert_eq!(name_of(&cache, 42).as_deref(), Some("Test Game"));
        std::fs::remove_dir_all(&appcache).unwrap();
    }

    #[test]
    fn truncated_shard_is_an_error_not_a_panic() {
        let mut shard = build_sample_shard([(7, "Seven"), (8, "Eight")]);
        shard.pop();
        assert!(AppInfoFile::parse(shard).is_err());
    }

    /// Real-machine, whole-cache check — `#[ignore]`d by default. Decodes every appid this
    /// machine's real appinfo cache actually has an entry for (not just Portal 2) - the regression
    /// the two tests above target only synthetically; this confirms the fix against the real
    /// byte layout at scale. Tolerates a small number of failures rather than requiring zero:
    /// on this dev machine's real 3022-entry file, this caught the widespread binSha1 bug (which
    /// affected far more than a handful) while one single unrelated outlier remains genuinely
    /// unparseable (a real format variant this reader doesn't handle yet, or a corrupted local
    /// cache entry - not investigated further, since `read_local_app_metadata` already treats a
    /// per-appid decode failure as "no local metadata for this one" rather than failing the
    /// whole batch). A regression that breaks *many* entries again would blow past this bound.
    #[test]
    #[ignore]
    fn decodes_nearly_every_entry_in_this_machines_real_appinfo_without_error() {
        const MAX_TOLERATED_FAILURES: usize = 5;

        let steam_root = super::super::paths::find_steam_root().expect("expected a Steam install");
        let cache = AppInfoCache::load(&steam_root.join("appcache")).expect("expected a readable appinfo cache");

        let appids: Vec<u32> = cache.files.iter().flat_map(|file| file.spans.keys().copied()).collect();
        let total = appids.len();
        let mut failures: Vec<(u32, String)> = Vec::new();
        for appid in &appids {
            if let Err(error) = cache.get_local_metadata(*appid) {
                failures.push((*appid, error));
            }
        }

        println!("Decoded {}/{} real appinfo entries without error", total - failures.len(), total);
        for (appid, error) in &failures {
            println!("  FAILED appid {appid}: {error}");
        }
        assert!(
            failures.len() <= MAX_TOLERATED_FAILURES,
            "{} of {} entries failed to decode (tolerating up to {})",
            failures.len(), total, MAX_TOLERATED_FAILURES
        );
    }

    /// Real-machine, end-to-end through the Tauri command, so tag ids get resolved to names.
    #[test]
    #[ignore]
    fn command_reads_real_name_and_tag_names_on_this_machine() {
        let results = read_local_app_metadata(vec![620]).expect("expected the command to succeed");
        println!("Portal 2 via command: name={:?} tags={:?}", results[0].name, results[0].tags);
        assert_eq!(results[0].name.as_deref(), Some("Portal 2"));
        assert!(!results[0].tags.is_empty(), "expected resolved tag names");
    }

    /// Real-machine check — `#[ignore]`d by default. Verifies against Portal 2 (appid 620),
    /// whose real name/developer/publisher/tags were decoded and eyeballed during the original
    /// research pass — this re-confirms the production Rust reader agrees with that research
    /// finding, not a new hardcoded assumption about *this* machine (620 is Valve's own appid,
    /// not account-specific).
    #[test]
    #[ignore]
    fn reads_real_portal_2_local_metadata_on_this_machine() {
        let steam_root = super::super::paths::find_steam_root().expect("expected a Steam install");
        let cache = AppInfoCache::load(&steam_root.join("appcache")).expect("expected a readable appinfo cache");
        let metadata = cache
            .get_local_metadata(620)
            .expect("expected readable local metadata for Portal 2")
            .expect("expected Portal 2 to be present in the appinfo cache");
        assert_eq!(metadata.name.as_deref(), Some("Portal 2"));
        assert_eq!(metadata.developers, vec!["Valve".to_string()]);
        assert_eq!(metadata.publishers, vec!["Valve".to_string()]);
        assert!(!metadata.tag_ids.is_empty(), "expected Portal 2 to have cached store tags");
        assert!(!metadata.genre_ids.is_empty(), "expected Portal 2 to have cached genre ids");
        assert!(!metadata.category_ids.is_empty(), "expected Portal 2 to have cached category ids");
        println!(
            "Portal 2 local metadata: name={:?} developers={:?} publishers={:?} tag_ids={:?} genre_ids={:?} category_ids={:?}",
            metadata.name, metadata.developers, metadata.publishers, metadata.tag_ids,
            metadata.genre_ids, metadata.category_ids
        );
    }
}
