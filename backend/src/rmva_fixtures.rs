use serde_json::{json, Value};
use std::{fs, path::Path};

use crate::mruby::{dump_rvdata2_to_staged_file, parse_rvdata2_inner};

const FIXTURE_NAMES: [&str; 3] = ["Actors.rvdata2", "Map001.rvdata2", "System.rvdata2"];

pub fn generate_rmva_fixtures(fixture_dir: &Path) -> Result<(), String> {
    fs::create_dir_all(fixture_dir).map_err(|error| {
        format!(
            "failed to create fixture directory '{}': {error}",
            fixture_dir.display()
        )
    })?;
    for (name, graph) in fixture_graphs() {
        let path = fixture_dir.join(name);
        if path.exists() {
            fs::remove_file(&path).map_err(|error| format!("failed to replace {name}: {error}"))?;
        }
        dump_rvdata2_to_staged_file(&path, &path, &graph)
            .map_err(|error| format!("failed to generate {name}: {}", error.cause))?;
    }
    Ok(())
}

pub fn inspect_rmva_fixtures(fixture_dir: &Path) -> Result<Value, String> {
    let roundtrip_dir = std::env::temp_dir().join(format!(
        "medot-rmva-fixture-inspection-{}",
        std::process::id()
    ));
    if roundtrip_dir.exists() {
        fs::remove_dir_all(&roundtrip_dir).map_err(|error| {
            format!(
                "failed to reset fixture inspection directory '{}': {error}",
                roundtrip_dir.display()
            )
        })?;
    }
    fs::create_dir_all(&roundtrip_dir).map_err(|error| {
        format!(
            "failed to create fixture inspection directory '{}': {error}",
            roundtrip_dir.display()
        )
    })?;

    let inspection = inspect_fixture_graphs(fixture_dir, &roundtrip_dir);
    let cleanup = fs::remove_dir_all(&roundtrip_dir).map_err(|error| {
        format!(
            "failed to remove fixture inspection directory '{}': {error}",
            roundtrip_dir.display()
        )
    });
    match (inspection, cleanup) {
        (Ok(value), Ok(())) => Ok(value),
        (Err(error), _) => Err(error),
        (Ok(_), Err(error)) => Err(error),
    }
}

pub fn inspect_rmva_maps(map_dir: &Path) -> Result<Value, String> {
    let entries = fs::read_dir(map_dir).map_err(|error| {
        format!(
            "failed to read RMVA map directory '{}': {error}",
            map_dir.display()
        )
    })?;
    let mut map_paths = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(is_map_file_name)
        })
        .collect::<Vec<_>>();
    map_paths.sort();

    let mut graphs = serde_json::Map::new();
    for path in map_paths {
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| format!("RMVA map path has no UTF-8 file name: '{}'", path.display()))?;
        graphs.insert(
            name.to_string(),
            parse_rvdata2_inner(&path.to_string_lossy())?,
        );
    }
    Ok(Value::Object(graphs))
}

fn is_map_file_name(name: &str) -> bool {
    name.strip_prefix("Map")
        .and_then(|rest| rest.strip_suffix(".rvdata2"))
        .is_some_and(|digits| {
            !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit())
        })
}

fn inspect_fixture_graphs(fixture_dir: &Path, roundtrip_dir: &Path) -> Result<Value, String> {
    let mut graphs = serde_json::Map::new();
    let mut round_trip_graphs = serde_json::Map::new();
    let mut round_trip_stable = serde_json::Map::new();
    for name in FIXTURE_NAMES {
        let source_path = fixture_dir.join(name);
        let graph = parse_rvdata2_inner(&source_path.to_string_lossy())?;
        let roundtrip_path = roundtrip_dir.join(name);
        dump_rvdata2_to_staged_file(&roundtrip_path, &roundtrip_path, &graph)
            .map_err(|error| format!("failed to round-trip {name}: {}", error.cause))?;
        let reparsed = parse_rvdata2_inner(&roundtrip_path.to_string_lossy())?;
        round_trip_stable.insert(name.to_string(), Value::Bool(graph == reparsed));
        graphs.insert(name.to_string(), graph);
        round_trip_graphs.insert(name.to_string(), reparsed);
    }
    Ok(json!({
        "graphs": graphs,
        "roundTripGraphs": round_trip_graphs,
        "roundTripStable": round_trip_stable
    }))
}

fn fixture_graphs() -> [(&'static str, Value); 3] {
    [
        ("Actors.rvdata2", actors_graph()),
        ("Map001.rvdata2", map_graph()),
        ("System.rvdata2", system_graph()),
    ]
}

fn actors_graph() -> Value {
    json!({
        "__id": 1,
        "__class": "Array",
        "items": [
            null,
            {
                "__id": 2,
                "__class": "RPG::Actor",
                "ivars": {
                    "@id": 1,
                    "@name": "星舟守望者",
                    "@nickname": "合成旅人",
                    "@note": "Invented fixture row",
                    "@medot_unknown": "opaque-invented-value"
                }
            }
        ]
    })
}

fn map_graph() -> Value {
    json!({
        "__id": 1,
        "__class": "RPG::Map",
        "ivars": {
            "@display_name": "星舟试验场",
            "@tileset_id": 1,
            "@width": 4,
            "@height": 4,
            "@scroll_type": 0,
            "@data": {
                "__id": 2,
                "__class": "Table",
                "ivars": {
                    "@xsize": 4,
                    "@ysize": 4,
                    "@zsize": 4,
                    "@data": {
                        "__id": 3,
                        "__class": "Array",
                        "items": [100, 0, 0, 0, 0, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                                  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                                  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                                  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]
                    }
                }
            },
            "@events": {
                "__id": 4,
                "__class": "Hash",
                "entries": [[1, {
                    "__id": 5,
                    "__class": "RPG::Event",
                    "ivars": {
                        "@id": 1,
                        "@name": "Invented Edge Event",
                        "@x": 2,
                        "@y": 1,
                        "@pages": {
                            "__id": 6,
                            "__class": "Array",
                            "items": [{
                                "__id": 7,
                                "__class": "RPG::Event::Page",
                                "ivars": {
                                    "@trigger": 0,
                                    "@list": {
                                        "__id": 8,
                                        "__class": "Array",
                                        "items": [
                                            event_command(9, 355, json!(["puts '星舟脚本'"])),
                                            event_command(11, 655, json!(["puts '续行脚本'"])),
                                            event_command(13, 987, json!(["invented passthrough payload", 42])),
                                            event_command(15, 0, json!([]))
                                        ]
                                    }
                                }
                            }]
                        }
                    }
                }]]
            }
        }
    })
}

fn event_command(id: u64, code: u64, parameters: Value) -> Value {
    json!({
        "__id": id,
        "__class": "RPG::EventCommand",
        "ivars": {
            "@code": code,
            "@indent": 0,
            "@parameters": {
                "__id": id + 1,
                "__class": "Array",
                "items": parameters
            }
        }
    })
}

fn system_graph() -> Value {
    json!({
        "__id": 1,
        "__class": "RPG::System",
        "ivars": {
            "@game_title": "Starwake Synthetic Lab",
            "@currency_unit": "SP"
        }
    })
}

#[cfg(test)]
mod tests {
    use super::is_map_file_name;

    #[test]
    fn recognizes_numbered_rmva_map_files() {
        assert!(is_map_file_name("Map001.rvdata2"));
        assert!(is_map_file_name("Map42.rvdata2"));
        assert!(!is_map_file_name("MapInfos.rvdata2"));
        assert!(!is_map_file_name("Map.rvdata2"));
        assert!(!is_map_file_name("Actors.rvdata2"));
    }
}
