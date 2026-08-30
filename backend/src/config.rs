//! Configuration owned by the RMVA template.
//!
//! The editor core deliberately knows nothing about RMVA settings: a format
//! that lives in its own repository configures itself, otherwise every new
//! format would have to add a field to the core's config struct and the
//! process split would only be skin deep.
//!
//! The file sits next to the executable, the same place the editor reads its
//! own `medot.config.json` from, because the template binary is installed
//! alongside the editor binary.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

const CONFIG_FILE_NAME: &str = "medot.rmva.config.json";

/// `medot.rmva.config.json` shape. Every field is optional so a missing or
/// partial file never stops the template from starting - an unset source root
/// is reported when a project is actually created, not at boot.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RmvaConfig {
    /// Absolute path to the RGSS-Godot runtime the scaffolder copies from.
    /// Machine-specific and absent by default, so project creation reports a
    /// missing path instead of silently using another developer's layout.
    #[serde(default, rename = "sourceRoot")]
    pub source_root: Option<String>,
}

fn config_path() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join(CONFIG_FILE_NAME)))
}

/// Load the template's config, falling back to defaults when the file is
/// absent, unreadable, or malformed.
///
/// A broken config degrades to "unset" rather than killing the template: the
/// editor would lose rvdata2 support entirely for what is a recoverable
/// user-side typo, and the resulting error would point at the RPC layer
/// instead of the file that actually needs fixing.
pub fn load_rmva_config() -> RmvaConfig {
    config_path().map_or_else(RmvaConfig::default, |path| load_from(&path))
}

fn load_from(path: &std::path::Path) -> RmvaConfig {
    if !path.is_file() {
        return RmvaConfig::default();
    }

    match std::fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_else(|error| {
            eprintln!(
                "[rmva-config] failed to parse {}: {error}; using defaults",
                path.display()
            );
            RmvaConfig::default()
        }),
        Err(error) => {
            eprintln!(
                "[rmva-config] failed to read {}: {error}; using defaults",
                path.display()
            );
            RmvaConfig::default()
        }
    }
}

/// The configured runtime source root, if any. `None` and an empty/whitespace
/// string collapse to the same thing so the frontend has one case to handle:
/// a blank value in the file is a value the user has not filled in.
pub fn source_root() -> Option<String> {
    load_rmva_config()
        .source_root
        .map(|root| root.trim().to_string())
        .filter(|root| !root.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("medot-rmva-config-{name}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir should be creatable");
        dir
    }

    #[test]
    fn a_missing_file_yields_defaults() {
        let dir = temp_dir("missing");
        let config = load_from(&dir.join(CONFIG_FILE_NAME));
        assert_eq!(config.source_root, None);
    }

    #[test]
    fn malformed_json_yields_defaults_rather_than_panicking() {
        let dir = temp_dir("malformed");
        let path = dir.join(CONFIG_FILE_NAME);
        std::fs::write(&path, "{ not json at all").expect("write should succeed");

        let config = load_from(&path);

        assert_eq!(config.source_root, None);
    }

    #[test]
    fn a_configured_source_root_is_read() {
        let dir = temp_dir("configured");
        let path = dir.join(CONFIG_FILE_NAME);
        std::fs::write(&path, r#"{"sourceRoot":"D:\\RGSS-Godot"}"#).expect("write should succeed");

        let config = load_from(&path);

        assert_eq!(config.source_root.as_deref(), Some("D:\\RGSS-Godot"));
    }

    #[test]
    fn a_blank_source_root_reads_as_unset() {
        // The frontend has a single "not configured" branch, so whitespace the
        // user left behind must not reach it as a usable path.
        let dir = temp_dir("blank");
        let path = dir.join(CONFIG_FILE_NAME);
        std::fs::write(&path, r#"{"sourceRoot":"   "}"#).expect("write should succeed");

        let config = load_from(&path);

        assert_eq!(
            config
                .source_root
                .map(|root| root.trim().to_string())
                .filter(|root| !root.is_empty()),
            None
        );
    }

    #[test]
    fn unknown_fields_are_ignored_so_the_file_can_grow() {
        let dir = temp_dir("unknown-fields");
        let path = dir.join(CONFIG_FILE_NAME);
        std::fs::write(&path, r#"{"sourceRoot":"D:\\Runtime","futureSetting":42}"#)
            .expect("write should succeed");

        let config = load_from(&path);

        assert_eq!(config.source_root.as_deref(), Some("D:\\Runtime"));
    }
}
