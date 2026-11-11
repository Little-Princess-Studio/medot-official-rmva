use std::{
    env, fs, io,
    path::{Path, PathBuf},
    process::Command,
};

const MRUBY_DLLS: &[&str] = &["libmruby_x64.dll", "libmruby_marshal_c_ext_x64.dll"];

/// Windows keeps the historical two-library split (core + a separate marshal
/// C extension). Unix ships a single library because `scripts/build-mruby.sh`
/// folds the `mruby-marshal-c` mrbgem straight into the mruby archives, so
/// `mrb_mruby_marshal_c_gem_init` lives inside `libmruby_x64` there.
fn mruby_library_file(target_os: &str) -> &'static str {
    match target_os {
        "windows" => "libmruby_x64.dll",
        "macos" => "libmruby_x64.dylib",
        _ => "libmruby_x64.so",
    }
}

fn main() {
    let manifest_dir =
        PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR is set"));
    let libs_dir = manifest_dir.join("libs");
    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();

    println!("cargo:rerun-if-changed=build.rs");
    for dll in MRUBY_DLLS {
        println!("cargo:rerun-if-changed=libs/{dll}");
    }
    println!(
        "cargo:rerun-if-changed=libs/{}",
        mruby_library_file(&target_os)
    );

    let library = libs_dir.join(mruby_library_file(&target_os));
    if !library.exists() {
        panic!(
            "native mruby library not found at {}.\n\
             Build it first: scripts/build-mruby.sh (needs the vendor/ submodules, rake and xmake).",
            library.display()
        );
    }

    if target_os == "windows" {
        ensure_windows_link_artifacts(&libs_dir);
        copy_runtime_dlls(&libs_dir).expect("failed to copy mruby DLLs to Cargo output directory");
    }

    println!(
        "cargo:rustc-link-search=native={}",
        libs_dir.to_str().expect("libs path is valid UTF-8")
    );
    println!("cargo:rustc-link-lib=dylib=mruby_x64");
    if target_os == "windows" {
        println!("cargo:rustc-link-lib=dylib=mruby_marshal_c_ext_x64");
    } else {
        // Installed packages keep their native dependencies beside the binary.
        let package_rpath = if target_os == "macos" {
            "@loader_path"
        } else {
            "$ORIGIN"
        };
        println!("cargo:rustc-link-arg=-Wl,-rpath,{package_rpath}");
        // Cargo does not add libs/ to the runtime search path, so the linked
        // binary (and every `cargo test` harness) would fail to load the dylib
        // at startup without an explicit rpath.
        println!(
            "cargo:rustc-link-arg=-Wl,-rpath,{}",
            libs_dir.to_str().expect("libs path is valid UTF-8")
        );
    }
}

fn ensure_windows_link_artifacts(resources_dir: &Path) {
    ensure_import_library(
        resources_dir,
        "mruby_x64",
        "libmruby_x64.dll",
        &[
            "mrb_open",
            "mrb_close",
            "mrb_load_string",
            "mrb_define_module",
            "mrb_module_get",
            "mrb_class_get",
            "mrb_define_method",
            "mrb_get_args",
            "mrb_raise",
            "mrb_check_error",
            "mrb_obj_as_string",
            "mrb_string_value_cstr",
        ],
    );
    ensure_import_library(
        resources_dir,
        "mruby_marshal_c_ext_x64",
        "libmruby_marshal_c_ext_x64.dll",
        &["mrb_mruby_marshal_c_gem_init"],
    );
}

fn ensure_import_library(resources_dir: &Path, stem: &str, dll_name: &str, exports: &[&str]) {
    let dll_path = resources_dir.join(dll_name);
    if !dll_path.exists() {
        panic!("required mruby DLL is missing: {}", dll_path.display());
    }

    let def_path = resources_dir.join(format!("{stem}.def"));
    let lib_path = resources_dir.join(format!("{stem}.lib"));
    let def_content = import_def(dll_name, exports);
    let def_changed = fs::read_to_string(&def_path).map_or(true, |current| current != def_content);

    if def_changed {
        fs::write(&def_path, def_content)
            .unwrap_or_else(|error| panic!("failed to write {}: {error}", def_path.display()));
        let _ = fs::remove_file(&lib_path);
    }

    if lib_path.exists() {
        return;
    }

    let mut command = lib_tool_command().unwrap_or_else(|| {
        panic!(
            "MSVC lib.exe was not found; cannot create import library for {}",
            dll_name
        )
    });
    command
        .arg(format!("/DEF:{}", def_path.display()))
        .arg("/MACHINE:X64")
        .arg(format!("/OUT:{}", lib_path.display()))
        .arg("/NOLOGO");

    let output = command
        .output()
        .unwrap_or_else(|error| panic!("failed to run MSVC lib.exe for {}: {}", dll_name, error));

    if !output.status.success() {
        panic!(
            "failed to create import library {}:\nstdout:\n{}\nstderr:\n{}",
            lib_path.display(),
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

fn import_def(dll_name: &str, exports: &[&str]) -> String {
    let mut content = format!("LIBRARY {dll_name}\nEXPORTS\n");
    for export in exports {
        content.push_str("    ");
        content.push_str(export);
        content.push('\n');
    }
    content
}

fn lib_tool_command() -> Option<Command> {
    if let Ok(path) = env::var("LIB_EXE") {
        return Some(Command::new(path));
    }

    let target = env::var("TARGET").ok()?;
    if let Some(tool) = cc::windows_registry::find_tool(&target, "lib.exe") {
        return Some(tool.to_command());
    }

    find_vs_lib_exe().map(Command::new)
}

fn find_vs_lib_exe() -> Option<PathBuf> {
    let vswhere =
        Path::new(r"C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe");
    if !vswhere.exists() {
        return None;
    }

    let output = Command::new(vswhere)
        .args([
            "-latest",
            "-products",
            "*",
            "-requires",
            "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
            "-property",
            "installationPath",
        ])
        .output()
        .ok()?;

    if !output.status.success() {
        return None;
    }

    let install_path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if install_path.is_empty() {
        return None;
    }

    let tools_dir = Path::new(&install_path)
        .join("VC")
        .join("Tools")
        .join("MSVC");
    let mut versions = fs::read_dir(tools_dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .collect::<Vec<_>>();
    versions.sort_by(|left, right| right.file_name().cmp(&left.file_name()));

    versions
        .into_iter()
        .map(|version| {
            version
                .join("bin")
                .join("HostX64")
                .join("x64")
                .join("lib.exe")
        })
        .find(|path| path.exists())
}

fn copy_runtime_dlls(resources_dir: &Path) -> io::Result<()> {
    let out_dir = match env::var_os("OUT_DIR") {
        Some(out_dir) => PathBuf::from(out_dir),
        None => return Ok(()),
    };

    let Some(profile_dir) = out_dir.ancestors().nth(3) else {
        return Ok(());
    };

    let output_dirs = [profile_dir.to_path_buf(), profile_dir.join("deps")];
    for output_dir in output_dirs {
        fs::create_dir_all(&output_dir)?;
        for dll in MRUBY_DLLS {
            fs::copy(resources_dir.join(dll), output_dir.join(dll))?;
        }
    }

    Ok(())
}
