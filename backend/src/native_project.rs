//! Native VX Ace runtime extraction.
//!
//! A playable VX Ace game needs two licensed binaries: the player executable
//! (`Game.exe`) and the RGSS3 library (`System/RGSS300.dll`). The VX Ace
//! editor installation contains both, but not as loose files:
//!
//! - `RPGVXAceJPN.dll` carries the player as RCDATA resource 5301 — a
//!   141312-byte PE32 GUI stub that imports the RGSS entry points.
//! - `RGSS300.dll` sits beside the editor executable.
//!
//! This module reads those bytes, validates the PE role and machine, and
//! returns them unchanged. It never writes into a project and never falls back
//! to the editor executable, which is not a game runtime.
//!
//! The installed resources are copyrighted, so nothing is copied into this
//! repository; only the user's own installation is read.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::default_project::{
    candidate_dlls, extract_rcdata, parse_pe, resolve_installation, MAX_PE_BYTES,
};

/// RCDATA resource holding the VX Ace player executable.
const PLAYER_RESOURCE_ID: u16 = 5301;
const RGSS_DLL_NAME: &str = "RGSS300.dll";
const IMAGE_FILE_MACHINE_I386: u16 = 0x014c;
const IMAGE_FILE_DLL: u16 = 0x2000;
const IMAGE_SUBSYSTEM_WINDOWS_GUI: u16 = 2;

/// Strings that identify the RGSS player contract. The player stub imports
/// them; the RGSS library exports them.
const RGSS_PLAYER_ENTRY: &[u8] = b"RGSSGameMain";
const RGSS_LIBRARY_ENTRY: &[u8] = b"RGSSInitialize3";

/// A user-facing failure with a stable RPC error code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NativeRuntimeError {
    pub code: &'static str,
    pub cause: String,
}

impl NativeRuntimeError {
    fn not_found(cause: impl Into<String>) -> Self {
        Self {
            code: "native_runtime_not_found",
            cause: cause.into(),
        }
    }

    fn invalid(cause: impl Into<String>) -> Self {
        Self {
            code: "native_runtime_invalid",
            cause: cause.into(),
        }
    }
}

impl std::fmt::Display for NativeRuntimeError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.code, self.cause)
    }
}

impl std::error::Error for NativeRuntimeError {}

/// Raw runtime files keyed by their project-relative path.
#[derive(Debug)]
pub struct NativeRuntime {
    /// Where the executable bytes came from, for display in the creation UI.
    pub executable_source: String,
    pub files: BTreeMap<String, Vec<u8>>,
}

/// Read the native runtime from an installed VX Ace copy or a complete game.
///
/// `executable_path`, when supplied, is a `Game.exe` from a complete game; the
/// RGSS library is then read from `System/RGSS300.dll` or `RGSS300.dll` beside
/// it. Without it, both files come from the installation: the player from
/// `RPGVXAceJPN.dll` RCDATA 5301 and the library from the installation root.
pub fn read_native_runtime(
    installation_path: Option<&str>,
    executable_path: Option<&str>,
) -> Result<NativeRuntime, NativeRuntimeError> {
    if let Some(raw) = executable_path {
        return read_from_executable(raw);
    }

    let installation = resolve_installation(installation_path).map_err(|error| {
        NativeRuntimeError::not_found(format!(
            "{} Select Game.exe from a complete VX Ace game if the editor is not installed.",
            error.cause
        ))
    })?;
    read_from_installation(&installation)
}

fn read_from_executable(raw: &str) -> Result<NativeRuntime, NativeRuntimeError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(NativeRuntimeError::not_found(
            "the selected VX Ace executable path is empty",
        ));
    }
    let executable = PathBuf::from(trimmed);
    if !executable.is_absolute() {
        return Err(NativeRuntimeError::not_found(format!(
            "the selected VX Ace executable path must be absolute: {trimmed}"
        )));
    }
    if !executable.is_file() {
        return Err(NativeRuntimeError::not_found(format!(
            "the selected VX Ace executable does not exist: {trimmed}. Choose Game.exe from a complete VX Ace game."
        )));
    }

    let bytes = read_pe_file(&executable)?;
    validate_player_executable(&bytes, &executable)?;

    let directory = executable.parent().ok_or_else(|| {
        NativeRuntimeError::not_found(format!(
            "the selected VX Ace executable has no parent directory: {trimmed}"
        ))
    })?;
    let dll = [
        directory.join("System").join(RGSS_DLL_NAME),
        directory.join(RGSS_DLL_NAME),
    ]
    .into_iter()
    .find(|candidate| candidate.is_file())
    .ok_or_else(|| {
        NativeRuntimeError::not_found(format!(
            "{RGSS_DLL_NAME} was not found beside {trimmed}. Expected {} or {}. Choose Game.exe from a complete VX Ace game that keeps its RGSS library.",
            directory.join("System").join(RGSS_DLL_NAME).display(),
            directory.join(RGSS_DLL_NAME).display()
        ))
    })?;

    let dll_bytes = read_pe_file(&dll)?;
    validate_rgss_library(&dll_bytes, &dll)?;

    let mut files = BTreeMap::new();
    files.insert("Game.exe".to_string(), bytes);
    files.insert(format!("System/{RGSS_DLL_NAME}"), dll_bytes);

    Ok(NativeRuntime {
        executable_source: executable.to_string_lossy().into_owned(),
        files,
    })
}

fn read_from_installation(installation: &Path) -> Result<NativeRuntime, NativeRuntimeError> {
    let dlls = candidate_dlls(installation).map_err(|error| {
        NativeRuntimeError::not_found(format!(
            "{}. Select Game.exe from a complete VX Ace game instead.",
            error.cause
        ))
    })?;

    let mut last_error = None;
    let mut player = None;
    for dll in dlls {
        let image = match read_pe_file(&dll) {
            Ok(image) => image,
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };
        match extract_rcdata(&image, PLAYER_RESOURCE_ID..=PLAYER_RESOURCE_ID) {
            Ok(resources) => {
                let Some(payloads) = resources.get(&PLAYER_RESOURCE_ID) else {
                    last_error = Some(NativeRuntimeError::invalid(format!(
                        "{} has no RCDATA resource {PLAYER_RESOURCE_ID} (the VX Ace player executable)",
                        dll.display()
                    )));
                    continue;
                };
                let mut chosen = None;
                let mut candidate_errors = Vec::new();
                for (language, payload) in payloads {
                    match validate_player_executable(payload, &dll) {
                        Ok(()) => {
                            chosen = Some(payload.clone());
                            break;
                        }
                        Err(error) => {
                            candidate_errors
                                .push(format!("language 0x{language:04X}: {}", error.cause));
                        }
                    }
                }
                match chosen {
                    Some(bytes) => {
                        player = Some((bytes, dll));
                        break;
                    }
                    None => {
                        last_error = Some(NativeRuntimeError::invalid(format!(
                            "{} RCDATA {PLAYER_RESOURCE_ID} is not the VX Ace player executable: {}",
                            dll.display(),
                            candidate_errors.join("; ")
                        )));
                    }
                }
            }
            Err(cause) => {
                last_error = Some(NativeRuntimeError::invalid(format!(
                    "{}: {cause}",
                    dll.display()
                )));
            }
        }
    }

    let (executable, source_dll) = player.ok_or_else(|| {
        let hint = "Select Game.exe from a complete VX Ace game instead.";
        match last_error {
            Some(error) => NativeRuntimeError {
                code: error.code,
                cause: format!("{} {hint}", error.cause),
            },
            None => NativeRuntimeError::not_found(format!(
                "no VX Ace player executable was found in {}. {hint}",
                installation.display()
            )),
        }
    })?;

    let dll = [
        installation.join("System").join(RGSS_DLL_NAME),
        installation.join(RGSS_DLL_NAME),
    ]
    .into_iter()
    .find(|candidate| candidate.is_file())
    .ok_or_else(|| {
        NativeRuntimeError::not_found(format!(
            "{RGSS_DLL_NAME} was not found in {}. Reinstall RPG Maker VX Ace, or select Game.exe from a complete VX Ace game.",
            installation.display()
        ))
    })?;

    let dll_bytes = read_pe_file(&dll)?;
    validate_rgss_library(&dll_bytes, &dll)?;

    let mut files = BTreeMap::new();
    files.insert("Game.exe".to_string(), executable);
    files.insert(format!("System/{RGSS_DLL_NAME}"), dll_bytes);

    Ok(NativeRuntime {
        executable_source: format!("{} (RCDATA {PLAYER_RESOURCE_ID})", source_dll.display()),
        files,
    })
}

fn read_pe_file(path: &Path) -> Result<Vec<u8>, NativeRuntimeError> {
    let metadata = std::fs::metadata(path).map_err(|error| {
        NativeRuntimeError::not_found(format!("cannot read {}: {error}", path.display()))
    })?;
    if metadata.len() > MAX_PE_BYTES {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is larger than the supported {MAX_PE_BYTES} byte limit",
            path.display()
        )));
    }
    std::fs::read(path).map_err(|error| {
        NativeRuntimeError::not_found(format!("cannot read {}: {error}", path.display()))
    })
}

fn validate_player_executable(bytes: &[u8], source: &Path) -> Result<(), NativeRuntimeError> {
    let image = parse_pe(bytes)
        .map_err(|cause| NativeRuntimeError::invalid(format!("{}: {cause}", source.display())))?;
    if image.machine != IMAGE_FILE_MACHINE_I386 {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is not a 32-bit x86 image (machine {:#06x}); it is not the VX Ace player",
            source.display(),
            image.machine
        )));
    }
    if image.characteristics & IMAGE_FILE_DLL != 0 {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is a DLL, not the VX Ace player executable",
            source.display()
        )));
    }
    if image.subsystem != IMAGE_SUBSYSTEM_WINDOWS_GUI {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is not a Windows GUI executable (subsystem {}); it is not the VX Ace player",
            source.display(),
            image.subsystem
        )));
    }
    if !image.contains_bytes(RGSS_PLAYER_ENTRY) {
        return Err(NativeRuntimeError::invalid(format!(
            "{} does not reference the RGSS player entry point RGSSGameMain. Choose Game.exe from a complete VX Ace game, not the RPG Maker editor.",
            source.display()
        )));
    }
    Ok(())
}

fn validate_rgss_library(bytes: &[u8], source: &Path) -> Result<(), NativeRuntimeError> {
    let image = parse_pe(bytes)
        .map_err(|cause| NativeRuntimeError::invalid(format!("{}: {cause}", source.display())))?;
    if image.machine != IMAGE_FILE_MACHINE_I386 {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is not a 32-bit x86 image (machine {:#06x}); it is not RGSS300",
            source.display(),
            image.machine
        )));
    }
    if image.characteristics & IMAGE_FILE_DLL == 0 {
        return Err(NativeRuntimeError::invalid(format!(
            "{} is not a DLL; it is not RGSS300",
            source.display()
        )));
    }
    if !image.contains_bytes(RGSS_LIBRARY_ENTRY) {
        return Err(NativeRuntimeError::invalid(format!(
            "{} does not export the RGSS entry point RGSSInitialize3; it is not the VX Ace RGSS library",
            source.display()
        )));
    }
    Ok(())
}
