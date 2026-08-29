#![recursion_limit = "256"]

mod mruby;
mod rmva_fixtures;

pub use mruby::{dump_rvdata2_to_staged_file, parse_rvdata2};
pub use rmva_fixtures::{generate_rmva_fixtures, inspect_rmva_fixtures, inspect_rmva_maps};
