//! Pristine default VX Ace project extraction.
//!
//! The VX Ace editor ships its "New Game" database as RCDATA resources inside
//! `RPGVXAceJPN.dll` (IDs 5302..5317). This module reads those resources with a
//! bounded PE parser, validates every Marshal root through the existing mruby
//! bridge, and returns the resource bytes unchanged. Nothing is written into a
//! project: the editor decides where the bytes land.
//!
//! The installed resources are copyrighted, so they are never copied into this
//! repository. Only the user's own installation is read.

use std::cell::Cell;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;

/// Resource IDs in the order the VX Ace editor's default project uses.
pub const DEFAULT_PROJECT_FILES: [(&str, u16); 16] = [
    ("Actors", 5302),
    ("Animations", 5303),
    ("Armors", 5304),
    ("Classes", 5305),
    ("CommonEvents", 5306),
    ("Enemies", 5307),
    ("Items", 5308),
    ("MapInfos", 5309),
    ("Scripts", 5310),
    ("Skills", 5311),
    ("States", 5312),
    ("System", 5313),
    ("Tilesets", 5314),
    ("Troops", 5315),
    ("Weapons", 5316),
    ("Map001", 5317),
];

const RESOURCE_TYPE_RCDATA: u32 = 10;
pub(crate) const MAX_PE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_SECTIONS: usize = 96;
const MAX_RESOURCE_ENTRIES: usize = 4096;
const MAX_CANDIDATE_DLLS: usize = 32;

/// Script sections that identify the VX Ace engine itself. VX (RGSS2) has no
/// `Scene_Map`/`Game_Interpreter` pair with this shape, so these separate a
/// real VX Ace default project from another RGSS generation without pinning
/// section positions or counts.
const VX_ACE_SCRIPT_SECTIONS: [&str; 5] = [
    "Scene_Title",
    "Scene_Map",
    "Game_Interpreter",
    "Scene_Menu",
    "Main",
];

/// RCDATA payloads keyed by resource ID, then by language ID.
pub(crate) type RcdataResources = BTreeMap<u16, Vec<(u16, Vec<u8>)>>;

/// A user-facing failure with a stable RPC error code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DefaultProjectError {
    pub code: &'static str,
    pub cause: String,
}

impl DefaultProjectError {
    fn not_found(cause: impl Into<String>) -> Self {
        Self {
            code: "default_project_not_found",
            cause: cause.into(),
        }
    }

    fn invalid(cause: impl Into<String>) -> Self {
        Self {
            code: "default_project_invalid",
            cause: cause.into(),
        }
    }
}

impl std::fmt::Display for DefaultProjectError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.code, self.cause)
    }
}

impl std::error::Error for DefaultProjectError {}

/// Raw default-project files keyed by their native `Data/` file name.
#[derive(Debug)]
pub struct DefaultProject {
    pub installation_path: String,
    pub files: BTreeMap<String, Vec<u8>>,
}

/// Read the complete default project from an installed or portable VX Ace copy.
///
/// `installation_path` must be an absolute directory when supplied. Without it,
/// Windows installations are discovered through
/// `HKLM\SOFTWARE\Enterbrain\RPGVXAce\ApplicationPath` in both registry views.
pub fn read_default_project(
    installation_path: Option<&str>,
) -> Result<DefaultProject, DefaultProjectError> {
    let installation = resolve_installation(installation_path)?;
    let dlls = candidate_dlls(&installation)?;
    let mut last_error = None;

    for dll in dlls {
        match read_default_project_from_dll(&dll) {
            Ok(files) => {
                return Ok(DefaultProject {
                    installation_path: installation.to_string_lossy().into_owned(),
                    files,
                });
            }
            Err(error) => {
                last_error = Some(DefaultProjectError {
                    code: error.code,
                    cause: format!("{}: {}", dll.display(), error.cause),
                });
            }
        }
    }

    Err(last_error.unwrap_or_else(|| {
        DefaultProjectError::not_found(format!(
            "no RPGVXAce DLL was found in {}",
            installation.display()
        ))
    }))
}

pub(crate) fn resolve_installation(explicit: Option<&str>) -> Result<PathBuf, DefaultProjectError> {
    if let Some(raw) = explicit {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(DefaultProjectError::not_found(
                "the VX Ace installation path is empty",
            ));
        }
        let path = PathBuf::from(trimmed);
        if !path.is_absolute() {
            return Err(DefaultProjectError::not_found(format!(
                "the VX Ace installation path must be absolute: {trimmed}"
            )));
        }
        if !path.is_dir() {
            return Err(DefaultProjectError::not_found(format!(
                "the VX Ace installation directory does not exist: {trimmed}"
            )));
        }
        return Ok(path);
    }

    detect_installation_path().ok_or_else(|| {
        DefaultProjectError::not_found(
            "RPG Maker VX Ace is not installed: HKLM\\SOFTWARE\\Enterbrain\\RPGVXAce\\ApplicationPath was not found. Pass installationPath to use a portable copy.",
        )
    })
}

#[cfg(windows)]
fn detect_installation_path() -> Option<PathBuf> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
        KEY_WOW64_32KEY, KEY_WOW64_64KEY, REG_SAM_FLAGS,
    };

    fn to_wide(value: &str) -> Vec<u16> {
        std::ffi::OsStr::new(value)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    let subkey = to_wide("SOFTWARE\\Enterbrain\\RPGVXAce");
    let value_name = to_wide("ApplicationPath");

    // The VX Ace installer is 32-bit, so on a 64-bit OS the value normally
    // lives in WOW6432Node. Check both views instead of assuming one.
    for view in [KEY_WOW64_32KEY, KEY_WOW64_64KEY] {
        unsafe {
            let mut hkey: HKEY = std::ptr::null_mut();
            let access: REG_SAM_FLAGS = KEY_READ | view;
            let open = RegOpenKeyExW(HKEY_LOCAL_MACHINE, subkey.as_ptr(), 0, access, &mut hkey);
            if open != ERROR_SUCCESS {
                continue;
            }

            let mut data_len: u32 = 0;
            let size_query = RegQueryValueExW(
                hkey,
                value_name.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut data_len,
            );
            if size_query != ERROR_SUCCESS || data_len == 0 {
                RegCloseKey(hkey);
                continue;
            }

            let mut buffer = vec![0u8; data_len as usize];
            let read = RegQueryValueExW(
                hkey,
                value_name.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                buffer.as_mut_ptr(),
                &mut data_len,
            );
            RegCloseKey(hkey);
            if read != ERROR_SUCCESS {
                continue;
            }

            let wide: Vec<u16> = buffer
                .chunks_exact(2)
                .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
                .take_while(|&unit| unit != 0)
                .collect();
            let path = PathBuf::from(String::from_utf16_lossy(&wide));
            if path.is_dir() {
                return Some(path);
            }
        }
    }

    None
}

#[cfg(not(windows))]
fn detect_installation_path() -> Option<PathBuf> {
    None
}

pub(crate) fn candidate_dlls(installation: &Path) -> Result<Vec<PathBuf>, DefaultProjectError> {
    let preferred = installation.join("RPGVXAceJPN.dll");
    let mut candidates = Vec::new();
    if preferred.is_file() {
        candidates.push(preferred);
    }

    let entries = std::fs::read_dir(installation).map_err(|error| {
        DefaultProjectError::not_found(format!(
            "cannot read the VX Ace installation directory {}: {error}",
            installation.display()
        ))
    })?;

    let mut others = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if lower == "rpgvxacejpn.dll" {
            continue;
        }
        if lower.starts_with("rpgvxace") && lower.ends_with(".dll") {
            others.push(path);
        }
    }
    others.sort();
    candidates.extend(others);
    candidates.truncate(MAX_CANDIDATE_DLLS);

    if candidates.is_empty() {
        return Err(DefaultProjectError::not_found(format!(
            "RPGVXAceJPN.dll was not found in {}",
            installation.display()
        )));
    }
    Ok(candidates)
}

fn read_default_project_from_dll(
    dll: &Path,
) -> Result<BTreeMap<String, Vec<u8>>, DefaultProjectError> {
    let metadata = std::fs::metadata(dll).map_err(|error| {
        DefaultProjectError::not_found(format!("cannot read {}: {error}", dll.display()))
    })?;
    if metadata.len() > MAX_PE_BYTES {
        return Err(DefaultProjectError::invalid(format!(
            "{} is larger than the supported {MAX_PE_BYTES} byte limit",
            dll.display()
        )));
    }

    let image = std::fs::read(dll).map_err(|error| {
        DefaultProjectError::not_found(format!("cannot read {}: {error}", dll.display()))
    })?;
    let resources = extract_rcdata(&image, 5302..=5317)
        .map_err(|cause| DefaultProjectError::invalid(format!("{}: {cause}", dll.display())))?;

    let missing: Vec<String> = DEFAULT_PROJECT_FILES
        .iter()
        .filter(|(_, id)| !resources.contains_key(id))
        .map(|(name, id)| format!("{name}.rvdata2 (RCDATA {id})"))
        .collect();
    if !missing.is_empty() {
        return Err(DefaultProjectError::invalid(format!(
            "{} is not a complete VX Ace default project; missing {}",
            dll.display(),
            missing.join(", ")
        )));
    }

    let temp = TempDir::new()?;
    let mut files = BTreeMap::new();

    for (name, id) in DEFAULT_PROJECT_FILES {
        let candidates = resources.get(&id).ok_or_else(|| {
            DefaultProjectError::invalid(format!(
                "{} has no RCDATA resource {id} ({name}.rvdata2)",
                dll.display()
            ))
        })?;

        let mut chosen = None;
        let mut candidate_errors = Vec::new();
        for (language, payload) in candidates {
            match parse_payload(&temp, name, payload) {
                Ok(graph) => match validate_default_graph(name, &graph) {
                    Ok(()) => {
                        chosen = Some(payload.clone());
                        break;
                    }
                    Err(cause) => {
                        candidate_errors.push(format!("language 0x{language:04X}: {cause}"));
                    }
                },
                Err(cause) => {
                    candidate_errors.push(format!("language 0x{language:04X}: {cause}"));
                }
            }
        }

        let payload = chosen.ok_or_else(|| {
            DefaultProjectError::invalid(format!(
                "{name}.rvdata2 (RCDATA {id}) is not a valid VX Ace default file: {}",
                candidate_errors.join("; ")
            ))
        })?;
        files.insert(format!("{name}.rvdata2"), payload);
    }

    Ok(files)
}

fn parse_payload(temp: &TempDir, name: &str, payload: &[u8]) -> Result<Value, String> {
    if payload.len() < 2 || payload[0] != 4 || payload[1] != 8 {
        return Err("not a Marshal stream (missing 04 08 header)".to_string());
    }
    let path = temp.write(name, payload)?;
    crate::parse_rvdata2(&path.to_string_lossy())
}

fn validate_default_graph(name: &str, graph: &Value) -> Result<(), String> {
    match name {
        "Actors" => validate_database_array(name, graph, "RPG::Actor"),
        "Animations" => validate_database_array(name, graph, "RPG::Animation"),
        "Armors" => validate_database_array(name, graph, "RPG::Armor"),
        "Classes" => validate_database_array(name, graph, "RPG::Class"),
        "CommonEvents" => validate_database_array(name, graph, "RPG::CommonEvent"),
        "Enemies" => validate_database_array(name, graph, "RPG::Enemy"),
        "Items" => validate_database_array(name, graph, "RPG::Item"),
        "Skills" => validate_database_array(name, graph, "RPG::Skill"),
        "States" => validate_database_array(name, graph, "RPG::State"),
        "Tilesets" => validate_database_array(name, graph, "RPG::Tileset"),
        "Troops" => validate_database_array(name, graph, "RPG::Troop"),
        "Weapons" => validate_database_array(name, graph, "RPG::Weapon"),
        "MapInfos" => validate_map_infos(graph),
        "Scripts" => validate_scripts(graph),
        "System" => expect_class(graph, "RPG::System", "System"),
        "Map001" => validate_map(graph),
        other => Err(format!("unknown default project file: {other}")),
    }
}

fn expect_class(graph: &Value, expected: &str, name: &str) -> Result<(), String> {
    match graph.get("__class").and_then(Value::as_str) {
        Some(actual) if actual == expected => Ok(()),
        Some(actual) => Err(format!("{name} root is {actual}, expected {expected}")),
        None => Err(format!("{name} root has no __class")),
    }
}

fn validate_database_array(name: &str, graph: &Value, row_class: &str) -> Result<(), String> {
    expect_class(graph, "Array", name)?;
    let rows = graph
        .get("items")
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{name} has no items array"))?;
    if !rows
        .iter()
        .any(|row| row.get("__class").and_then(Value::as_str) == Some(row_class))
    {
        return Err(format!("{name} has no {row_class} row"));
    }
    Ok(())
}

fn validate_map_infos(graph: &Value) -> Result<(), String> {
    expect_class(graph, "Hash", "MapInfos")?;
    let entries = graph
        .get("entries")
        .and_then(Value::as_array)
        .ok_or_else(|| "MapInfos has no entries array".to_string())?;
    let has_map_info = entries.iter().any(|entry| {
        entry
            .as_array()
            .and_then(|pair| pair.get(1))
            .and_then(|info| info.get("__class"))
            .and_then(Value::as_str)
            == Some("RPG::MapInfo")
    });
    if !has_map_info {
        return Err("MapInfos has no RPG::MapInfo entry".to_string());
    }
    Ok(())
}

fn script_titles(graph: &Value) -> Vec<&str> {
    graph
        .get("items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|section| section.get("items").and_then(Value::as_array))
        .filter_map(|items| items.get(1).and_then(Value::as_str))
        .collect()
}

fn validate_scripts(graph: &Value) -> Result<(), String> {
    expect_class(graph, "Array", "Scripts")?;
    let titles = script_titles(graph);
    for required in VX_ACE_SCRIPT_SECTIONS {
        if !titles.contains(&required) {
            return Err(format!(
                "Scripts is not the VX Ace script set: missing the {required} section"
            ));
        }
    }
    Ok(())
}

/// Accept any real map shape: dimensions must be positive when present, and a
/// `Table` payload must agree with them. The default map's size is not part of
/// the format contract.
fn validate_map(graph: &Value) -> Result<(), String> {
    expect_class(graph, "RPG::Map", "Map001")?;
    let Some(ivars) = graph.get("ivars").and_then(Value::as_object) else {
        return Ok(());
    };

    let width = ivars.get("@width").and_then(Value::as_i64);
    let height = ivars.get("@height").and_then(Value::as_i64);
    for (key, value) in [("@width", width), ("@height", height)] {
        if let Some(value) = value {
            if value <= 0 {
                return Err(format!("Map001 {key} is not positive: {value}"));
            }
        }
    }

    let Some(table) = ivars.get("@data") else {
        return Ok(());
    };
    if table.get("__class").and_then(Value::as_str) != Some("Table") {
        return Err("Map001 @data is not a Table".to_string());
    }
    let Some(table_ivars) = table.get("ivars").and_then(Value::as_object) else {
        return Err("Map001 @data has no ivars".to_string());
    };
    for (map_key, table_key, map_value) in
        [("@width", "@xsize", width), ("@height", "@ysize", height)]
    {
        let table_value = table_ivars.get(table_key).and_then(Value::as_i64);
        if table_value.is_some_and(|value| value <= 0) {
            return Err(format!(
                "Map001 @data {table_key} is not positive: {}",
                table_value.unwrap_or_default()
            ));
        }
        if let (Some(map_value), Some(table_value)) = (map_value, table_value) {
            if map_value != table_value {
                return Err(format!(
                    "Map001 {map_key} ({map_value}) does not match @data {table_key} ({table_value})"
                ));
            }
        }
    }
    Ok(())
}

/// Process-owned scratch directory for validation writes. Removed on drop,
/// including error and unwind paths.
struct TempDir {
    path: PathBuf,
    next: Cell<usize>,
}

impl TempDir {
    fn new() -> Result<Self, DefaultProjectError> {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let path = std::env::temp_dir().join(format!(
            "medot_rmva_default_{}_{}",
            std::process::id(),
            nanos
        ));
        std::fs::create_dir_all(&path).map_err(|error| {
            DefaultProjectError::invalid(format!(
                "cannot create validation scratch directory {}: {error}",
                path.display()
            ))
        })?;
        Ok(Self {
            path,
            next: Cell::new(0),
        })
    }

    fn write(&self, name: &str, payload: &[u8]) -> Result<PathBuf, String> {
        let index = self.next.get();
        self.next.set(index + 1);
        let path = self.path.join(format!("{name}_{index}.rvdata2"));
        std::fs::write(&path, payload)
            .map_err(|error| format!("cannot write validation scratch file: {error}"))?;
        Ok(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

#[derive(Debug, Clone, Copy)]
struct Section {
    virtual_address: u32,
    raw_pointer: u32,
    raw_size: u32,
}

pub(crate) struct PeImage<'a> {
    data: &'a [u8],
    pub(crate) machine: u16,
    pub(crate) subsystem: u16,
    pub(crate) characteristics: u16,
    sections: Vec<Section>,
    resource_rva: u32,
    resource_size: u32,
}

impl PeImage<'_> {
    fn rva_to_offset(&self, rva: u32) -> Option<usize> {
        for section in &self.sections {
            let end = section.virtual_address.checked_add(section.raw_size)?;
            if rva >= section.virtual_address && rva < end {
                let delta = rva - section.virtual_address;
                let offset = (section.raw_pointer as usize).checked_add(delta as usize)?;
                if offset < self.data.len() {
                    return Some(offset);
                }
            }
        }
        None
    }

    /// Whether the raw image contains a byte sequence. Role checks use this
    /// for the RGSS entry-point names, which are strings in both the player
    /// stub and the DLL's export table.
    pub(crate) fn contains_bytes(&self, needle: &[u8]) -> bool {
        !needle.is_empty()
            && self
                .data
                .windows(needle.len())
                .any(|window| window == needle)
    }
}

fn read_u16(data: &[u8], offset: usize) -> Result<u16, String> {
    let bytes = data
        .get(offset..offset + 2)
        .ok_or_else(|| format!("PE offset {offset:#x} is outside the file"))?;
    Ok(u16::from_le_bytes([bytes[0], bytes[1]]))
}

fn read_u32(data: &[u8], offset: usize) -> Result<u32, String> {
    let bytes = data
        .get(offset..offset + 4)
        .ok_or_else(|| format!("PE offset {offset:#x} is outside the file"))?;
    Ok(u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
}

pub(crate) fn parse_pe(data: &[u8]) -> Result<PeImage<'_>, String> {
    if data.len() < 0x40 || data.get(0..2) != Some(b"MZ") {
        return Err("not a PE image (missing MZ header)".to_string());
    }

    let pe_offset = read_u32(data, 0x3c)? as usize;
    if data.get(pe_offset..pe_offset + 4) != Some(b"PE\0\0") {
        return Err("not a PE image (missing PE signature)".to_string());
    }

    let coff = pe_offset + 4;
    let machine = read_u16(data, coff)?;
    let section_count = read_u16(data, coff + 2)? as usize;
    if section_count == 0 || section_count > MAX_SECTIONS {
        return Err(format!(
            "PE section count {section_count} is outside the supported range"
        ));
    }
    let characteristics = read_u16(data, coff + 18)?;
    let optional_size = read_u16(data, coff + 16)? as usize;
    let optional = coff + 20;
    let optional_end = optional
        .checked_add(optional_size)
        .ok_or_else(|| "PE optional header size overflows".to_string())?;
    if optional_end > data.len() {
        return Err("PE optional header is outside the file".to_string());
    }

    let magic = read_u16(data, optional)?;
    let subsystem = read_u16(data, optional + 68)?;
    let data_directory = match magic {
        0x10b => optional + 96,
        0x20b => optional + 112,
        other => return Err(format!("unsupported PE optional header magic {other:#x}")),
    };
    if data_directory + 16 * 8 > optional_end {
        return Err("PE optional header has no data directory table".to_string());
    }

    let resource_rva = read_u32(data, data_directory + 2 * 8)?;
    let resource_size = read_u32(data, data_directory + 2 * 8 + 4)?;
    // A PE image without a resource directory is still a valid image. Callers
    // that need resources reject the zero directory themselves.

    let section_table = optional_end;
    let section_table_end = section_table
        .checked_add(section_count * 40)
        .ok_or_else(|| "PE section table overflows".to_string())?;
    if section_table_end > data.len() {
        return Err("PE section table is outside the file".to_string());
    }

    let mut sections = Vec::with_capacity(section_count);
    for index in 0..section_count {
        let offset = section_table + index * 40;
        let virtual_address = read_u32(data, offset + 12)?;
        let raw_size = read_u32(data, offset + 16)?;
        let raw_pointer = read_u32(data, offset + 20)?;
        let raw_end = (raw_pointer as usize)
            .checked_add(raw_size as usize)
            .ok_or_else(|| "PE section raw range overflows".to_string())?;
        if raw_end > data.len() {
            return Err(format!(
                "PE section {index} raw range {raw_pointer:#x}+{raw_size:#x} is outside the file"
            ));
        }
        sections.push(Section {
            virtual_address,
            raw_pointer,
            raw_size,
        });
    }

    Ok(PeImage {
        data,
        machine,
        subsystem,
        characteristics,
        sections,
        resource_rva,
        resource_size,
    })
}

pub(crate) fn extract_rcdata(
    data: &[u8],
    ids: std::ops::RangeInclusive<u16>,
) -> Result<RcdataResources, String> {
    let pe = parse_pe(data)?;
    if pe.resource_rva == 0 || pe.resource_size == 0 {
        return Err("PE image has no resource directory".to_string());
    }
    let base = pe
        .rva_to_offset(pe.resource_rva)
        .ok_or_else(|| "PE resource directory RVA does not map to a section".to_string())?;
    let resource_end = base
        .checked_add(pe.resource_size as usize)
        .ok_or_else(|| "PE resource directory range overflows".to_string())?
        .min(data.len());
    if resource_end <= base {
        return Err("PE resource directory is outside the file".to_string());
    }

    let directory = |offset: usize| -> Result<Vec<(u32, u32)>, String> {
        let absolute = base
            .checked_add(offset)
            .ok_or_else(|| "resource directory offset overflows".to_string())?;
        if absolute + 16 > resource_end {
            return Err("resource directory header is outside the resource section".to_string());
        }
        let named = read_u16(data, absolute + 12)? as usize;
        let numeric = read_u16(data, absolute + 14)? as usize;
        let count = named
            .checked_add(numeric)
            .ok_or_else(|| "resource directory entry count overflows".to_string())?;
        if count > MAX_RESOURCE_ENTRIES {
            return Err(format!(
                "resource directory has {count} entries; expected at most {MAX_RESOURCE_ENTRIES}"
            ));
        }
        let entries_end = absolute
            .checked_add(16 + count * 8)
            .ok_or_else(|| "resource directory entries overflow".to_string())?;
        if entries_end > resource_end {
            return Err("resource directory entries are outside the resource section".to_string());
        }

        let mut entries = Vec::with_capacity(count);
        for index in 0..count {
            let entry = absolute + 16 + index * 8;
            let name = read_u32(data, entry)?;
            let child = read_u32(data, entry + 4)?;
            // Named entries (high bit set on the name) are not used by the
            // VX Ace resources; skip them without parsing the name string.
            if name & 0x8000_0000 == 0 {
                entries.push((name, child));
            }
        }
        Ok(entries)
    };

    let root = directory(0)?;
    let (_, type_child) = root
        .iter()
        .find(|(name, _)| *name == RESOURCE_TYPE_RCDATA)
        .ok_or_else(|| "PE image has no RCDATA resource type".to_string())?;
    if type_child & 0x8000_0000 == 0 {
        return Err("RCDATA resource type is not a directory".to_string());
    }
    let names = directory((type_child & 0x7fff_ffff) as usize)?;

    let mut resources = BTreeMap::new();
    for (id, name_child) in names {
        let Ok(id) = u16::try_from(id) else {
            continue;
        };
        if !ids.contains(&id) {
            continue;
        }
        if name_child & 0x8000_0000 == 0 {
            return Err(format!("RCDATA {id} is not a language directory"));
        }
        let languages = directory((name_child & 0x7fff_ffff) as usize)?;
        let mut payloads = Vec::new();
        for (language, data_child) in languages {
            if data_child & 0x8000_0000 != 0 {
                continue;
            }
            let entry = base
                .checked_add(data_child as usize)
                .ok_or_else(|| format!("RCDATA {id} data entry overflows"))?;
            if entry + 16 > resource_end {
                return Err(format!(
                    "RCDATA {id} data entry is outside the resource section"
                ));
            }
            let data_rva = read_u32(data, entry)?;
            let size = read_u32(data, entry + 4)? as usize;
            let offset = pe
                .rva_to_offset(data_rva)
                .ok_or_else(|| format!("RCDATA {id} payload RVA does not map to a section"))?;
            let end = offset
                .checked_add(size)
                .ok_or_else(|| format!("RCDATA {id} payload range overflows"))?;
            if end > data.len() {
                return Err(format!("RCDATA {id} payload is outside the file"));
            }
            payloads.push((language as u16, data[offset..end].to_vec()));
        }
        if payloads.is_empty() {
            return Err(format!("RCDATA {id} has no language payload"));
        }
        resources.insert(id, payloads);
    }

    Ok(resources)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn database_array(row_class: &str) -> Value {
        json!({
            "__class": "Array",
            "items": [null, {"__class": row_class, "ivars": {"@id": 1}}]
        })
    }

    fn valid_graphs() -> Vec<(&'static str, Value)> {
        let scripts: Vec<Value> = [
            "Scene_Title",
            "Scene_Map",
            "Game_Interpreter",
            "Scene_Menu",
            "Main",
        ]
        .into_iter()
        .map(|title| json!({"__class": "Array", "items": [0, title, {"__bytes": ""}]}))
        .collect();

        vec![
            ("Actors", database_array("RPG::Actor")),
            ("Animations", database_array("RPG::Animation")),
            ("Armors", database_array("RPG::Armor")),
            ("Classes", database_array("RPG::Class")),
            ("CommonEvents", database_array("RPG::CommonEvent")),
            ("Enemies", database_array("RPG::Enemy")),
            ("Items", database_array("RPG::Item")),
            ("Skills", database_array("RPG::Skill")),
            ("States", database_array("RPG::State")),
            ("Tilesets", database_array("RPG::Tileset")),
            ("Troops", database_array("RPG::Troop")),
            ("Weapons", database_array("RPG::Weapon")),
            (
                "MapInfos",
                json!({
                    "__class": "Hash",
                    "entries": [[7, {"__class": "RPG::MapInfo", "ivars": {"@name": "Whatever"}}]]
                }),
            ),
            ("Scripts", json!({"__class": "Array", "items": scripts})),
            ("System", json!({"__class": "RPG::System", "ivars": {}})),
            (
                "Map001",
                json!({
                    "__class": "RPG::Map",
                    "ivars": {
                        "@width": 17,
                        "@height": 13,
                        "@data": {
                            "__class": "Table",
                            "ivars": {"@xsize": 17, "@ysize": 13, "@zsize": 4}
                        }
                    }
                }),
            ),
        ]
    }

    #[test]
    fn known_default_identities_validate() {
        for (name, graph) in valid_graphs() {
            validate_default_graph(name, &graph).unwrap_or_else(|error| panic!("{name}: {error}"));
        }
    }

    #[test]
    fn arbitrary_map_dimensions_are_accepted() {
        // The default map's size is not part of the format contract; a
        // legitimate variant must not be rejected for its dimensions.
        let mut graphs = valid_graphs();
        let (_, map) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "Map001")
            .expect("map fixture");
        map["ivars"]["@width"] = json!(40);
        map["ivars"]["@data"]["ivars"]["@xsize"] = json!(40);
        validate_default_graph("Map001", map).expect("40-wide map is valid");
    }

    #[test]
    fn inconsistent_map_table_dimensions_are_rejected() {
        let mut graphs = valid_graphs();
        let (_, map) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "Map001")
            .expect("map fixture");
        map["ivars"]["@data"]["ivars"]["@xsize"] = json!(16);
        let error = validate_default_graph("Map001", map).expect_err("mismatched table");
        assert!(error.contains("does not match"), "{error}");
    }

    #[test]
    fn non_positive_map_dimensions_are_rejected() {
        let mut graphs = valid_graphs();
        let (_, map) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "Map001")
            .expect("map fixture");
        map["ivars"]["@width"] = json!(0);
        map["ivars"]["@data"]["ivars"]["@xsize"] = json!(0);
        let error = validate_default_graph("Map001", map).expect_err("zero width");
        assert!(error.contains("not positive"), "{error}");
    }

    #[test]
    fn wrong_script_identity_is_rejected() {
        let mut graphs = valid_graphs();
        let (_, scripts) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "Scripts")
            .expect("scripts fixture");
        scripts["items"] = json!([]);
        let error = validate_default_graph("Scripts", scripts).expect_err("empty scripts");
        assert!(error.contains("Scene_Title"), "{error}");
    }

    #[test]
    fn wrong_database_class_is_rejected() {
        let mut graphs = valid_graphs();
        let (_, actors) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "Actors")
            .expect("actors fixture");
        actors["items"][1]["__class"] = json!("RPG::Enemy");
        let error = validate_default_graph("Actors", actors).expect_err("wrong class");
        assert!(error.contains("RPG::Actor"), "{error}");
    }

    #[test]
    fn a_system_root_without_a_title_is_still_a_valid_system() {
        // Title text is content, not format identity.
        let mut graphs = valid_graphs();
        let (_, system) = graphs
            .iter_mut()
            .find(|(name, _)| *name == "System")
            .expect("system fixture");
        system["ivars"]["@game_title"] = json!("");
        validate_default_graph("System", system).expect("empty title is still RPG::System");
    }

    #[test]
    fn relative_installation_paths_are_rejected() {
        let error = read_default_project(Some("relative/VX Ace")).expect_err("relative path");
        assert_eq!(error.code, "default_project_not_found");
        assert!(error.cause.contains("absolute"), "{}", error.cause);
    }

    #[test]
    fn missing_installation_directory_reports_a_clear_failure() {
        let missing = std::env::temp_dir().join(format!(
            "medot-no-such-vxace-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or(0)
        ));
        let error =
            read_default_project(Some(&missing.to_string_lossy())).expect_err("missing dir");
        assert_eq!(error.code, "default_project_not_found");
        assert!(error.cause.contains("does not exist"), "{}", error.cause);
    }

    #[test]
    fn synthetic_pe_extraction_returns_exact_payloads() {
        let payloads: Vec<(u16, Vec<u8>)> = (0..16)
            .map(|index| {
                (
                    5302 + index,
                    format!("resource-{index}-payload").into_bytes(),
                )
            })
            .collect();
        let dll = synthetic_dll(&payloads);
        let resources = extract_rcdata(&dll, 5302..=5317).expect("synthetic PE resources");

        for (id, payload) in payloads {
            let candidates = resources.get(&id).expect("resource id");
            assert_eq!(candidates.len(), 1);
            assert_eq!(candidates[0].0, 0x804);
            assert_eq!(candidates[0].1, payload);
        }
    }

    #[test]
    fn truncated_pe_images_are_rejected_without_panicking() {
        let payloads: Vec<(u16, Vec<u8>)> = (0..16)
            .map(|index| (5302 + index, vec![index as u8; 32]))
            .collect();
        let dll = synthetic_dll(&payloads);
        for cut in [0x10, 0x50, 0x140, 0x300, dll.len() - 1] {
            let error =
                extract_rcdata(&dll[..cut], 5302..=5317).expect_err("truncated image must fail");
            assert!(!error.is_empty());
        }
    }

    #[test]
    fn out_of_bounds_resource_directory_is_rejected() {
        let payloads: Vec<(u16, Vec<u8>)> = (0..16)
            .map(|index| (5302 + index, vec![index as u8; 8]))
            .collect();
        let mut dll = synthetic_dll(&payloads);
        // Root entry child offset points far outside the resource section.
        write_u32(&mut dll, 0x200 + 16 + 4, 0xffff_ffff);
        let error = extract_rcdata(&dll, 5302..=5317).expect_err("bad directory offset");
        assert!(error.contains("outside"), "{error}");
    }

    #[test]
    fn a_directory_without_a_pe_dll_fails_clearly() {
        let temp = TempDir::new().expect("scratch directory");
        std::fs::write(temp.path.join("RPGVXAceJPN.dll"), b"not a PE image")
            .expect("write bogus DLL");
        let error = read_default_project(Some(&temp.path.to_string_lossy()))
            .expect_err("bogus DLL must fail");
        assert_eq!(error.code, "default_project_invalid");
        assert!(error.cause.contains("not a PE image"), "{}", error.cause);
    }

    #[test]
    fn an_incomplete_resource_set_fails_clearly() {
        // A DLL with only 15 of the 16 default-project resources must not be
        // accepted as a complete default project.
        let temp = TempDir::new().expect("scratch directory");
        let payloads: Vec<(u16, Vec<u8>)> = (0..15)
            .map(|index| (5302 + index, vec![index as u8; 8]))
            .collect();
        std::fs::write(temp.path.join("RPGVXAceJPN.dll"), synthetic_dll(&payloads))
            .expect("write synthetic DLL");
        let error = read_default_project(Some(&temp.path.to_string_lossy()))
            .expect_err("a partial resource set must fail");
        assert_eq!(error.code, "default_project_invalid");
        assert!(
            error.cause.contains("incomplete") || error.cause.contains("missing"),
            "{}",
            error.cause
        );
        assert!(error.cause.contains("Map001.rvdata2"), "{}", error.cause);
    }

    #[test]
    fn resources_that_do_not_parse_as_marshal_fail_with_the_file_name() {
        let temp = TempDir::new().expect("scratch directory");
        let payloads: Vec<(u16, Vec<u8>)> = (0..16)
            .map(|index| (5302 + index, vec![index as u8; 8]))
            .collect();
        std::fs::write(temp.path.join("RPGVXAceJPN.dll"), synthetic_dll(&payloads))
            .expect("write synthetic DLL");
        let error = read_default_project(Some(&temp.path.to_string_lossy()))
            .expect_err("non-Marshal resources must fail");
        assert_eq!(error.code, "default_project_invalid");
        assert!(
            error.cause.contains("Actors.rvdata2") && error.cause.contains("Marshal"),
            "{}",
            error.cause
        );
    }

    #[test]
    fn real_installation_extracts_raw_default_project_when_available() {
        let Some(installation) = detect_installation_path() else {
            eprintln!("SKIP: no installed RPG Maker VX Ace");
            return;
        };
        let project = read_default_project(Some(&installation.to_string_lossy()))
            .expect("installed default project");
        assert_eq!(project.files.len(), DEFAULT_PROJECT_FILES.len());
        for (name, _) in DEFAULT_PROJECT_FILES {
            assert!(
                project.files.contains_key(&format!("{name}.rvdata2")),
                "missing {name}"
            );
        }

        let dll = candidate_dlls(&installation)
            .expect("candidate DLL")
            .remove(0);
        let image = std::fs::read(&dll).expect("read DLL");
        let raw = extract_rcdata(&image, 5302..=5317).expect("raw resources");
        for (name, id) in DEFAULT_PROJECT_FILES {
            let payload = raw[&id]
                .iter()
                .find(|(language, _)| *language == 0x804)
                .map(|(_, payload)| payload)
                .expect("Japanese resource payload");
            assert_eq!(
                &project.files[&format!("{name}.rvdata2")],
                payload,
                "{name} bytes changed during extraction"
            );
        }

        let temp = TempDir::new().expect("validation scratch");
        let scripts = parse_payload(&temp, "Scripts", &project.files["Scripts.rvdata2"])
            .expect("parse Scripts");
        let titles = script_titles(&scripts);
        eprintln!("default project Scripts sections: {}", titles.len());
        for required in VX_ACE_SCRIPT_SECTIONS {
            assert!(titles.contains(&required), "missing {required}");
        }

        let map =
            parse_payload(&temp, "Map001", &project.files["Map001.rvdata2"]).expect("parse Map001");
        eprintln!(
            "default project map: {}x{} with {} events",
            map.pointer("/ivars/@width")
                .and_then(Value::as_i64)
                .unwrap_or_default(),
            map.pointer("/ivars/@height")
                .and_then(Value::as_i64)
                .unwrap_or_default(),
            map.pointer("/ivars/@events/entries")
                .and_then(Value::as_array)
                .map(Vec::len)
                .unwrap_or_default()
        );
    }

    fn write_u16(buffer: &mut [u8], offset: usize, value: u16) {
        buffer[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
    }

    fn write_u32(buffer: &mut [u8], offset: usize, value: u32) {
        buffer[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    }

    /// Minimal PE32 image with one `.rsrc` section holding the supplied RCDATA
    /// resources. Used to prove extraction is bounded and byte-exact without
    /// committing any copyrighted resource.
    fn synthetic_dll(payloads: &[(u16, Vec<u8>)]) -> Vec<u8> {
        const PE_OFFSET: usize = 0x40;
        const OPTIONAL_SIZE: usize = 224;
        const SECTION_TABLE: usize = PE_OFFSET + 24 + OPTIONAL_SIZE;
        const RAW_POINTER: usize = 0x200;
        const RESOURCE_RVA: u32 = 0x1000;

        let root_offset = 0usize;
        let type_offset = 24usize;
        let names_offset = type_offset + 16 + payloads.len() * 8;
        let data_entries_offset = names_offset + payloads.len() * 24;
        let payloads_offset = data_entries_offset + payloads.len() * 16;

        let mut payload_offsets = Vec::with_capacity(payloads.len());
        let mut cursor = payloads_offset;
        for (_, payload) in payloads {
            payload_offsets.push(cursor);
            cursor += payload.len();
        }
        let resource_size = cursor;
        let raw_size = resource_size.div_ceil(0x200) * 0x200;
        let mut image = vec![0u8; RAW_POINTER + raw_size];

        image[0..2].copy_from_slice(b"MZ");
        write_u32(&mut image, 0x3c, PE_OFFSET as u32);
        image[PE_OFFSET..PE_OFFSET + 4].copy_from_slice(b"PE\0\0");
        write_u16(&mut image, PE_OFFSET + 4, 0x14c);
        write_u16(&mut image, PE_OFFSET + 6, 1);
        write_u16(&mut image, PE_OFFSET + 20, OPTIONAL_SIZE as u16);
        write_u16(&mut image, PE_OFFSET + 22, 0x0102);

        let optional = PE_OFFSET + 24;
        write_u16(&mut image, optional, 0x10b);
        write_u32(&mut image, optional + 28, 0x1000_0000);
        write_u32(&mut image, optional + 32, 0x1000);
        write_u32(&mut image, optional + 36, 0x200);
        write_u32(&mut image, optional + 56, 0x2000);
        write_u32(&mut image, optional + 60, RAW_POINTER as u32);
        write_u16(&mut image, optional + 68, 2);
        write_u32(&mut image, optional + 92, 16);
        write_u32(&mut image, optional + 96 + 2 * 8, RESOURCE_RVA);
        write_u32(&mut image, optional + 96 + 2 * 8 + 4, resource_size as u32);

        image[SECTION_TABLE..SECTION_TABLE + 8].copy_from_slice(b".rsrc\0\0\0");
        write_u32(&mut image, SECTION_TABLE + 8, resource_size as u32);
        write_u32(&mut image, SECTION_TABLE + 12, RESOURCE_RVA);
        write_u32(&mut image, SECTION_TABLE + 16, raw_size as u32);
        write_u32(&mut image, SECTION_TABLE + 20, RAW_POINTER as u32);
        write_u32(&mut image, SECTION_TABLE + 36, 0x4000_0040);

        let base = RAW_POINTER;
        // Root directory: one numeric entry, RCDATA (10), pointing at the type
        // directory.
        write_u16(&mut image, base + root_offset + 14, 1);
        write_u32(&mut image, base + root_offset + 16, RESOURCE_TYPE_RCDATA);
        write_u32(
            &mut image,
            base + root_offset + 20,
            (type_offset as u32) | 0x8000_0000,
        );

        // Type directory: one numeric entry per resource ID.
        write_u16(&mut image, base + type_offset + 14, payloads.len() as u16);
        for (index, (id, _)) in payloads.iter().enumerate() {
            let entry = base + type_offset + 16 + index * 8;
            write_u32(&mut image, entry, *id as u32);
            write_u32(
                &mut image,
                entry + 4,
                ((names_offset + index * 24) as u32) | 0x8000_0000,
            );
        }

        // Name directories: one language entry (0x804) each.
        for index in 0..payloads.len() {
            let name_dir = base + names_offset + index * 24;
            write_u16(&mut image, name_dir + 14, 1);
            write_u32(&mut image, name_dir + 16, 0x804);
            write_u32(
                &mut image,
                name_dir + 20,
                (data_entries_offset + index * 16) as u32,
            );
        }

        // Data entries point at the payload RVAs inside `.rsrc`.
        for (index, (_, payload)) in payloads.iter().enumerate() {
            let entry = base + data_entries_offset + index * 16;
            write_u32(
                &mut image,
                entry,
                RESOURCE_RVA + payload_offsets[index] as u32,
            );
            write_u32(&mut image, entry + 4, payload.len() as u32);
        }

        for (index, (_, payload)) in payloads.iter().enumerate() {
            let start = base + payload_offsets[index];
            image[start..start + payload.len()].copy_from_slice(payload);
        }

        image
    }
}
