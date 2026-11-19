#![recursion_limit = "256"]

mod config;
mod default_project;
mod mruby;
mod native_project;
mod rmva_fixtures;
mod rtp;
mod scripts;
pub use scripts::{export_scripts, pack_script_bytes, ScriptSection};

pub use config::source_root;
pub use default_project::{
    read_default_project, DefaultProject, DefaultProjectError, DEFAULT_PROJECT_FILES,
};
pub use mruby::{
    create_rmva_seed, dump_rvdata2_to_staged_file, parse_rvdata2, serialize_rvdata2_bytes,
};
pub use native_project::{read_native_runtime, NativeRuntime, NativeRuntimeError};
pub use rmva_fixtures::{generate_rmva_fixtures, inspect_rmva_fixtures, inspect_rmva_maps};
pub use rtp::detect_rtp_path;
