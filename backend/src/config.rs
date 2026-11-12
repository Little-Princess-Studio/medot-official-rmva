//! The RGSS-Godot runtime is a resource owned by the RMVA template package.
use std::path::{Path, PathBuf};

fn runtime_root(executable: &Path, source_package: &Path) -> Option<PathBuf> {
    let installed = executable
        .parent()
        .and_then(Path::parent)
        .map(|package| package.join("runtime/rgss-godot"));
    installed
        .into_iter()
        .chain([source_package.join("runtime/rgss-godot")])
        .find(|root| {
            root.join("project.godot").is_file()
                && ["RGSS", "Scripts", "Scenes"]
                    .iter()
                    .all(|entry| root.join(entry).is_dir())
        })
}

pub fn source_root() -> Option<String> {
    let executable = std::env::current_exe().ok()?;
    let package = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?;
    runtime_root(&executable, package).map(|root| root.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn source_checkout_supplies_the_real_runtime_without_user_config() {
        let root = source_root().expect("source template includes its runtime");
        assert!(Path::new(&root).join("project.godot").is_file());
    }

    #[test]
    fn installed_package_runtime_precedes_source_checkout() {
        let temp = std::env::temp_dir().join(format!("medot-runtime-{}", std::process::id()));
        let runtime = temp.join("runtime/rgss-godot");
        for directory in ["RGSS", "Scripts", "Scenes"] {
            std::fs::create_dir_all(runtime.join(directory)).expect("runtime directory");
        }
        std::fs::write(runtime.join("project.godot"), "config_version=5").expect("project config");
        let executable = temp.join("bin/medot-template-rmva.exe");
        assert_eq!(
            runtime_root(&executable, Path::new("missing-source")),
            Some(runtime)
        );
        std::fs::remove_dir_all(temp).expect("remove temporary package");
    }

    #[test]
    fn incomplete_package_without_source_runtime_is_rejected() {
        assert_eq!(
            runtime_root(
                Path::new("missing/bin/template"),
                Path::new("missing-source")
            ),
            None
        );
    }
}
