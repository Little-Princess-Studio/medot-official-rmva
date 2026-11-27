use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use medot_template_rmva::{export_scripts, pack_script_bytes, parse_rvdata2, ScriptSection};
use serde_json::json;

struct Scratch(PathBuf);

impl Scratch {
    fn new(bytes: &[u8]) -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "medot-script-{}-{nonce}.rvdata2",
            std::process::id()
        ));
        fs::write(&path, bytes).expect("write archive fixture");
        Self(path)
    }

    fn path(&self) -> &str {
        self.0.to_str().expect("UTF-8 scratch path")
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        if let Err(error) = fs::remove_file(&self.0) {
            eprintln!("Could not remove archive fixture: {error}");
        }
    }
}

fn section(id: i64, name: &str, source: &str) -> ScriptSection {
    ScriptSection {
        id,
        name: name.into(),
        file: String::new(),
        source: source.into(),
    }
}

// Real Marshal stream: Alpha uses an explicit US-ASCII marker (:E => false),
// owns an opaque Hash, and the separator references both by object slot.
const HEADER: &[u8] = b"\x04\x08[\x07";
const ALPHA: &[u8] = b"[\x09i\x16I\"\x0aAlpha\x06:\x06EF\"\x00{\x06:\x0bopaque[\x06i\x2f";
const SEPARATOR: &[u8] = b"[\x0ai\xd1I\"\x0eSeparator\x06;\x00T\"\x00@\x09@\x07";

#[test]
fn unchanged_archive_is_byte_identical_and_exports_editable_fields() {
    let input = [HEADER, ALPHA, SEPARATOR].concat();
    let file = Scratch::new(&input);
    let sections = export_scripts(file.path()).expect("export native rows with trailing fields");
    assert_eq!(
        sections
            .iter()
            .map(|row| (row.id, row.name.as_str(), row.source.as_str()))
            .collect::<Vec<_>>(),
        [(17, "Alpha", ""), (-42, "Separator", "")]
    );
    assert_eq!(
        pack_script_bytes(&input, &sections).expect("pack unchanged"),
        input
    );
    parse_rvdata2(file.path()).expect("native Marshal loader accepts fixture");
}

#[test]
fn reorder_remaps_links_and_keeps_opaque_objects_and_string_wire_metadata() {
    let input = [HEADER, ALPHA, SEPARATOR].concat();
    let sections = [
        section(-42, "Separator", ""),
        section(91, "New", "puts :new\n"),
        section(17, "Renamed", "puts :changed\n"),
    ];
    let bytes = pack_script_bytes(&input, &sections).expect("pack edited archive");
    let file = Scratch::new(&bytes);
    let graph = parse_rvdata2(file.path()).expect("real Marshal loader accepts relocated archive");
    let rows = graph["items"].as_array().expect("native rows");
    assert_eq!(
        rows.iter()
            .map(|row| row["items"][0].as_i64().expect("ID"))
            .collect::<Vec<_>>(),
        [-42, 91, 17]
    );
    let opaque = &rows[0]["items"][3];
    assert_eq!(opaque["entries"][0][0], json!({"__symbol":"opaque"}));
    assert_eq!(opaque["entries"][0][1]["items"], json!([42]));
    assert_eq!(rows[2]["items"][3]["__ref"], opaque["__id"]);
    assert_eq!(rows[0]["items"][4], "Alpha");
    assert!(bytes
        .windows(b"I\"\x0aAlpha\x06;\x00F".len())
        .any(|part| part == b"I\"\x0aAlpha\x06;\x00F"));
    assert!(bytes
        .windows(b"I\"\x0cRenamed\x06;\x00F".len())
        .any(|part| part == b"I\"\x0cRenamed\x06;\x00F"));
    let exported = export_scripts(file.path()).expect("export packed archive");
    assert_eq!(
        exported
            .iter()
            .map(|section| section.source.as_str())
            .collect::<Vec<_>>(),
        ["", "puts :new\n", "puts :changed\n"]
    );
}

#[test]
fn independent_binary_rows_keep_all_their_bytes_when_moved() {
    let first: &[u8] = b"[\x09i\x06\"\x06A\"\x00\"\x07\xff\0";
    let second: &[u8] = b"[\x08i\x07\"\x06B\"\x00";
    let input = [HEADER, first, second].concat();
    let bytes = pack_script_bytes(&input, &[section(2, "B", ""), section(1, "A", "")])
        .expect("reorder standalone rows");
    assert_eq!(bytes, [HEADER, second, first].concat());
    let file = Scratch::new(&bytes);
    let graph = parse_rvdata2(file.path()).expect("native Marshal decodes binary extra field");
    assert_eq!(graph["items"][1]["items"][3]["__bytes"], "ff00");
}
