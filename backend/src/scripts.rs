//! Script archive editing. Link operands are stream-global, so moving a row
//! replays its original tokens while assigning link slots in the new order.
// allow: SIZE_OK — the Marshal token reader and replay share one wire grammar and token arena.

use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::ops::Range;

use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
pub struct ScriptSection {
    pub id: i64,
    pub name: String,
    pub file: String,
    pub source: String,
}

type ScriptResult<T> = Result<T, String>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
struct TokenId(usize);

struct Token {
    bytes: Range<usize>,
    tag: u8,
    children: Vec<TokenId>,
    link: Option<TokenId>,
    slot: Option<Slot>,
    payload: Option<Range<usize>>,
    integer: Option<i64>,
}

#[derive(Clone, Copy)]
enum Slot {
    Object,
    Symbol,
}

struct Archive<'a> {
    bytes: &'a [u8],
    cursor: usize,
    tokens: Vec<Token>,
    objects: Vec<TokenId>,
    symbols: Vec<TokenId>,
}

impl<'a> Archive<'a> {
    fn parse(bytes: &'a [u8]) -> ScriptResult<Self> {
        if !bytes.starts_with(&[4, 8, b'[']) {
            return Err("Scripts must be a Marshal 4.8 array".into());
        }
        let mut archive = Self {
            bytes,
            cursor: 2,
            tokens: Vec::new(),
            objects: Vec::new(),
            symbols: Vec::new(),
        };
        archive.token(0, None)?;
        if archive.cursor != bytes.len() {
            return Err("Trailing bytes in Scripts archive".into());
        }
        Ok(archive)
    }

    fn byte(&mut self) -> ScriptResult<u8> {
        let value = *self
            .bytes
            .get(self.cursor)
            .ok_or("Truncated Marshal token")?;
        self.cursor += 1;
        Ok(value)
    }

    fn integer(&mut self) -> ScriptResult<i64> {
        let prefix = i8::from_ne_bytes([self.byte()?]);
        match prefix {
            0 => Ok(0),
            5..=127 => Ok(i64::from(prefix) - 5),
            -128..=-5 => Ok(i64::from(prefix) + 5),
            -4..=4 => {
                let mut bytes = [if prefix < 0 { 255 } else { 0 }; 8];
                for part in bytes.iter_mut().take(usize::from(prefix.unsigned_abs())) {
                    *part = self.byte()?;
                }
                Ok(i64::from_le_bytes(bytes))
            }
        }
    }

    fn length(&mut self) -> ScriptResult<usize> {
        usize::try_from(self.integer()?).map_err(|_| "Invalid Marshal length".into())
    }

    fn payload(&mut self, count: usize) -> ScriptResult<Range<usize>> {
        let end = self
            .cursor
            .checked_add(count)
            .filter(|&end| end <= self.bytes.len())
            .ok_or("Truncated Marshal payload")?;
        let range = self.cursor..end;
        self.cursor = end;
        Ok(range)
    }

    fn token(&mut self, depth: u16, representation: Option<TokenId>) -> ScriptResult<TokenId> {
        if depth >= 128 {
            return Err("Marshal nesting exceeds script archive limit".into());
        }
        let start = self.cursor;
        let tag = self.byte()?;
        let id = TokenId(self.tokens.len());
        self.tokens.push(Token {
            bytes: start..start,
            tag,
            children: Vec::new(),
            link: None,
            slot: None,
            payload: None,
            integer: None,
        });
        let mut children = Vec::new();
        let mut payload = None;
        let mut integer = None;
        let mut link = None;
        let slot = match tag {
            b':' => Some(Slot::Symbol),
            b'"' | b'[' | b'{' | b'}' | b'f' | b'/' | b'l' | b'o' | b'S' | b'u' | b'U' | b'd'
            | b'c' | b'm' | b'M' => Some(Slot::Object),
            _ => None,
        };
        match slot {
            Some(Slot::Object) => self.objects.push(representation.unwrap_or(id)),
            Some(Slot::Symbol) => self.symbols.push(representation.unwrap_or(id)),
            None => (),
        }
        let body = match tag {
            b'0' | b'T' | b'F' => 0,
            b'i' => {
                integer = Some(self.integer()?);
                0
            }
            b'@' | b';' => {
                let index = self.length()?;
                integer = Some(i64::try_from(index).map_err(|error| error.to_string())?);
                let table = if tag == b'@' {
                    &self.objects
                } else {
                    &self.symbols
                };
                link = Some(*table.get(index).ok_or("Invalid Marshal link")?);
                0
            }
            b'I' | b'C' | b'e' => {
                if tag != b'I' {
                    children.push(self.token(depth + 1, None)?);
                }
                children.push(self.token(depth + 1, Some(representation.unwrap_or(id)))?);
                if tag == b'I' {
                    self.length()?
                        .checked_mul(2)
                        .ok_or("Marshal ivar count overflow")?
                } else {
                    0
                }
            }
            b'[' => self.length()?,
            b'{' | b'}' => self
                .length()?
                .checked_mul(2)
                .and_then(|n| n.checked_add(usize::from(tag == b'}')))
                .ok_or("Marshal hash count overflow")?,
            b'"' | b':' | b'f' | b'c' | b'm' | b'M' | b'/' => {
                let count = self.length()?;
                payload = Some(self.payload(count)?);
                if tag == b'/' {
                    self.byte()?;
                }
                0
            }
            b'l' => {
                if !matches!(self.byte()?, b'+' | b'-') {
                    return Err("Invalid Marshal bignum sign".into());
                }
                let count = self
                    .length()?
                    .checked_mul(2)
                    .ok_or("Marshal bignum count overflow")?;
                self.payload(count)?;
                0
            }
            b'o' | b'S' | b'u' | b'U' | b'd' => {
                children.push(self.token(depth + 1, None)?);
                match tag {
                    b'o' | b'S' => self
                        .length()?
                        .checked_mul(2)
                        .ok_or("Marshal member count overflow")?,
                    b'u' => {
                        let count = self.length()?;
                        self.payload(count)?;
                        0
                    }
                    _ => 1,
                }
            }
            _ => return Err(format!("Unsupported Marshal tag 0x{tag:02x}")),
        };
        if body > self.bytes.len() - self.cursor {
            return Err("Truncated Marshal collection".into());
        }
        for _ in 0..body {
            children.push(self.token(depth + 1, None)?);
        }
        self.tokens[id.0] = Token {
            bytes: start..self.cursor,
            tag,
            children,
            link,
            slot,
            payload,
            integer,
        };
        Ok(id)
    }

    fn string_token(&self, mut id: TokenId) -> ScriptResult<TokenId> {
        for _ in 0..128 {
            let token = &self.tokens[id.0];
            match token.tag {
                b'"' => return Ok(id),
                b'@' => id = token.link.ok_or("Missing string link")?,
                b'I' | b'C' | b'e' => {
                    id = *token
                        .children
                        .get(usize::from(token.tag != b'I'))
                        .ok_or("Missing wrapped value")?
                }
                _ => break,
            }
        }
        Err("Script field must be a Marshal string".into())
    }

    fn string(&self, id: TokenId) -> ScriptResult<&'a [u8]> {
        let range = self.tokens[self.string_token(id)?.0]
            .payload
            .clone()
            .ok_or("Missing string payload")?;
        Ok(&self.bytes[range])
    }

    fn rows(&self) -> ScriptResult<Vec<Row<'a>>> {
        let mut seen = HashSet::new();
        self.tokens[0]
            .children
            .iter()
            .map(|&id| {
                let mut row = &self.tokens[id.0];
                while matches!(row.tag, b'I' | b'C' | b'e') {
                    row = &self.tokens[row.children[usize::from(row.tag != b'I')].0];
                }
                let [native_id, name, source, ..] = row.children[..] else {
                    return Err("Script section needs at least three fields".into());
                };
                if row.tag != b'[' {
                    return Err("Script section must be an array".into());
                }
                let native_id = self.tokens[native_id.0]
                    .integer
                    .ok_or("Script ID must be a fixnum")?;
                if !seen.insert(native_id) {
                    return Err(format!("Duplicate native script ID: {native_id}"));
                }
                Ok(Row {
                    token: id,
                    id: native_id,
                    name,
                    source,
                    name_bytes: self.string(name)?,
                    source_bytes: self.string(source)?,
                })
            })
            .collect()
    }
}

struct Row<'a> {
    token: TokenId,
    id: i64,
    name: TokenId,
    source: TokenId,
    name_bytes: &'a [u8],
    source_bytes: &'a [u8],
}

fn inflate(bytes: &[u8]) -> ScriptResult<String> {
    const MAX_SOURCE: u64 = 64 * 1024 * 1024;
    let mut source = String::new();
    if !bytes.is_empty() {
        ZlibDecoder::new(bytes)
            .take(MAX_SOURCE + 1)
            .read_to_string(&mut source)
            .map_err(|error| error.to_string())?;
    }
    if u64::try_from(source.len()).map_or(true, |len| len > MAX_SOURCE) {
        return Err("Script source exceeds archive limit".into());
    }
    Ok(source)
}

/// Extract the editable fields without projecting or rewriting the archive.
///
/// # Errors
/// Returns an error for unreadable archives or invalid script fields.
pub fn export_scripts(path: &str) -> ScriptResult<Vec<ScriptSection>> {
    let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
    let archive = Archive::parse(&bytes)?;
    archive
        .rows()?
        .into_iter()
        .enumerate()
        .map(|(index, row)| {
            Ok(ScriptSection {
                id: row.id,
                name: std::str::from_utf8(row.name_bytes)
                    .map_err(|error| error.to_string())?
                    .to_owned(),
                file: format!("{:04}.rb", index + 1),
                source: inflate(row.source_bytes)?,
            })
        })
        .collect()
}

fn marshal_integer(output: &mut Vec<u8>, value: i64) -> ScriptResult<()> {
    let value = i32::try_from(value).map_err(|_| "Script integer exceeds Marshal fixnum range")?;
    if value == 0 {
        output.push(0);
    } else if (1..123).contains(&value) {
        output.push(u8::try_from(value + 5).map_err(|error| error.to_string())?);
    } else if (-123..0).contains(&value) {
        output.extend(
            i8::try_from(value - 5)
                .map_err(|error| error.to_string())?
                .to_ne_bytes(),
        );
    } else {
        let bytes = value.to_le_bytes();
        let fill = if value < 0 { 255 } else { 0 };
        let mut length = bytes.len();
        while length > 1 && bytes[length - 1] == fill {
            length -= 1;
        }
        let marker = i8::try_from(length).map_err(|error| error.to_string())?;
        output.extend((if value < 0 { -marker } else { marker }).to_ne_bytes());
        output.extend_from_slice(&bytes[..length]);
    }
    Ok(())
}

fn marshal_length(output: &mut Vec<u8>, length: usize) -> ScriptResult<()> {
    marshal_integer(
        output,
        i64::try_from(length).map_err(|error| error.to_string())?,
    )
}

fn deflate(source: &str) -> ScriptResult<Vec<u8>> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(source.as_bytes())
        .map_err(|error| error.to_string())?;
    encoder.finish().map_err(|error| error.to_string())
}

struct Replay<'a> {
    archive: Archive<'a>,
    output: Vec<u8>,
    slots: HashMap<TokenId, (Slot, usize)>,
    objects: usize,
    symbols: usize,
    edits: HashMap<TokenId, Vec<u8>>,
}

impl Replay<'_> {
    fn link(&mut self, slot: Slot, index: usize) -> ScriptResult<()> {
        self.output.push(match slot {
            Slot::Object => b'@',
            Slot::Symbol => b';',
        });
        marshal_length(&mut self.output, index)
    }

    fn token(
        &mut self,
        id: TokenId,
        representation: Option<TokenId>,
        depth: u16,
    ) -> ScriptResult<()> {
        self.emit(
            id,
            representation.map_or(EditMode::Occurrence, EditMode::Raw),
            depth,
        )
    }

    fn emit(&mut self, id: TokenId, mode: EditMode<'_>, depth: u16) -> ScriptResult<()> {
        if depth >= 128 {
            return Err("Relocated Marshal nesting exceeds script archive limit".into());
        }
        let edit = match mode {
            EditMode::Occurrence => self.edits.get(&id).cloned(),
            EditMode::Raw(_) | EditMode::Replace(_) | EditMode::Definition => None,
        };
        let mode = edit.as_deref().map_or(mode, EditMode::Replace);
        if !matches!(mode, EditMode::Replace(_)) {
            if let Some(&(slot, index)) = self.slots.get(&id) {
                return self.link(slot, index);
            }
        }
        let token = &self.archive.tokens[id.0];
        if let Some(target) = token.link {
            let start = token.bytes.start;
            let end = token.bytes.end;
            if !matches!(mode, EditMode::Replace(_)) {
                if let Some(&(slot, index)) = self.slots.get(&target) {
                    if index
                        == usize::try_from(token.integer.ok_or("Missing Marshal link index")?)
                            .map_err(|error| error.to_string())?
                    {
                        self.output
                            .extend_from_slice(&self.archive.bytes[start..end]);
                        return Ok(());
                    }
                    return self.link(slot, index);
                }
            }
            return self.emit(
                target,
                match mode {
                    EditMode::Replace(bytes) => EditMode::Replace(bytes),
                    _ => EditMode::Definition,
                },
                depth + 1,
            );
        }
        if let Some(slot) = token.slot {
            let count = match slot {
                Slot::Object => &mut self.objects,
                Slot::Symbol => &mut self.symbols,
            };
            match mode {
                EditMode::Raw(outer) => {
                    self.slots.insert(outer, (slot, *count));
                }
                EditMode::Occurrence | EditMode::Definition => {
                    self.slots.insert(id, (slot, *count));
                }
                EditMode::Replace(_) => (),
            }
            *count += 1;
        }
        if let (b'"', EditMode::Replace(bytes)) = (token.tag, mode) {
            self.output.push(b'"');
            marshal_length(&mut self.output, bytes.len())?;
            self.output.extend_from_slice(bytes);
            return Ok(());
        }
        let span = token.bytes.clone();
        let tag = token.tag;
        let mut cursor = span.start;
        for index in 0..token.children.len() {
            let child = self.archive.tokens[id.0].children[index];
            let part = self.archive.tokens[child.0].bytes.clone();
            self.output
                .extend_from_slice(&self.archive.bytes[cursor..part.start]);
            let wrapped = matches!(tag, b'I' | b'C' | b'e') && index == usize::from(tag != b'I');
            let child_mode = if wrapped {
                match mode {
                    EditMode::Replace(bytes) => EditMode::Replace(bytes),
                    EditMode::Raw(outer) => EditMode::Raw(outer),
                    EditMode::Occurrence | EditMode::Definition => EditMode::Raw(id),
                }
            } else {
                EditMode::Occurrence
            };
            self.emit(child, child_mode, depth + 1)?;
            cursor = part.end;
        }
        self.output
            .extend_from_slice(&self.archive.bytes[cursor..span.end]);
        Ok(())
    }

    fn fresh_row(&mut self, section: &ScriptSection) -> ScriptResult<()> {
        self.output.extend_from_slice(b"[\x08i");
        marshal_integer(&mut self.output, section.id)?;
        self.output.extend_from_slice(b"I\"");
        marshal_length(&mut self.output, section.name.len())?;
        self.output.extend_from_slice(section.name.as_bytes());
        self.output.extend_from_slice(b"\x06:\x06ET\"");
        let compressed = deflate(&section.source)?;
        marshal_length(&mut self.output, compressed.len())?;
        self.output.extend(compressed);
        self.objects += 3;
        self.symbols += 1;
        Ok(())
    }
}

#[derive(Clone, Copy)]
enum EditMode<'a> {
    Occurrence,
    Definition,
    Raw(TokenId),
    Replace(&'a [u8]),
}

/// Apply the requested ordered sections to a baseline Marshal archive.
///
/// # Errors
/// Returns an error when the baseline or requested section IDs are invalid.
pub fn pack_script_bytes(baseline: &[u8], sections: &[ScriptSection]) -> ScriptResult<Vec<u8>> {
    let archive = Archive::parse(baseline)?;
    let rows = archive.rows()?;
    let by_id: HashMap<_, _> = rows.iter().map(|row| (row.id, row)).collect();
    let mut replay = Replay {
        archive,
        output: Vec::with_capacity(baseline.len()),
        slots: HashMap::from([(TokenId(0), (Slot::Object, 0))]),
        objects: 1,
        symbols: 0,
        edits: HashMap::new(),
    };
    let mut seen = HashSet::new();
    let mut identity = rows.len() == sections.len();
    for (index, section) in sections.iter().enumerate() {
        if !seen.insert(section.id) {
            return Err(format!("Duplicate requested script ID: {}", section.id));
        }
        identity &= rows.get(index).is_some_and(|row| row.id == section.id);
        if let Some(row) = by_id.get(&section.id) {
            if row.name_bytes != section.name.as_bytes() {
                replay
                    .edits
                    .insert(row.name, section.name.as_bytes().to_owned());
            }
            if inflate(row.source_bytes)? != section.source {
                replay.edits.insert(row.source, deflate(&section.source)?);
            }
        }
    }
    if identity && replay.edits.is_empty() {
        return Ok(baseline.to_vec());
    }
    replay.output.extend_from_slice(&[4, 8, b'[']);
    marshal_length(&mut replay.output, sections.len())?;
    for section in sections {
        if let Some(row) = by_id.get(&section.id) {
            replay.token(row.token, None, 0)?;
        } else {
            replay.fresh_row(section)?;
        }
    }
    Ok(replay.output)
}
