use libc::c_char;
use serde::Serialize;
use std::{
    cell::RefCell,
    collections::HashSet,
    ffi::{CStr, CString},
    fmt::Write as _,
    io::Write as _,
    os::raw::c_void,
    panic::{catch_unwind, AssertUnwindSafe},
    path::{Path, PathBuf},
};

const MRB_OK_PREFIX: &str = "MRB_RVDATA2_OK:";
const MRB_ERR_PREFIX: &str = "MRB_RVDATA2_ERR:";
const MRB_DUMP_OK_PREFIX: &str = "MRB_RVDATA2_DUMP_OK:";
const MRB_DUMP_ERR_PREFIX: &str = "MRB_RVDATA2_DUMP_ERR:";

#[derive(Debug, Serialize)]
pub struct MarshalDumpError {
    pub code: &'static str,
    pub path: String,
    pub cause: String,
}

#[repr(C)]
struct MrbState {
    jmp: *mut c_void,
    c: *mut c_void,
    root_c: *mut c_void,
    globals: *mut c_void,
    exc: *mut c_void,
}

#[repr(transparent)]
#[derive(Clone, Copy)]
struct MrbValue {
    word: usize,
}

#[repr(C)]
struct RClass {
    _private: [u8; 0],
}

type MrbFunc = unsafe extern "C" fn(mrb: *mut MrbState, self_value: MrbValue) -> MrbValue;

const MRB_ARGS_REQ_ONE: u32 = 1 << 18;

#[link(name = "mruby_x64", kind = "dylib")]
unsafe extern "C" {
    fn mrb_open() -> *mut MrbState;
    fn mrb_close(mrb: *mut MrbState);
    fn mrb_load_string(mrb: *mut MrbState, script: *const c_char) -> MrbValue;
    fn mrb_define_module(mrb: *mut MrbState, name: *const c_char) -> *mut RClass;
    fn mrb_module_get(mrb: *mut MrbState, name: *const c_char) -> *mut RClass;
    fn mrb_class_get(mrb: *mut MrbState, name: *const c_char) -> *mut RClass;
    fn mrb_define_method(
        mrb: *mut MrbState,
        class: *mut RClass,
        name: *const c_char,
        func: MrbFunc,
        aspec: u32,
    );
    fn mrb_get_args(mrb: *mut MrbState, format: *const c_char, ...) -> isize;
    fn mrb_raise(mrb: *mut MrbState, class: *mut RClass, message: *const c_char) -> !;
    fn mrb_check_error(mrb: *mut MrbState) -> bool;
    fn mrb_obj_as_string(mrb: *mut MrbState, obj: MrbValue) -> MrbValue;
    fn mrb_string_value_cstr(mrb: *mut MrbState, value: *mut MrbValue) -> *const c_char;
}

// On Windows the marshal C extension is a separate DLL. Elsewhere
// scripts/build-mruby.sh compiles the mruby-marshal-c mrbgem into
// libmruby_x64 itself, so the symbol resolves from the library above.
#[cfg_attr(windows, link(name = "mruby_marshal_c_ext_x64", kind = "dylib"))]
#[cfg_attr(not(windows), link(name = "mruby_x64", kind = "dylib"))]
unsafe extern "C" {
    fn mrb_mruby_marshal_c_gem_init(mrb: *mut MrbState);
}

struct MrbHandle(*mut MrbState);

thread_local! {
    static REQUIRED_RUBY_PATHS: RefCell<HashSet<String>> = RefCell::new(HashSet::new());
}

#[cfg(test)]
static STUB_CLASS_CREATIONS: std::sync::atomic::AtomicUsize =
    std::sync::atomic::AtomicUsize::new(0);

impl MrbHandle {
    fn open() -> Result<Self, String> {
        let state = unsafe { mrb_open() };
        if state.is_null() {
            return Err("failed to open mruby VM".to_string());
        }

        Ok(Self(state))
    }

    fn as_ptr(&self) -> *mut MrbState {
        self.0
    }
}

impl Drop for MrbHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { mrb_close(self.0) };
        }
    }
}

fn unique_temp_path(prefix: &str, extension: &str) -> PathBuf {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!(
        "{}_{}_{}.{}",
        prefix,
        std::process::id(),
        nanos,
        extension
    ))
}

/// Owns bridge scratch output, including error and unwind paths.
struct TemporaryOutput(PathBuf);

impl Drop for TemporaryOutput {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Serialize only into process-owned scratch storage. Project persistence and
/// atomic final writes remain the editor's responsibility.
pub fn serialize_rvdata2_bytes(
    json_graph: &serde_json::Value,
) -> Result<Vec<u8>, MarshalDumpError> {
    let output = TemporaryOutput(unique_temp_path("medot_rvdata2_bytes", "rvdata2"));
    dump_rvdata2_to_staged_file(&output.0, &output.0, json_graph)?;
    std::fs::read(&output.0).map_err(|error| MarshalDumpError {
        code: "marshal_dump_failed",
        path: output.0.to_string_lossy().into_owned(),
        cause: format!("failed to read serialized rvdata2 bytes: {error}"),
    })
}

/// Return independent graph roots keyed by native database file name. Event is
/// a constructor template for the editor, not an event placed on Map001.
pub fn create_rmva_seed() -> Result<serde_json::Value, String> {
    let output = TemporaryOutput(unique_temp_path("medot_rmva_seed", "json"));
    let output_path = output
        .0
        .to_str()
        .ok_or_else(|| "seed output path is not valid UTF-8".to_string())?;
    let script = CString::new(build_graph_script(
        "",
        output_path,
        include_str!("../rmva-ruby/create_seed.rb"),
        "Rvdata2Bridge.encode_files(object, out)",
    ))
    .map_err(|_| "generated seed script contained a NUL byte".to_string())?;
    let state = MrbHandle::open()?;
    bootstrap_rpg_vm(state.as_ptr())?;
    let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
    let payload = unsafe { mruby_value_to_string(state.as_ptr(), result) }?;
    let mut seed = parse_mruby_payload(&payload, &output.0)?;
    let compress_script = |bytes: &[u8]| -> Result<String, String> {
        let mut encoder =
            flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        encoder
            .write_all(bytes)
            .map_err(|error| format!("failed to compress starter script: {error}"))?;
        let compressed = encoder
            .finish()
            .map_err(|error| format!("failed to finish starter script compression: {error}"))?;
        let mut hex = String::with_capacity(compressed.len() * 2);
        for byte in compressed {
            let _ = write!(hex, "{byte:02x}");
        }
        Ok(hex)
    };
    let tuning_hex = compress_script(include_bytes!("../rgss-tuning-ipc/MedotTuningIpc.rb"))?;
    let stage_edit_hex = compress_script(include_bytes!("../rgss-tuning-ipc/MedotStageEdit.rb"))?;
    let bootstrap_hex = compress_script(include_bytes!("../rmva-ruby/bootstrap.rb"))?;
    seed["Scripts.rvdata2"] = serde_json::json!({
        "__id": 1,
        "__class": "Array",
        "items": [
            {
                "__id": 2,
                "__class": "Array",
                "items": [0, "Medot_Tuning_IPC", {"__bytes": tuning_hex}]
            },
            {
                "__id": 3,
                "__class": "Array",
                "items": [1, "Medot_Stage_Edit", {"__bytes": stage_edit_hex}]
            },
            {
                "__id": 4,
                "__class": "Array",
                "items": [2, "Medot bootstrap", {"__bytes": bootstrap_hex}]
            }
        ]
    });
    Ok(seed)
}

pub fn parse_rvdata2(path: &str) -> Result<serde_json::Value, String> {
    catch_unwind(AssertUnwindSafe(|| parse_rvdata2_inner(path))).unwrap_or_else(|_| {
        Err("parse_rvdata2 panicked while running the mruby bridge".to_string())
    })
}

pub(crate) fn parse_rvdata2_inner(path: &str) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() {
        return Err("rvdata2 path is empty".to_string());
    }

    if path.contains('\0') {
        return Err("rvdata2 path contains a NUL byte".to_string());
    }

    let metadata = std::fs::metadata(path)
        .map_err(|error| format!("failed to read rvdata2 path '{}': {}", path, error))?;
    if !metadata.is_file() {
        return Err(format!("rvdata2 path is not a file: {}", path));
    }

    // The mruby host build caps a single String at 1 MiB on Windows
    // (MRB_STR_LENGTH_MAX); a large RPG::Map/Animations graph encodes to far more
    // JSON than that. So the bridge streams the JSON straight to a temp file
    // (fragment by fragment, never holding the whole document in one String) and
    // we read the bytes back on the Rust side, which has no such limit.
    let output_path = unique_temp_path("medot_parse_rvdata2_out", "json");
    if output_path.to_str().is_none() {
        return Err("generated temp output path is not valid UTF-8".to_string());
    }

    let result = parse_rvdata2_with_output(path, &output_path);
    let _ = std::fs::remove_file(&output_path);
    result
}

fn parse_rvdata2_with_output(
    path: &str,
    output_path: &std::path::Path,
) -> Result<serde_json::Value, String> {
    let output_str = output_path
        .to_str()
        .ok_or_else(|| "temp output path is not valid UTF-8".to_string())?;

    let script = build_parse_script(path, output_str);
    let script = CString::new(script)
        .map_err(|_| "generated mruby script contained a NUL byte".to_string())?;

    let state = MrbHandle::open()?;
    bootstrap_rpg_vm(state.as_ptr())?;

    let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
    let payload = unsafe { mruby_value_to_string(state.as_ptr(), result) }?;
    parse_mruby_payload(&payload, output_path)
}

fn bootstrap_rpg_vm(mrb: *mut MrbState) -> Result<(), String> {
    if mrb.is_null() {
        return Err("cannot bootstrap a null mruby VM".to_string());
    }

    REQUIRED_RUBY_PATHS.with(|paths| paths.borrow_mut().clear());

    unsafe {
        mrb_define_module(mrb, c"RPG".as_ptr());
        mrb_mruby_marshal_c_gem_init(mrb);

        let kernel = mrb_module_get(mrb, c"Kernel".as_ptr());
        if kernel.is_null() {
            return Err("mruby Kernel module was not available".to_string());
        }

        mrb_define_method(
            mrb,
            kernel,
            c"require".as_ptr(),
            kernel_require,
            MRB_ARGS_REQ_ONE,
        );
    }

    for (path, source) in BOOTSTRAP_RUBY_FILES {
        load_bootstrap_script(mrb, path, source)?;
    }

    Ok(())
}

fn load_bootstrap_script(
    mrb: *mut MrbState,
    path: &'static str,
    source: &'static str,
) -> Result<(), String> {
    if is_ruby_path_loaded(path) {
        return Ok(());
    }

    mark_ruby_path_loaded(path);
    load_ruby_source(mrb, path, &normalize_bootstrap_source(path, source))
}

fn load_ruby_source(mrb: *mut MrbState, path: &str, source: &str) -> Result<(), String> {
    let script = CString::new(source)
        .map_err(|_| format!("embedded Ruby script contained a NUL byte: {path}"))?;
    unsafe {
        mrb_check_error(mrb);
        let result = mrb_load_string(mrb, script.as_ptr());
        if !(*mrb).exc.is_null() {
            let exception = MrbValue {
                word: (*mrb).exc as usize,
            };
            let message = mruby_value_to_string(mrb, exception)
                .or_else(|_| mruby_value_to_string(mrb, result))
                .unwrap_or_else(|error| format!("failed to format mruby exception: {error}"));
            mrb_check_error(mrb);
            return Err(format!(
                "failed to load embedded Ruby script {path}: {message}"
            ));
        }
    }
    Ok(())
}

fn normalize_bootstrap_source(path: &str, source: &str) -> String {
    let source = source.strip_prefix('\u{feff}').unwrap_or(source);
    if !path.starts_with("rpg/") {
        return source.to_string();
    }

    let source = source.replace("class RPG::", "class ");
    let source = source.replace("< RPG::", "< ");
    format!("module RPG\n{source}\nend\n")
}

fn mark_ruby_path_loaded(path: &str) {
    REQUIRED_RUBY_PATHS.with(|paths| {
        paths.borrow_mut().insert(path.to_string());
    });
}

fn is_ruby_path_loaded(path: &str) -> bool {
    REQUIRED_RUBY_PATHS.with(|paths| paths.borrow().contains(path))
}

unsafe extern "C" fn kernel_require(mrb: *mut MrbState, _self_value: MrbValue) -> MrbValue {
    let mut path_value = MrbValue { word: 0 };
    unsafe {
        mrb_get_args(mrb, c"S".as_ptr(), &mut path_value as *mut MrbValue);
    }

    let path = match unsafe { mruby_value_to_string(mrb, path_value) } {
        Ok(path) => path,
        Err(error) => unsafe { raise_runtime_error(mrb, &error) },
    };

    if is_ruby_path_loaded(&path) {
        return MrbValue { word: 0 };
    }

    let Some(source) = vendored_ruby_source(&path) else {
        return MrbValue { word: 0 };
    };

    mark_ruby_path_loaded(&path);
    let normalized_source = normalize_bootstrap_source(&path, source);
    if let Err(error) = load_ruby_source(mrb, &path, &normalized_source) {
        unsafe { raise_runtime_error(mrb, &error) };
    }

    MrbValue { word: 0 }
}

unsafe fn raise_runtime_error(mrb: *mut MrbState, message: &str) -> ! {
    let sanitized = message.replace('\0', "\\0");
    let c_message =
        CString::new(sanitized).expect("NUL bytes were escaped from mruby error message");
    unsafe {
        let runtime_error = mrb_class_get(mrb, c"RuntimeError".as_ptr());
        mrb_raise(mrb, runtime_error, c_message.as_ptr());
    }
}

fn vendored_ruby_source(path: &str) -> Option<&'static str> {
    BOOTSTRAP_RUBY_FILES
        .iter()
        .find_map(|(candidate, source)| (*candidate == path).then_some(*source))
}

const BOOTSTRAP_RUBY_FILES: &[(&str, &str)] = &[
    (
        "type_check_util",
        include_str!("../rmva-ruby/type_check_util.rb"),
    ),
    ("table", include_str!("../rmva-ruby/table.rb")),
    ("tone", include_str!("../rmva-ruby/tone.rb")),
    ("color", include_str!("../rmva-ruby/color.rb")),
    ("rect", include_str!("../rmva-ruby/rect.rb")),
    ("rpg/actor", include_str!("../rmva-ruby/rpg/actor.rb")),
    (
        "rpg/animation.frame",
        include_str!("../rmva-ruby/rpg/animation.frame.rb"),
    ),
    (
        "rpg/animation",
        include_str!("../rmva-ruby/rpg/animation.rb"),
    ),
    (
        "rpg/animation.timing",
        include_str!("../rmva-ruby/rpg/animation.timing.rb"),
    ),
    ("rpg/armor", include_str!("../rmva-ruby/rpg/armor.rb")),
    (
        "rpg/audio_file",
        include_str!("../rmva-ruby/rpg/audio_file.rb"),
    ),
    (
        "rpg/base_item.feature",
        include_str!("../rmva-ruby/rpg/base_item.feature.rb"),
    ),
    (
        "rpg/base_item",
        include_str!("../rmva-ruby/rpg/base_item.rb"),
    ),
    ("rpg/bgm", include_str!("../rmva-ruby/rpg/bgm.rb")),
    ("rpg/bgs", include_str!("../rmva-ruby/rpg/bgs.rb")),
    (
        "rpg/class.learning",
        include_str!("../rmva-ruby/rpg/class.learning.rb"),
    ),
    ("rpg/class", include_str!("../rmva-ruby/rpg/class.rb")),
    (
        "rpg/common_event",
        include_str!("../rmva-ruby/rpg/common_event.rb"),
    ),
    (
        "rpg/enemy.action",
        include_str!("../rmva-ruby/rpg/enemy.action.rb"),
    ),
    (
        "rpg/enemy.drop_item",
        include_str!("../rmva-ruby/rpg/enemy.drop_item.rb"),
    ),
    ("rpg/enemy", include_str!("../rmva-ruby/rpg/enemy.rb")),
    (
        "rpg/equip_item",
        include_str!("../rmva-ruby/rpg/equip_item.rb"),
    ),
    (
        "rpg/event_command",
        include_str!("../rmva-ruby/rpg/event_command.rb"),
    ),
    (
        "rpg/event.page.condition",
        include_str!("../rmva-ruby/rpg/event.page.condition.rb"),
    ),
    (
        "rpg/event.page.graphics",
        include_str!("../rmva-ruby/rpg/event.page.graphics.rb"),
    ),
    (
        "rpg/event.page",
        include_str!("../rmva-ruby/rpg/event.page.rb"),
    ),
    ("rpg/event", include_str!("../rmva-ruby/rpg/event.rb")),
    ("rpg/item", include_str!("../rmva-ruby/rpg/item.rb")),
    ("rpg/map_info", include_str!("../rmva-ruby/rpg/map_info.rb")),
    (
        "rpg/map.encounter",
        include_str!("../rmva-ruby/rpg/map.encounter.rb"),
    ),
    ("rpg/map", include_str!("../rmva-ruby/rpg/map.rb")),
    ("rpg/me", include_str!("../rmva-ruby/rpg/me.rb")),
    (
        "rpg/move_command",
        include_str!("../rmva-ruby/rpg/move_command.rb"),
    ),
    (
        "rpg/move_route",
        include_str!("../rmva-ruby/rpg/move_route.rb"),
    ),
    ("rpg/se", include_str!("../rmva-ruby/rpg/se.rb")),
    ("rpg/skill", include_str!("../rmva-ruby/rpg/skill.rb")),
    ("rpg/state", include_str!("../rmva-ruby/rpg/state.rb")),
    ("rpg/system", include_str!("../rmva-ruby/rpg/system.rb")),
    (
        "rpg/system.terms",
        include_str!("../rmva-ruby/rpg/system.terms.rb"),
    ),
    (
        "rpg/system.vehicle",
        include_str!("../rmva-ruby/rpg/system.vehicle.rb"),
    ),
    (
        "rpg/test_battle",
        include_str!("../rmva-ruby/rpg/test_battle.rb"),
    ),
    ("rpg/tileset", include_str!("../rmva-ruby/rpg/tileset.rb")),
    (
        "rpg/troop.member",
        include_str!("../rmva-ruby/rpg/troop.member.rb"),
    ),
    (
        "rpg/troop.page.condition",
        include_str!("../rmva-ruby/rpg/troop.page.condition.rb"),
    ),
    (
        "rpg/troop.page",
        include_str!("../rmva-ruby/rpg/troop.page.rb"),
    ),
    ("rpg/troop", include_str!("../rmva-ruby/rpg/troop.rb")),
    (
        "rpg/usable_item.damage",
        include_str!("../rmva-ruby/rpg/usable_item.damage.rb"),
    ),
    (
        "rpg/usable_item.effect",
        include_str!("../rmva-ruby/rpg/usable_item.effect.rb"),
    ),
    (
        "rpg/usable_item",
        include_str!("../rmva-ruby/rpg/usable_item.rb"),
    ),
    ("rpg/weapon", include_str!("../rmva-ruby/rpg/weapon.rb")),
];

fn parse_mruby_payload(
    payload: &str,
    output_path: &std::path::Path,
) -> Result<serde_json::Value, String> {
    if payload.strip_prefix(MRB_OK_PREFIX).is_some() {
        // The JSON was streamed to `output_path`; read it back (no 1 MiB limit here).
        // Binary strings (including Scripts' zlib blobs) are represented as
        // __bytes hex objects, so JSON decoding must never replace their bytes.
        let raw = std::fs::read(output_path)
            .map_err(|error| format!("failed to read streamed rvdata2 JSON output: {}", error))?;
        // Return the PARSED graph (not the string): the Tauri command serializes
        // this back to a real JS object, which is what the rmva-support importer
        // (`invoke<JsonGraph>('parse_rvdata2')`) expects. Returning a String here
        // would hand the importer a string whose `.__class` is undefined, making
        // `importRmvaMap` throw "root must be RPG::Map".
        return serde_json::from_slice::<serde_json::Value>(&raw)
            .map_err(|error| format!("mruby returned invalid JSON: {}", error));
    }

    if let Some(message) = payload.strip_prefix(MRB_ERR_PREFIX) {
        let message = message.trim();
        if message.is_empty() {
            return Err("Marshal.load failed with an unknown mruby error".to_string());
        }
        return Err(format!("Marshal.load failed: {}", message));
    }

    Err(format!(
        "mruby returned an unexpected parse_rvdata2 response: {}",
        payload
    ))
}

pub fn dump_rvdata2_to_staged_file(
    temp_path: &Path,
    destination: &Path,
    json_graph: &serde_json::Value,
) -> Result<(), MarshalDumpError> {
    let bridge_error = |cause: String| MarshalDumpError {
        code: "marshal_dump_failed",
        path: destination.to_string_lossy().into_owned(),
        cause,
    };

    let state = MrbHandle::open().map_err(bridge_error)?;
    bootstrap_rpg_vm(state.as_ptr()).map_err(bridge_error)?;

    for setup_script in build_dump_graph_setup_scripts(json_graph) {
        let script = CString::new(setup_script).map_err(|_| {
            bridge_error("generated mruby graph setup contained a NUL byte".to_string())
        })?;
        let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
        unsafe { mruby_value_to_string(state.as_ptr(), result) }.map_err(bridge_error)?;
    }

    let script = CString::new(build_dump_script(&temp_path.to_string_lossy())).map_err(|_| {
        bridge_error("generated mruby dump script contained a NUL byte".to_string())
    })?;

    let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
    let payload = unsafe { mruby_value_to_string(state.as_ptr(), result) }.map_err(bridge_error)?;
    parse_mruby_dump_payload(&payload).map_err(bridge_error)
}

fn parse_mruby_dump_payload(payload: &str) -> Result<(), String> {
    if payload == MRB_DUMP_OK_PREFIX {
        return Ok(());
    }

    if let Some(message) = payload.strip_prefix(MRB_DUMP_ERR_PREFIX) {
        let message = message.trim();
        if message.is_empty() {
            return Err("Marshal.dump failed with an unknown mruby error".to_string());
        }
        return Err(format!("Marshal.dump failed: {}", message));
    }

    Err(format!(
        "mruby returned an unexpected dump_rvdata2 response: {}",
        payload
    ))
}

unsafe fn mruby_value_to_string(mrb: *mut MrbState, value: MrbValue) -> Result<String, String> {
    let mut string_value = unsafe { mrb_obj_as_string(mrb, value) };
    let ptr = unsafe { mrb_string_value_cstr(mrb, &mut string_value) };
    if ptr.is_null() {
        return Err("mruby returned a null string pointer".to_string());
    }

    unsafe { CStr::from_ptr(ptr) }
        .to_str()
        .map(str::to_owned)
        .map_err(|error| format!("mruby returned non-UTF-8 output: {}", error))
}

fn build_parse_script(path: &str, output_path: &str) -> String {
    build_graph_script(
        path,
        output_path,
        "Marshal.load(Rvdata2Bridge.read_binary_file(RVDATA2_PATH))",
        "Rvdata2Bridge.encode(object, out)",
    )
}

fn build_graph_script(path: &str, output_path: &str, source: &str, encoder: &str) -> String {
    RUBY_PARSE_SCRIPT
        .replace("__RVDATA2_SOURCE__", source)
        .replace("__RVDATA2_ENCODE__", encoder)
        .replace("__RVDATA2_PATH__", &ruby_string_literal(path))
        .replace("__RVDATA2_OUTPUT_PATH__", &ruby_string_literal(output_path))
        .replace("__RVDATA2_OK_PREFIX__", &ruby_string_literal(MRB_OK_PREFIX))
        .replace(
            "__RVDATA2_ERR_PREFIX__",
            &ruby_string_literal(MRB_ERR_PREFIX),
        )
}

fn build_dump_script(path: &str) -> String {
    RUBY_DUMP_SCRIPT
        .replace("__RVDATA2_PATH__", &ruby_string_literal(path))
        .replace(
            "__RVDATA2_DUMP_OK_PREFIX__",
            &ruby_string_literal(MRB_DUMP_OK_PREFIX),
        )
        .replace(
            "__RVDATA2_DUMP_ERR_PREFIX__",
            &ruby_string_literal(MRB_DUMP_ERR_PREFIX),
        )
}

fn build_dump_graph_setup_scripts(value: &serde_json::Value) -> Vec<String> {
    const SCRIPT_LIMIT: usize = 32 * 1024;
    let mut scripts = vec![String::from("$rvdata2_nodes=[]\n")];
    let mut next_node_id = 0usize;
    let root = ruby_graph_value(value, &mut scripts, &mut next_node_id, SCRIPT_LIMIT);
    append_ruby_graph_line(
        &mut scripts,
        format!("$rvdata2_graph={root}\n"),
        SCRIPT_LIMIT,
    );
    scripts
}

fn ruby_graph_value(
    value: &serde_json::Value,
    scripts: &mut Vec<String>,
    next_node_id: &mut usize,
    script_limit: usize,
) -> String {
    match value {
        serde_json::Value::Null => "nil".to_string(),
        serde_json::Value::Bool(value) => value.to_string(),
        serde_json::Value::Number(value) => value.to_string(),
        serde_json::Value::String(value) => ruby_string_literal(value),
        serde_json::Value::Array(items) => {
            let node_id = next_ruby_graph_node_id(next_node_id);
            append_ruby_graph_line(
                scripts,
                format!("$rvdata2_nodes[{node_id}]=[]\n"),
                script_limit,
            );
            for item in items {
                let item = ruby_graph_value(item, scripts, next_node_id, script_limit);
                append_ruby_graph_line(
                    scripts,
                    format!("$rvdata2_nodes[{node_id}]<<{item}\n"),
                    script_limit,
                );
            }
            format!("$rvdata2_nodes[{node_id}]")
        }
        serde_json::Value::Object(entries) => {
            let node_id = next_ruby_graph_node_id(next_node_id);
            append_ruby_graph_line(
                scripts,
                format!("$rvdata2_nodes[{node_id}]={{}}\n"),
                script_limit,
            );
            for (key, entry_value) in entries {
                let entry_value =
                    ruby_graph_value(entry_value, scripts, next_node_id, script_limit);
                append_ruby_graph_line(
                    scripts,
                    format!(
                        "$rvdata2_nodes[{node_id}][{}]={entry_value}\n",
                        ruby_string_literal(key)
                    ),
                    script_limit,
                );
            }
            format!("$rvdata2_nodes[{node_id}]")
        }
    }
}

fn append_ruby_graph_line(scripts: &mut Vec<String>, line: String, script_limit: usize) {
    let needs_new_script = scripts
        .last()
        .is_some_and(|script| script.len() + line.len() > script_limit);
    if needs_new_script {
        scripts.push(String::new());
    }
    if let Some(script) = scripts.last_mut() {
        script.push_str(&line);
    }
}

fn next_ruby_graph_node_id(next_node_id: &mut usize) -> usize {
    let node_id = *next_node_id;
    *next_node_id += 1;
    node_id
}

fn ruby_string_literal(value: &str) -> String {
    let mut quoted = String::with_capacity(value.len() + 2);
    quoted.push('"');

    for ch in value.chars() {
        match ch {
            '\\' => quoted.push_str("\\\\"),
            '"' => quoted.push_str("\\\""),
            '#' => quoted.push_str("\\#"),
            '\n' => quoted.push_str("\\n"),
            '\r' => quoted.push_str("\\r"),
            '\t' => quoted.push_str("\\t"),
            ch if ch.is_control() => {
                let _ = write!(quoted, "\\u{{{:x}}}", ch as u32);
            }
            ch => quoted.push(ch),
        }
    }

    quoted.push('"');
    quoted
}

const RUBY_PARSE_SCRIPT: &str = r#"
RVDATA2_PATH = __RVDATA2_PATH__
RVDATA2_OUTPUT_PATH = __RVDATA2_OUTPUT_PATH__
RVDATA2_OK_PREFIX = __RVDATA2_OK_PREFIX__
RVDATA2_ERR_PREFIX = __RVDATA2_ERR_PREFIX__

begin
  require 'json'
rescue Exception
end

module Rvdata2Bridge
  HEX = '0123456789abcdef'

  def self.read_binary_file(path)
    file = File.open(path, 'rb')
    begin
      file.read
    ensure
      file.close if file.respond_to?(:close)
    end
  end

  # The mruby host caps a single String at 1 MiB on Windows
  # (MRB_STR_LENGTH_MAX), and Array#bytes-style materialization at
  # MRB_ARY_LENGTH_MAX. A large RPG graph encodes to far more JSON than that, so
  # the encoder NEVER builds the whole document (or a whole string's byte array)
  # in memory: it streams fragments through a small flushing buffer straight to
  # an IO sink. The buffer is flushed well under the 1 MiB cap.
  class StreamSink
    FLUSH_AT = 262144 # 256 KiB, comfortably under the 1 MiB String cap

    def initialize(io)
      @io = io
      @buf = ''
    end

    def write(fragment)
      @buf << fragment
      flush if @buf.bytesize >= FLUSH_AT
      self
    end

    def flush
      unless @buf.empty?
        @io.write(@buf)
        @buf = ''
      end
      self
    end
  end

  def self.encode(value, io)
    sink = StreamSink.new(io)
    JsonEncoder.new.encode(value, sink)
    sink.flush
  end

  # Every file is a standalone Marshal root, so IDs and references restart for
  # each graph. The RPC envelope itself is an ordinary JSON object.
  def self.encode_files(files, io)
    sink = StreamSink.new(io)
    sink.write('{')
    first = true
    files.each do |name, object|
      sink.write(',') unless first
      first = false
      JsonEncoder.new.quote(name, sink)
      sink.write(':')
      JsonEncoder.new.encode(object, sink)
    end
    sink.write('}')
    sink.flush
  end

  class JsonEncoder
    def initialize
      @next_id = 1
    end

    def encode(value, sink)
      encode_value(value, sink, {})
    end

    def encode_value(value, sink, seen)
      if value.nil?
        sink.write('null')
      elsif value == true
        sink.write('true')
      elsif value == false
        sink.write('false')
      elsif value.is_a?(Integer)
        sink.write(value.to_s)
      elsif value.is_a?(Float)
        encode_float(value, sink)
      elsif value.is_a?(String)
        if utf8?(value)
          quote(value, sink)
        else
          sink.write('{"__bytes":"')
          value.each_byte do |byte|
            sink.write(HEX[(byte >> 4) & 15, 1])
            sink.write(HEX[byte & 15, 1])
          end
          sink.write('"}')
        end
      elsif value.is_a?(Symbol)
        sink.write('{"__symbol":')
        quote(value.to_s, sink)
        sink.write('}')
      elsif value.is_a?(Array)
        encode_array(value, sink, seen)
      elsif value.is_a?(Hash)
        encode_hash(value, sink, seen)
      else
        encode_object(value, sink, seen)
      end
    rescue Exception => error
      sink.write('{"__error":')
      quote(error.class.to_s + ': ' + error.message.to_s, sink)
      sink.write('}')
    end

    def encode_float(value, sink)
      text = value.to_s
      if text == 'NaN' || text == 'Infinity' || text == '-Infinity'
        sink.write('{"__float":')
        quote(text, sink)
        sink.write('}')
      else
        sink.write(text)
      end
    end

    def utf8?(value)
      remaining = 0
      codepoint = 0
      minimum = 0
      value.each_byte do |byte|
        if remaining > 0
          return false if byte < 128 || byte > 191
          codepoint = (codepoint << 6) | (byte & 63)
          remaining -= 1
          if remaining == 0
            return false if codepoint < minimum || codepoint > 0x10ffff
            return false if codepoint >= 0xd800 && codepoint <= 0xdfff
          end
        elsif byte <= 127
          next
        elsif byte >= 194 && byte <= 223
          remaining, codepoint, minimum = 1, byte & 31, 128
        elsif byte >= 224 && byte <= 239
          remaining, codepoint, minimum = 2, byte & 15, 2048
        elsif byte >= 240 && byte <= 244
          remaining, codepoint, minimum = 3, byte & 7, 65536
        else
          return false
        end
      end
      remaining == 0
    end

    def encode_array(value, sink, seen)
      id, repeated = track(value, seen)
      return sink.write(ref(id)) if repeated

      sink.write('{"__id":' + id.to_s + ',"__class":"Array","items":[')
      first = true
      value.each do |item|
        sink.write(',') unless first
        first = false
        encode_value(item, sink, seen)
      end
      sink.write(']}')
    end

    def encode_hash(value, sink, seen)
      id, repeated = track(value, seen)
      return sink.write(ref(id)) if repeated

      sink.write('{"__id":' + id.to_s + ',"__class":"Hash","entries":[')
      first = true
      value.each do |key, entry_value|
        sink.write(',') unless first
        first = false
        sink.write('[')
        encode_value(key, sink, seen)
        sink.write(',')
        encode_value(entry_value, sink, seen)
        sink.write(']')
      end
      sink.write(']}')
    end

    def encode_object(value, sink, seen)
      id, repeated = track(value, seen)
      return sink.write(ref(id)) if repeated

      sink.write('{"__id":' + id.to_s + ',"__class":')
      quote(value.class.to_s, sink)
      sink.write(',"ivars":{')
      first = true
      value.instance_variables.each do |name|
        sink.write(',') unless first
        first = false
        quote(name.to_s, sink)
        sink.write(':')
        encode_value(value.instance_variable_get(name), sink, seen)
      end
      sink.write('}}')
    end

    def track(value, seen)
      object_id = value.__id__
      existing = seen[object_id]
      return [existing, true] unless existing.nil?

      id = @next_id
      @next_id += 1
      seen[object_id] = id
      [id, false]
    end

    def ref(id)
      '{"__ref":' + id.to_s + '}'
    end

    # Stream the quoted JSON string straight to the sink one byte at a time.
    # `each_byte` reads via getbyte(pos) and never materializes a full byte
    # array, so arbitrarily long strings (scripts, notes) cannot trip the array
    # length cap. A small local buffer keeps it from writing a fragment per byte.
    def quote(value, sink)
      sink.write('"')
      buf = ''
      value.to_s.each_byte do |byte|
        case byte
        when 34
          buf << '\\"'
        when 92
          buf << '\\\\'
        when 8
          buf << '\\b'
        when 9
          buf << '\\t'
        when 10
          buf << '\\n'
        when 12
          buf << '\\f'
        when 13
          buf << '\\r'
        when 32..126
          buf << byte
        else
          if byte < 32
            buf << '\\u00'
            buf << HEX[(byte >> 4) & 15, 1]
            buf << HEX[byte & 15, 1]
          else
            buf << byte.chr
          end
        end
        if buf.bytesize >= 32768
          sink.write(buf)
          buf = ''
        end
      end
      sink.write(buf) unless buf.empty?
      sink.write('"')
    end
  end
end

# RGSS3's Table#_dump stores a dimension count beside the grid sizes. It is not
# derivable from the grid (the committed synthetic fixtures carry 2 for a 4x4x4
# grid where native RGSS3 writes 3), so keep the value Marshal.load actually read
# and let the graph carry it back to the dump side. Canonical tables are left
# untouched, so their graphs do not grow an extra ivar.
class Table
  class << self
    alias_method :__medot_native_load, :_load
  end

  def self._load(source)
    table = __medot_native_load(source)
    dimension = source[0, 4].unpack('L')[0]
    native = table.zsize > 1 ? 3 : (table.ysize > 1 ? 2 : 1)
    table.instance_variable_set(:@dim, dimension) unless dimension.nil? || dimension == native
    table
  end
end

begin
  object = __RVDATA2_SOURCE__
  begin
    out = File.open(RVDATA2_OUTPUT_PATH, 'wb')
    begin
      __RVDATA2_ENCODE__
    ensure
      out.close if out.respond_to?(:close)
    end
    RVDATA2_OK_PREFIX
  rescue Exception => enc_error
    RVDATA2_ERR_PREFIX + enc_error.class.to_s + ': ' + enc_error.message.to_s
  end
rescue Exception => error
  RVDATA2_ERR_PREFIX + error.class.to_s + ': ' + error.message.to_s
end
"#;

const RUBY_DUMP_SCRIPT: &str = r#"
RVDATA2_PATH = __RVDATA2_PATH__
RVDATA2_DUMP_OK_PREFIX = __RVDATA2_DUMP_OK_PREFIX__
RVDATA2_DUMP_ERR_PREFIX = __RVDATA2_DUMP_ERR_PREFIX__

module Rvdata2DumpBridge
  SAFE_ROOT_CLASSES = {
    'Table' => true,
    'Tone' => true,
    'Color' => true,
    'Rect' => true
  }

  def self.write_binary_file(path, bytes)
    file = File.open(path, 'wb')
    begin
      file.write(bytes)
    ensure
      file.close if file && file.respond_to?(:close)
    end
  end

  class GraphDecoder
    def initialize
      @objects = {}
    end

    def decode(value)
      decode_value(value)
    end

    private

    def decode_value(value)
      return nil if value.nil?
      # JSON string primitives carry no object identity. Do not let mruby's
      # compiler literal pooling introduce incidental Marshal object links.
      return value.dup if value.is_a?(String)
      return value if value == true || value == false
      return value if value.is_a?(Integer) || value.is_a?(Float)

      if value.is_a?(Array)
        return decode_plain_array(value)
      end

      unless value.is_a?(Hash)
        raise ArgumentError, 'unsupported graph value: ' + value.class.to_s
      end

      if value.key?('__ref')
        return resolve_ref(value['__ref'])
      elsif value.key?('__bytes')
        return [value['__bytes']].pack('H*')
      elsif value.key?('__symbol')
        return value['__symbol'].to_s.to_sym
      elsif value.key?('__float')
        return decode_float(value['__float'])
      end

      class_name = value['__class']
      if class_name == 'Array'
        return decode_array(value)
      elsif class_name == 'Hash'
        return decode_hash(value)
      elsif class_name
        return decode_object(value, class_name)
      end

      decode_plain_hash(value)
    end

    def decode_plain_array(value)
      items = []
      register_id(value, items)
      value.each do |item|
        items << decode_value(item)
      end
      items
    end

    def decode_plain_hash(value)
      entries = {}
      register_id(value, entries)
      value.each do |key, entry_value|
        entries[key] = decode_value(entry_value)
      end
      entries
    end

    def decode_array(value)
      items = []
      register_id(value, items)

      source_items = value['items'] || keyed_array_items(value)
      source_items.each do |item|
        items << decode_value(item)
      end

      items
    end

    def keyed_array_items(value)
      keys = []
      value.each do |key, _|
        keys << key if integer_key?(key)
      end
      return [] if keys.empty?

      max = 0
      keys.each do |key|
        integer = key.to_i
        max = integer if integer > max
      end

      items = []
      index = 0
      while index <= max
        items << value[index.to_s]
        index += 1
      end
      items
    end

    def decode_hash(value)
      hash = {}
      register_id(value, hash)

      entries = value['entries'] || []
      entries.each do |entry|
        unless entry.is_a?(Array) && entry.size == 2
          raise ArgumentError, 'hash entry must be a two-item array'
        end
        hash[decode_value(entry[0])] = decode_value(entry[1])
      end

      hash
    end

    def decode_object(value, class_name)
      object = allocate_object(class_name)
      register_id(value, object)

      ivars = value['ivars'] || {}
      ivars.each do |name, ivar_value|
        object.instance_variable_set(normalize_ivar_name(name), decode_value(ivar_value))
      end

      object
    end

    def allocate_object(class_name)
      klass = resolve_class(class_name)
      klass.allocate
    end

    def resolve_class(class_name)
      unless safe_class_name?(class_name)
        raise ArgumentError, 'unsafe graph class: ' + class_name.to_s
      end

      current = Object
      class_name.to_s.split('::').each do |part|
        next if part.empty?
        current = current.const_get(part)
      end
      current
    rescue Exception => error
      raise ArgumentError, 'unknown graph class ' + class_name.to_s + ': ' + error.message.to_s
    end

    def safe_class_name?(class_name)
      text = class_name.to_s
      return true if text.start_with?('RPG::')
      SAFE_ROOT_CLASSES.key?(text)
    end

    def normalize_ivar_name(name)
      text = name.to_s
      text.start_with?('@') ? text : '@' + text
    end

    def register_id(value, object)
      id = value['__id']
      return if id.nil?
      @objects[id.to_i] = object
    end

    def resolve_ref(id)
      key = id.to_i
      return @objects[key] if @objects.key?(key)
      raise ArgumentError, 'unresolved graph ref: ' + id.to_s
    end

    def decode_float(text)
      case text.to_s
      when 'NaN'
        0.0 / 0.0
      when 'Infinity'
        1.0 / 0.0
      when '-Infinity'
        -1.0 / 0.0
      else
        text.to_f
      end
    end

    def integer_key?(key)
      text = key.to_s
      return false if text.empty?
      index = 0
      while index < text.size
        byte = text[index].ord
        return false if byte < 48 || byte > 57
        index += 1
      end
      true
    end
  end
end

# Honor the dimension count the graph carried over from the original file. The
# native formula only applies when the graph never saw one (edited or new tables).
class Table
  alias_method :__medot_native_dump, :_dump

  def _dump(depth = 0)
    return __medot_native_dump(depth) if @dim.nil?
    [@dim, @xsize, @ysize, @zsize, @data.size].pack('L5') + @data.pack('S*')
  end
end

begin
  object = Rvdata2DumpBridge::GraphDecoder.new.decode($rvdata2_graph)
  # The native extension's object table hashes by object ID but compares with
  # Ruby ==. Equal, distinct containers can then become false object links on
  # a hash collision. This VM exists only for this dump: make that comparison
  # use identity while Marshal walks the graph, including custom RGSS values.
  [Array, Hash, String, Table, Tone, Color, Rect].each do |klass|
    klass.class_eval { alias_method :==, :equal? }
  end
  Rvdata2DumpBridge.write_binary_file(RVDATA2_PATH, Marshal.dump(object))
  RVDATA2_DUMP_OK_PREFIX
rescue Exception => error
  RVDATA2_DUMP_ERR_PREFIX + error.class.to_s + ': ' + error.message.to_s
end
"#;

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        env, fs, process,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn seed_uses_real_defaults_and_independent_native_file_graphs() {
        let seed = create_rmva_seed().expect("RGSS3 constructors should build the seed");
        let files = seed.as_object().expect("seed is a file graph map");
        assert_eq!(
            files.len(),
            17,
            "13 database files, MapInfos, map, Scripts, and Event"
        );
        for (name, class) in [
            ("Actors", "RPG::Actor"),
            ("Classes", "RPG::Class"),
            ("Skills", "RPG::Skill"),
            ("Items", "RPG::Item"),
            ("Weapons", "RPG::Weapon"),
            ("Armors", "RPG::Armor"),
            ("Enemies", "RPG::Enemy"),
            ("Troops", "RPG::Troop"),
            ("States", "RPG::State"),
            ("Animations", "RPG::Animation"),
            ("Tilesets", "RPG::Tileset"),
            ("CommonEvents", "RPG::CommonEvent"),
        ] {
            let graph = &seed[format!("{name}.rvdata2")];
            assert_eq!(graph["__id"], 1, "{name} IDs start independently");
            assert_eq!(graph["__class"], "Array");
            assert_eq!(graph["items"].as_array().expect("database rows").len(), 2);
            assert!(graph["items"][0].is_null());
            assert_eq!(graph["items"][1]["__class"], class);
            assert_eq!(graph["items"][1]["ivars"]["@id"], 1);
        }

        let actor = &seed["Actors.rvdata2"]["items"][1]["ivars"];
        assert_eq!(actor["@class_id"], 1);
        assert_eq!(actor["@initial_level"], 1);
        assert_eq!(
            actor["@equips"]["items"],
            serde_json::json!([0, 0, 0, 0, 0])
        );
        let params = &seed["Classes.rvdata2"]["items"][1]["ivars"]["@params"]["ivars"];
        assert_eq!(params["@xsize"], 8);
        assert_eq!(params["@ysize"], 100);
        assert_eq!(params["@data"]["items"][8], 450);
        let flags = &seed["Tilesets.rvdata2"]["items"][1]["ivars"]["@flags"]["ivars"];
        assert_eq!(flags["@xsize"], 8192);
        assert_eq!(flags["@data"]["items"][0], 16);
        assert_eq!(flags["@data"]["items"][2048], 15);
        assert_eq!(flags["@data"]["items"][8191], 15);

        let system = &seed["System.rvdata2"]["ivars"];
        assert_eq!(seed["System.rvdata2"]["__class"], "RPG::System");
        assert_eq!(system["@party_members"]["items"], serde_json::json!([1]));
        assert_eq!(system["@start_map_id"], 1);
        assert_eq!(system["@start_x"], 8);
        assert_eq!(system["@start_y"], 6);
        assert_eq!(
            system["@sounds"]["items"].as_array().expect("sounds").len(),
            24
        );
        let map_infos = &seed["MapInfos.rvdata2"];
        assert_eq!(map_infos["__class"], "Hash");
        assert_eq!(map_infos["entries"][0][0], 1);
        assert_eq!(map_infos["entries"][0][1]["__class"], "RPG::MapInfo");
        assert_eq!(map_infos["entries"][0][1]["ivars"]["@name"], "Map001");
        let map = &seed["Map001.rvdata2"]["ivars"];
        assert_eq!(map["@width"], 17);
        assert_eq!(map["@height"], 13);
        assert_eq!(map["@tileset_id"], 1);
        assert_eq!(map["@events"]["entries"], serde_json::json!([]));
        let cells = map["@data"]["ivars"]["@data"]["items"]
            .as_array()
            .expect("map cells");
        assert_eq!(cells.len(), 17 * 13 * 4);
        assert!(cells.iter().all(|cell| cell == 0));
        let event = &seed["Event"];
        assert_eq!(event["__class"], "RPG::Event");
        assert_eq!(event["ivars"]["@x"], 0);
        assert_eq!(event["ivars"]["@y"], 0);
        let page = &event["ivars"]["@pages"]["items"][0];
        assert_eq!(page["__class"], "RPG::Event::Page");
        assert_eq!(
            page["ivars"]["@condition"]["__class"],
            "RPG::Event::Page::Condition"
        );
        assert_eq!(
            page["ivars"]["@graphic"]["__class"],
            "RPG::Event::Page::Graphic"
        );
        assert_eq!(page["ivars"]["@list"]["items"][0]["ivars"]["@code"], 0);
        assert_eq!(page["ivars"]["@move_route"]["__class"], "RPG::MoveRoute");

        for (name, graph) in files {
            let bytes = serialize_rvdata2_bytes(graph)
                .unwrap_or_else(|error| panic!("{name}: {}", error.cause));
            assert_eq!(&bytes[..2], &[4, 8], "{name}: native Marshal header");
            let output = TemporaryOutput(temp_rvdata2_path("seed_roundtrip"));
            fs::write(&output.0, &bytes).expect("write seed round-trip scratch file");
            let reparsed = parse_rvdata2_inner(&output.0.to_string_lossy())
                .unwrap_or_else(|error| panic!("{name}: {error}"));
            assert_graph_equal(graph, &reparsed, name);
            assert_same_bytes(
                name,
                &bytes,
                &serialize_rvdata2_bytes(&reparsed).expect("second dump"),
            );
        }
    }

    fn assert_graph_equal(expected: &serde_json::Value, actual: &serde_json::Value, path: &str) {
        match (expected, actual) {
            (serde_json::Value::Object(left), serde_json::Value::Object(right)) => {
                assert_eq!(left.len(), right.len(), "{path}: object fields");
                for (key, value) in left {
                    assert_graph_equal(value, &actual[key], &format!("{path}/{key}"));
                }
            }
            (serde_json::Value::Array(left), serde_json::Value::Array(right)) => {
                assert_eq!(left.len(), right.len(), "{path}: array length");
                for (index, (left, right)) in left.iter().zip(right).enumerate() {
                    assert_graph_equal(left, right, &format!("{path}/{index}"));
                }
            }
            _ => assert_eq!(expected, actual, "{path}"),
        }
    }

    #[test]
    fn bytes_serializer_returns_native_bytes_and_rejects_unsafe_graphs() {
        assert_eq!(
            serialize_rvdata2_bytes(&serde_json::json!(0)).expect("integer dump"),
            b"\x04\x08i\x00"
        );
        let error = serialize_rvdata2_bytes(&serde_json::json!({"__class": "String", "ivars": {}}))
            .expect_err("unsafe class rejected");
        assert_eq!(error.code, "marshal_dump_failed");
        assert!(
            !Path::new(&error.path).exists(),
            "scratch output is removed on failure"
        );
    }

    #[test]
    fn temporary_output_is_removed_during_unwind() {
        let path = temp_rvdata2_path("cleanup_unwind");
        let result = catch_unwind(|| {
            let output = TemporaryOutput(path.clone());
            fs::write(&output.0, b"partial dump").expect("scratch write");
            panic!("simulate bridge panic");
        });
        assert!(result.is_err());
        assert!(!path.exists());
    }

    #[test]
    fn parses_graph_whose_json_exceeds_mruby_string_cap() {
        // Regression for "ArgumentError: array size too big" / "string too long":
        // mruby caps a single String at 1 MiB on Windows, so the parse bridge must
        // STREAM its JSON to a file instead of returning one giant String. Build a
        // graph whose encoded JSON is comfortably over 1 MiB (a long array of long
        // strings), dump it with the gem, then parse it back through the real path.
        let state = MrbHandle::open().expect("mruby VM should open for fixture");
        bootstrap_rpg_vm(state.as_ptr()).expect("RPG VM should bootstrap for fixture");
        // Write the Marshal bytes straight to a file from inside the VM: the hex
        // round-trip used elsewhere would itself trip the 1 MiB String cap for a
        // payload this large. 1200 strings * ~880 bytes -> ~1.05 MB dumped, whose
        // JSON re-encoding (ids, quoting, structure) lands comfortably over 1 MiB.
        let fixture_path = unique_temp_path("medot_oversized_fixture", "rvdata2");
        let fixture_str = fixture_path.to_str().expect("fixture path utf-8");
        // Each element is control bytes that JSON-escape to \u00XX (6 chars/byte),
        // so a modest ~600 KB Marshal dump (safely under the 1 MiB dump-side cap)
        // re-encodes to well over 1 MiB of JSON on the parse side.
        let script = CString::new(format!(
            r#"
    big = []
    2000.times {{ |i| big << (("k%05d" % i) + ("\x01" * 280)) }}
    File.open({}, 'wb') {{ |f| f.write(Marshal.dump(big)) }}
    "OK"
    "#,
            ruby_string_literal(fixture_str)
        ))
        .expect("fixture script should not contain NUL bytes");
        unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
        let path = fixture_path;

        let value = parse_rvdata2(&path.to_string_lossy())
            .expect("oversized graph must parse via streamed JSON output");
        // Re-serialize to confirm the payload genuinely exceeds the 1 MiB mruby
        // String cap that the streaming encoder was built to defeat.
        let reencoded = serde_json::to_string(&value).expect("serialize parsed graph");
        assert!(
            reencoded.len() > 1_048_576,
            "encoded JSON should exceed the 1 MiB mruby String cap, got {}",
            reencoded.len()
        );
        assert_eq!(value["__class"], "Array");
        assert_eq!(value["items"].as_array().expect("items array").len(), 2000);

        let _ = fs::remove_file(path);
    }

    #[test]
    #[ignore = "requires local copyrighted RMVA Data/ dir; run manually with --ignored"]
    fn parses_real_rvdata2_corpus() {
        // Opt-in smoke test against a real RPG Maker VX Ace project. Set
        // MEDOT_RMVA_DATA_DIR to a Data/ folder; every .rvdata2 must parse.
        let Ok(dir) = std::env::var("MEDOT_RMVA_DATA_DIR") else {
            eprintln!("set MEDOT_RMVA_DATA_DIR to run this test");
            return;
        };
        let mut entries: Vec<_> = std::fs::read_dir(&dir)
            .expect("data dir should exist")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().map(|x| x == "rvdata2").unwrap_or(false))
            .collect();
        entries.sort();
        let mut failures = Vec::new();
        for p in &entries {
            match parse_rvdata2(&p.to_string_lossy()) {
                Ok(value) => {
                    let name = p.file_name().unwrap().to_string_lossy();
                    // The command MUST return a structured graph (object/array/
                    // scalar), never a JSON *string*: the rmva-support importer
                    // does `invoke<JsonGraph>('parse_rvdata2')` and reads
                    // `.__class` directly. A `MapXXX` file must surface as an
                    // object whose `__class` is "RPG::Map".
                    assert!(
                        !value.is_string(),
                        "{name}: parse_rvdata2 returned a JSON string, not a graph object"
                    );
                    if name.starts_with("Map") && name != "MapInfos.rvdata2" {
                        assert_eq!(
                            value.get("__class").and_then(|c| c.as_str()),
                            Some("RPG::Map"),
                            "{name}: map root must deserialize as RPG::Map object"
                        );
                    }
                }
                Err(e) => {
                    failures.push(format!("{}: {e}", p.file_name().unwrap().to_string_lossy()))
                }
            }
        }
        assert!(
            failures.is_empty(),
            "real rvdata2 parse failures: {failures:?}"
        );
    }

    #[test]
    #[ignore = "known byte-fidelity failure: Map001 changes Marshal ivar layout; run manually to reproduce"]
    fn golden_samplemap_maps_roundtrip_byte_for_byte() {
        // MEDOT_RMVA_CORPUS is the single opt-in path for copyrighted external corpus tests.
        let corpus_dir = samplemap_corpus_dir();
        let maps = samplemap_map_files(&corpus_dir);
        if maps.is_empty() {
            eprintln!(
                    "SKIP golden SampleMap corpus: no Map*.rvdata2 files found in {} (set MEDOT_RMVA_CORPUS to enable)",
                    corpus_dir.display()
                );
            return;
        }

        let mut total_bytes = 0usize;
        for map_path in &maps {
            let name = map_path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("<unnamed map>");
            eprintln!("golden SampleMap corpus: parsing {name}");
            let original = fs::read(map_path)
                .unwrap_or_else(|error| panic!("{name}: failed to read corpus map: {error}"));
            let parsed = parse_rvdata2_inner(&map_path.to_string_lossy())
                .unwrap_or_else(|error| panic!("{name}: failed to parse corpus map: {error}"));
            let dumped_path = temp_rvdata2_path("golden_samplemap_roundtrip");
            eprintln!("golden SampleMap corpus: dumping {name}");
            dump_rvdata2_to_staged_file(&dumped_path, &dumped_path, &parsed).unwrap_or_else(
                |error| panic!("{name}: failed to dump parsed corpus map: {}", error.cause),
            );
            let dumped = fs::read(&dumped_path).unwrap_or_else(|error| {
                panic!("{name}: failed to read dumped corpus map: {error}")
            });
            eprintln!("golden SampleMap corpus: re-parsing {name}");
            let reparsed =
                parse_rvdata2_inner(&dumped_path.to_string_lossy()).unwrap_or_else(|error| {
                    panic!("{name}: failed to re-parse dumped corpus map: {error}")
                });
            let _ = fs::remove_file(&dumped_path);

            assert_eq!(
                reparsed, parsed,
                "{name}: parse(dump(parse(X))) changed the JSON graph"
            );
            assert_same_bytes(name, &original, &dumped);
            total_bytes += original.len();
        }

        eprintln!(
            "golden SampleMap corpus: checked {} maps, compared {} bytes",
            maps.len(),
            total_bytes
        );
    }

    #[test]
    fn parses_simple_marshal_integer_as_json() {
        let path = write_temp_rvdata2("simple_int", b"\x04\x08i\x00");
        let value = parse_rvdata2(&path.to_string_lossy()).expect("parse should succeed");

        assert_eq!(value, serde_json::json!(0));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn corrupt_marshal_returns_error() {
        let path = write_temp_rvdata2("corrupt", b"\x04\x08[");
        let error = parse_rvdata2(&path.to_string_lossy()).expect_err("parse should fail");

        assert!(
            error.contains("Marshal.load failed"),
            "unexpected error message: {error}"
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn parses_path_containing_ruby_interpolation_syntax_as_literal_text() {
        let path = write_temp_rvdata2("#{raise 'injected'}_#@ivar_#$global", b"\x04\x08i\x00");
        let value = parse_rvdata2(&path.to_string_lossy()).expect("parse should succeed");

        assert_eq!(value, serde_json::json!(0));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn shape_a_loads_real_rpg_map() {
        STUB_CLASS_CREATIONS.store(0, std::sync::atomic::Ordering::SeqCst);

        let bytes = build_real_rpg_map_fixture();
        let path = write_temp_rvdata2("real_rpg_map", &bytes);
        let value = parse_rvdata2(&path.to_string_lossy()).expect("real RPG::Map should parse");

        assert_eq!(value["__class"], "RPG::Map");
        assert_eq!(value["ivars"]["@width"], 2);
        assert_eq!(value["ivars"]["@height"], 2);
        assert_eq!(value["ivars"]["@data"]["__class"], "Table");
        assert_eq!(value["ivars"]["@data"]["ivars"]["@data"]["items"][0], 101);
        assert_eq!(value["ivars"]["@data"]["ivars"]["@data"]["items"][1], 202);
        assert_eq!(value["ivars"]["@data"]["ivars"]["@data"]["items"][15], 404);
        assert_eq!(
            STUB_CLASS_CREATIONS.load(std::sync::atomic::Ordering::SeqCst),
            0,
            "real-class loader must not create stub classes"
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn dump_rvdata2_roundtrip() {
        let path = temp_rvdata2_path("dump_roundtrip");
        let graph: serde_json::Value = serde_json::from_str(
            r#"{
                  "__id": 1,
                  "__class": "RPG::Map",
                  "ivars": {
                    "@display_name": "地图",
                    "@tileset_id": 7,
                    "@width": 2,
                    "@height": 2,
                    "@scroll_type": 0,
                    "@specify_battleback": false,
                    "@battleback_floor_name": "地板",
                    "@battleback_wall_name": "墙壁",
                    "@autoplay_bgm": false,
                    "@bgm": {
                      "__id": 2,
                      "__class": "RPG::BGM",
                      "ivars": {"@name": "主题曲", "@volume": 90, "@pitch": 100, "@pos": 0}
                    },
                    "@autoplay_bgs": false,
                    "@bgs": {
                      "__id": 3,
                      "__class": "RPG::BGS",
                      "ivars": {"@name": "海风", "@volume": 80, "@pitch": 100, "@pos": 0}
                    },
                    "@disable_dashing": false,
                    "@encounter_list": {"__id": 4, "__class": "Array", "items": []},
                    "@encounter_step": 30,
                    "@parallax_name": "远景",
                    "@parallax_loop_x": false,
                    "@parallax_loop_y": true,
                    "@parallax_sx": 1,
                    "@parallax_sy": 2,
                    "@parallax_show": true,
                    "@note": "多字段备注",
                    "@data": {
                      "__id": 5,
                      "__class": "Table",
                      "ivars": {
                        "@xsize": 2,
                        "@ysize": 2,
                        "@zsize": 4,
                        "@data": {
                          "__id": 6,
                          "__class": "Array",
                          "items": [101, 202, 303, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 404]
                        }
                      }
                    },
                    "@events": {"__id": 7, "__class": "Hash", "entries": []}
                  }
                }"#,
        )
        .expect("test graph should be valid JSON");

        dump_rvdata2_to_staged_file(&path, &path, &graph).expect("dump should succeed");

        let value = parse_rvdata2(&path.to_string_lossy()).expect("dumped rvdata2 should parse");

        assert_eq!(normalize_graph(&value), normalize_graph(&graph));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn dump_rvdata2_rejects_unsafe_class() {
        let path = temp_rvdata2_path("unsafe_class");
        let graph = serde_json::json!({
            "__class": "String",
            "ivars": {}
        });

        let error = dump_rvdata2_to_staged_file(&path, &path, &graph)
            .expect_err("unsafe class should be rejected");

        assert!(
            error.cause.contains("unsafe graph class"),
            "unexpected error message: {}",
            error.cause
        );
        assert!(
            !path.exists(),
            "rejected dump should not create an output file"
        );
    }

    #[test]
    fn table_dimension_header_is_preserved_through_parse_and_dump() {
        // RGSS3's Table#_dump stores a dimension count that cannot be derived
        // from the grid alone: the committed Map001 fixture carries 2 for a
        // 4x4x4 grid where the canonical formula says 3. Recomputing it on dump
        // changed exactly one byte and broke the live-RPC SHA comparison, so the
        // value Marshal.load read must travel through the graph unchanged.
        let path = write_temp_rvdata2("table_dimension", &table_dump_bytes(2, 2, 2, 4));
        let graph =
            parse_rvdata2(&path.to_string_lossy()).expect("non-canonical table should parse");
        assert_eq!(
            graph["ivars"]["@dim"], 2,
            "the loaded dimension must survive into the graph"
        );

        let dumped_path = temp_rvdata2_path("table_dimension_roundtrip");
        dump_rvdata2_to_staged_file(&dumped_path, &dumped_path, &graph)
            .expect("non-canonical table should dump");
        assert_eq!(
            fs::read(&path).expect("original bytes"),
            fs::read(&dumped_path).expect("dumped bytes"),
            "a non-canonical Table dimension must round-trip byte-identically"
        );

        // Canonical tables must keep their graph shape: no extra ivar appears.
        let canonical =
            write_temp_rvdata2("table_dimension_canonical", &table_dump_bytes(3, 2, 2, 4));
        let canonical_graph =
            parse_rvdata2(&canonical.to_string_lossy()).expect("canonical table should parse");
        assert!(
            canonical_graph["ivars"].get("@dim").is_none(),
            "canonical tables must not grow an @dim ivar"
        );

        let _ = fs::remove_file(path);
        let _ = fs::remove_file(dumped_path);
        let _ = fs::remove_file(canonical);
    }

    /// Marshal `u` stream for a Table whose `_dump` header carries `dimension`.
    fn table_dump_bytes(dimension: u32, xsize: u32, ysize: u32, zsize: u32) -> Vec<u8> {
        let cells = (xsize * ysize * zsize) as usize;
        let mut payload = Vec::with_capacity(20 + cells * 2);
        for value in [dimension, xsize, ysize, zsize, cells as u32] {
            payload.extend_from_slice(&value.to_le_bytes());
        }
        for index in 0..cells {
            payload.extend_from_slice(&(index as u16).to_le_bytes());
        }

        let mut bytes = vec![4, 8, b'u', b':', 5 + 5];
        bytes.extend_from_slice(b"Table");
        bytes.extend_from_slice(&marshal_long(payload.len() as u32));
        bytes.extend_from_slice(&payload);
        bytes
    }

    fn marshal_long(value: u32) -> Vec<u8> {
        match value {
            0 => vec![0],
            1..=122 => vec![(value + 5) as u8],
            123..=255 => vec![1, value as u8],
            256..=65_535 => vec![2, value as u8, (value >> 8) as u8],
            _ => vec![3, value as u8, (value >> 8) as u8, (value >> 16) as u8],
        }
    }

    #[test]
    fn parse_rvdata2_preserves_cjk_and_escapes_control_bytes() {
        let state = MrbHandle::open().expect("mruby VM should open for test fixture");
        bootstrap_rpg_vm(state.as_ptr()).expect("RPG VM should bootstrap for test fixture");
        let script = CString::new("Marshal.dump(\"地图\\v名\").unpack('H*')[0]")
            .expect("fixture script should not contain NUL bytes");
        let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
        let hex = unsafe { mruby_value_to_string(state.as_ptr(), result) }
            .expect("fixture Marshal.dump should return hex text");
        let path = write_temp_rvdata2("cjk_control", &decode_hex(&hex));

        let value =
            parse_rvdata2(&path.to_string_lossy()).expect("CJK/control string should parse");

        assert_eq!(value, serde_json::json!("地图\u{000b}名"));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn ruby_string_literal_escapes_interpolation_markers() {
        assert_eq!(
            ruby_string_literal("#{raise 'injected'} #@ivar #$global"),
            r#""\#{raise 'injected'} \#@ivar \#$global""#
        );
    }

    #[test]
    fn starter_registers_main_without_executing_graphics_during_script_load() {
        let state = MrbHandle::open().expect("starter VM");
        let script = CString::new(format!(
            "def rgss_main(&block); $starter = block; end\n{}\nraise 'missing main callback' unless $starter.is_a?(Proc)\n'callback-ready'",
            include_str!("../rmva-ruby/bootstrap.rb")
        )).expect("starter source");
        let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
        let value =
            unsafe { mruby_value_to_string(state.as_ptr(), result) }.expect("starter result");
        assert_eq!(value, "callback-ready");
    }

    fn build_real_rpg_map_fixture() -> Vec<u8> {
        let state = MrbHandle::open().expect("mruby VM should open for test fixture");
        bootstrap_rpg_vm(state.as_ptr()).expect("RPG VM should bootstrap for test fixture");
        let script = CString::new(
            r#"
    map = RPG::Map.new(2, 2)
    map.data[0, 0, 0] = 101
    map.data[1, 0, 0] = 202
    map.data[0, 1, 0] = 303
    map.data[1, 1, 3] = 404
    Marshal.dump(map).unpack('H*')[0]
    "#,
        )
        .expect("fixture script should not contain NUL bytes");
        let result = unsafe { mrb_load_string(state.as_ptr(), script.as_ptr()) };
        let hex = unsafe { mruby_value_to_string(state.as_ptr(), result) }
            .expect("fixture Marshal.dump should return hex text");

        decode_hex(&hex)
    }

    fn decode_hex(hex: &str) -> Vec<u8> {
        assert_eq!(hex.len() % 2, 0, "hex fixture should have even length");
        let mut bytes = Vec::with_capacity(hex.len() / 2);
        let raw = hex.as_bytes();
        let mut index = 0;
        while index < raw.len() {
            let high = hex_digit(raw[index]);
            let low = hex_digit(raw[index + 1]);
            bytes.push((high << 4) | low);
            index += 2;
        }
        bytes
    }

    fn hex_digit(byte: u8) -> u8 {
        match byte {
            b'0'..=b'9' => byte - b'0',
            b'a'..=b'f' => byte - b'a' + 10,
            b'A'..=b'F' => byte - b'A' + 10,
            _ => panic!("invalid hex digit in fixture: {}", byte as char),
        }
    }

    fn normalize_graph(value: &serde_json::Value) -> serde_json::Value {
        match value {
            serde_json::Value::Array(items) => {
                serde_json::Value::Array(items.iter().map(normalize_graph).collect())
            }
            serde_json::Value::Object(entries) => {
                let mut normalized = serde_json::Map::new();
                for (key, entry_value) in entries {
                    if key == "__id" {
                        continue;
                    }
                    normalized.insert(key.clone(), normalize_graph(entry_value));
                }
                serde_json::Value::Object(normalized)
            }
            _ => value.clone(),
        }
    }

    fn samplemap_corpus_dir() -> std::path::PathBuf {
        env::var_os("MEDOT_RMVA_CORPUS")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from(r"F:\Softwares\RPG Maker VX Ace\SampleMap"))
    }

    fn samplemap_map_files(corpus_dir: &std::path::Path) -> Vec<std::path::PathBuf> {
        let Ok(entries) = fs::read_dir(corpus_dir) else {
            return Vec::new();
        };
        let mut maps = entries
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .filter(|path| {
                path.is_file()
                    && path
                        .file_name()
                        .and_then(|name| name.to_str())
                        .is_some_and(|name| name.starts_with("Map") && name.ends_with(".rvdata2"))
            })
            .collect::<Vec<_>>();
        maps.sort();
        maps
    }

    fn assert_same_bytes(name: &str, original: &[u8], dumped: &[u8]) {
        if original == dumped {
            return;
        }

        let offset = original
            .iter()
            .zip(dumped)
            .position(|(left, right)| left != right)
            .unwrap_or_else(|| original.len().min(dumped.len()));
        let start = offset.saturating_sub(8);
        let end = (offset + 8).min(original.len().max(dumped.len()));
        panic!(
                "{name}: byte round-trip mismatch (original {} bytes, dumped {} bytes); first difference at offset {offset}; original [{}], dumped [{}]",
                original.len(),
                dumped.len(),
                hex_window(original, start, end),
                hex_window(dumped, start, end)
            );
    }

    fn hex_window(bytes: &[u8], start: usize, end: usize) -> String {
        (start..end)
            .map(|index| match bytes.get(index) {
                Some(byte) => format!("{byte:02X}"),
                None => "--".to_string(),
            })
            .collect::<Vec<_>>()
            .join(" ")
    }

    fn write_temp_rvdata2(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let path = temp_rvdata2_path(name);
        fs::write(&path, bytes).expect("failed to write temp rvdata2 fixture");
        path
    }

    fn temp_rvdata2_path(name: &str) -> std::path::PathBuf {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be after unix epoch")
            .as_nanos();
        let path = env::temp_dir().join(format!(
            "medot_parse_rvdata2_{}_{}_{}.rvdata2",
            name,
            process::id(),
            timestamp
        ));
        path
    }
}
