//! RMVA template process.
//!
//! Runs the mruby/rvdata2 bridge OUT OF PROCESS so the editor never links
//! mruby. Protocol and rationale: `docs/plans/template-process-rpc.md`.
//!
//! The wire types are re-declared here instead of shared with the editor crate
//! on purpose: the contract is the JSON shape (a third-party template may be
//! written in any language), and depending on the editor crate would drag
//! Tauri into this binary.

use std::path::Path;

use futures_util::{SinkExt, StreamExt};
use medot_template_rmva::{
    create_rmva_seed, detect_rtp_path, dump_rvdata2_to_staged_file, parse_rvdata2,
    read_default_project, read_native_runtime, serialize_rvdata2_bytes, source_root,
};
use serde::{Deserialize, Serialize};
use tokio_tungstenite::tungstenite::Message as WsMessage;

const TEMPLATE_ID: &str = "rmva";

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Message {
    #[serde(rename_all = "camelCase")]
    Register {
        template_id: String,
        commands: Vec<String>,
    },
    #[serde(rename_all = "camelCase")]
    Call {
        id: u64,
        method: String,
        params: serde_json::Value,
    },
    #[serde(rename_all = "camelCase")]
    Result(CallResult),
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CallResult {
    id: u64,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    value: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<RpcError>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RpcError {
    code: String,
    cause: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ParseParams {
    path: String,
}

#[derive(Debug, Deserialize)]
struct PackScriptsParams {
    baseline: Vec<u8>,
    sections: Vec<medot_template_rmva::ScriptSection>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DetectRtpParams {
    rtp_name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SerializeBytesParams {
    json_graph: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DefaultProjectParams {
    #[serde(default)]
    installation_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NativeRuntimeParams {
    #[serde(default)]
    installation_path: Option<String>,
    #[serde(default)]
    executable_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SerializeParams {
    /// Staging path chosen by the EDITOR. The template only fills it with
    /// bytes; committing it over the real file stays on the editor side, so the
    /// atomic rollback contract never crosses the process boundary.
    temp_path: String,
    destination: String,
    json_graph: serde_json::Value,
}

fn rpc_error(code: &str, cause: impl Into<String>) -> RpcError {
    RpcError {
        code: code.to_string(),
        cause: cause.into(),
    }
}

fn dispatch(method: &str, params: serde_json::Value) -> Result<serde_json::Value, RpcError> {
    match method {
        "export_scripts" => {
            let params: ParseParams = serde_json::from_value(params)
                .map_err(|e| rpc_error("invalid_params", e.to_string()))?;
            medot_template_rmva::export_scripts(&params.path)
                .map(|sections| serde_json::json!(sections))
                .map_err(|e| rpc_error("script_export_failed", e))
        }
        "pack_scripts" => {
            let params: PackScriptsParams = serde_json::from_value(params)
                .map_err(|e| rpc_error("invalid_params", e.to_string()))?;
            medot_template_rmva::pack_script_bytes(&params.baseline, &params.sections)
                .map(|bytes| serde_json::json!(bytes))
                .map_err(|e| rpc_error("script_pack_failed", e))
        }
        "parse_rvdata2" => {
            let params: ParseParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            parse_rvdata2(&params.path).map_err(|cause| rpc_error("parse_failed", cause))
        }
        "dump_rvdata2_serialize" => {
            let params: SerializeParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            dump_rvdata2_to_staged_file(
                Path::new(&params.temp_path),
                Path::new(&params.destination),
                &params.json_graph,
            )
            .map(|()| serde_json::Value::Null)
            .map_err(|error| rpc_error(error.code, error.cause))
        }
        "serialize_rvdata2_bytes" => {
            let params: SerializeBytesParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            serialize_rvdata2_bytes(&params.json_graph)
                .map(|bytes| serde_json::json!(bytes))
                .map_err(|error| rpc_error(error.code, error.cause))
        }
        "create_rmva_seed" => create_rmva_seed().map_err(|cause| rpc_error("seed_failed", cause)),
        "read_rmva_default_project" => {
            let params: DefaultProjectParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            read_default_project(params.installation_path.as_deref())
                .map(|project| {
                    serde_json::json!({
                        "installationPath": project.installation_path,
                        "files": project.files,
                    })
                })
                .map_err(|error| rpc_error(error.code, error.cause))
        }
        "read_rmva_native_runtime" => {
            let params: NativeRuntimeParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            read_native_runtime(
                params.installation_path.as_deref(),
                params.executable_path.as_deref(),
            )
            .map(|runtime| {
                serde_json::json!({
                    "executableSource": runtime.executable_source,
                    "files": runtime.files,
                })
            })
            .map_err(|error| rpc_error(error.code, error.cause))
        }
        "detect_rtp_path" => {
            let params: DetectRtpParams = serde_json::from_value(params)
                .map_err(|error| rpc_error("invalid_params", error.to_string()))?;
            detect_rtp_path(&params.rtp_name)
                .map(serde_json::Value::String)
                .map_err(|cause| rpc_error("rtp_not_found", cause))
        }
        // Returns null when unset rather than failing: "not configured" is the
        // default state, and the frontend turns it into an actionable message
        // naming the file to edit.
        "get_source_root" => Ok(source_root().map_or(serde_json::Value::Null, |root| {
            serde_json::Value::String(root)
        })),
        other => Err(rpc_error(
            "unknown_method",
            format!("rmva template does not implement '{other}'"),
        )),
    }
}

/// Methods this template advertises at registration. Kept beside `dispatch`
/// because the editor refuses calls to unadvertised methods: a method
/// implemented but missing here is unreachable, and one listed but not
/// implemented fails only when a user triggers it.
const SUPPORTED_METHODS: [&str; 10] = [
    "export_scripts",
    "pack_scripts",
    "parse_rvdata2",
    "dump_rvdata2_serialize",
    "serialize_rvdata2_bytes",
    "create_rmva_seed",
    "read_rmva_default_project",
    "read_rmva_native_runtime",
    "detect_rtp_path",
    "get_source_root",
];

fn rpc_port_from<I: Iterator<Item = String>>(args: I) -> Option<u16> {
    let mut args = args.skip_while(|arg| arg != "--rpc-port");
    args.next()?;
    args.next()?.parse().ok()
}

#[tokio::main]
async fn main() {
    let Some(port) = rpc_port_from(std::env::args()) else {
        eprintln!("usage: medot-template-rmva --rpc-port <port>");
        std::process::exit(2);
    };

    if let Err(error) = serve(port).await {
        eprintln!("[rmva-template] {error}");
        std::process::exit(1);
    }
}

async fn serve(port: u16) -> Result<(), String> {
    let (mut socket, _) = tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}/"))
        .await
        .map_err(|error| format!("could not reach the editor on port {port}: {error}"))?;

    let register = serde_json::to_string(&Message::Register {
        template_id: TEMPLATE_ID.to_string(),
        commands: SUPPORTED_METHODS.iter().map(|m| m.to_string()).collect(),
    })
    .map_err(|error| error.to_string())?;
    socket
        .send(WsMessage::Text(register.into()))
        .await
        .map_err(|error| format!("register failed: {error}"))?;

    while let Some(frame) = socket.next().await {
        let frame = frame.map_err(|error| format!("connection lost: {error}"))?;
        let text = match frame {
            WsMessage::Text(text) => text,
            WsMessage::Close(_) => break,
            _ => continue,
        };

        let Ok(Message::Call { id, method, params }) = serde_json::from_str::<Message>(&text)
        else {
            continue;
        };

        // A panic in the mruby bridge must not silently drop the connection:
        // report it as an ordinary error result so the editor's caller fails
        // fast and this process stays available for the next call.
        let outcome =
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| dispatch(&method, params)))
                .unwrap_or_else(|_| Err(rpc_error("panic", format!("'{method}' panicked"))));

        let reply = match outcome {
            Ok(value) => CallResult {
                id,
                ok: true,
                value: Some(value),
                error: None,
            },
            Err(error) => CallResult {
                id,
                ok: false,
                value: None,
                error: Some(error),
            },
        };

        let encoded =
            serde_json::to_string(&Message::Result(reply)).map_err(|error| error.to_string())?;
        socket
            .send(WsMessage::Text(encoded.into()))
            .await
            .map_err(|error| format!("reply failed: {error}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> std::vec::IntoIter<String> {
        list.iter()
            .map(|value| value.to_string())
            .collect::<Vec<_>>()
            .into_iter()
    }

    #[test]
    fn unknown_methods_are_rejected() {
        let error = dispatch("nope", serde_json::Value::Null).expect_err("should reject");
        assert_eq!(error.code, "unknown_method");
    }

    #[test]
    fn malformed_params_are_rejected() {
        let error =
            dispatch("parse_rvdata2", serde_json::json!({})).expect_err("missing path should fail");
        assert_eq!(error.code, "invalid_params");
    }

    #[test]
    fn bytes_rpc_accepts_camel_case_graph_and_returns_numbers() {
        let bytes = dispatch(
            "serialize_rvdata2_bytes",
            serde_json::json!({"jsonGraph": 0}),
        )
        .expect("native bytes RPC");
        assert_eq!(bytes, serde_json::json!([4, 8, 105, 0]));
        let error = dispatch("serialize_rvdata2_bytes", serde_json::json!({}))
            .expect_err("missing jsonGraph");
        assert_eq!(error.code, "invalid_params");
    }

    #[test]
    fn seed_rpc_returns_file_graphs_and_an_event_template_directly() {
        let seed = dispatch("create_rmva_seed", serde_json::json!({})).expect("native seed RPC");
        assert_eq!(seed.as_object().expect("direct object").len(), 17);
        assert_eq!(seed["Actors.rvdata2"]["__class"], "Array");
        assert_eq!(seed["System.rvdata2"]["__class"], "RPG::System");
        assert_eq!(
            seed["Map001.rvdata2"]["ivars"]["@events"]["entries"],
            serde_json::json!([])
        );
        assert_eq!(seed["Event"]["__class"], "RPG::Event");
        assert!(SUPPORTED_METHODS.contains(&"create_rmva_seed"));
        assert!(SUPPORTED_METHODS.contains(&"serialize_rvdata2_bytes"));
    }

    #[test]
    fn parsing_a_missing_file_reports_parse_failed() {
        let error = dispatch(
            "parse_rvdata2",
            serde_json::json!({ "path": "/nonexistent/Map001.rvdata2" }),
        )
        .expect_err("missing file should fail");
        assert_eq!(error.code, "parse_failed");
    }

    #[test]
    fn default_project_rpc_reports_a_missing_installation_directory() {
        let missing =
            std::env::temp_dir().join(format!("medot-no-such-vxace-rpc-{}", std::process::id()));
        let error = dispatch(
            "read_rmva_default_project",
            serde_json::json!({ "installationPath": missing.to_string_lossy() }),
        )
        .expect_err("a missing installation should fail");
        assert_eq!(error.code, "default_project_not_found");
        assert!(error.cause.contains("does not exist"), "{}", error.cause);
    }

    #[test]
    fn default_project_rpc_rejects_a_relative_installation_path() {
        let error = dispatch(
            "read_rmva_default_project",
            serde_json::json!({ "installationPath": "VX Ace" }),
        )
        .expect_err("a relative installation should fail");
        assert_eq!(error.code, "default_project_not_found");
        assert!(error.cause.contains("absolute"), "{}", error.cause);
    }

    #[test]
    fn default_project_rpc_accepts_missing_params_for_registry_discovery() {
        // On Windows without an installation this fails cleanly; with one it
        // returns the raw files. Either way it must never be unknown_method or
        // invalid_params, because the frontend omits the params object.
        let outcome = dispatch("read_rmva_default_project", serde_json::json!({}));
        match outcome {
            Ok(value) => {
                assert!(value["installationPath"].is_string());
                assert_eq!(
                    value["files"].as_object().map(serde_json::Map::len),
                    Some(16)
                );
            }
            Err(error) => assert_eq!(error.code, "default_project_not_found"),
        }
    }

    #[test]
    fn detecting_an_uninstalled_rtp_reports_rtp_not_found() {
        let error = dispatch(
            "detect_rtp_path",
            serde_json::json!({ "rtpName": "MedotNoSuchRtp" }),
        )
        .expect_err("an uninstalled RTP should fail");
        assert_eq!(error.code, "rtp_not_found");
    }

    #[test]
    fn detect_rtp_path_rejects_params_without_a_name() {
        let error = dispatch("detect_rtp_path", serde_json::json!({}))
            .expect_err("missing name should fail");
        assert_eq!(error.code, "invalid_params");
    }

    #[test]
    fn the_template_supplies_a_bundled_runtime_without_user_configuration() {
        let value =
            dispatch("get_source_root", serde_json::Value::Null).expect("bundled runtime lookup");
        let path = value.as_str().expect("bundled runtime path");
        assert!(std::path::Path::new(path).join("project.godot").is_file());
    }

    #[test]
    fn the_port_is_read_from_the_argument_list() {
        // The editor binds port 0 and passes whatever the OS gave it, so the
        // template must never assume a fixed port.
        assert_eq!(
            rpc_port_from(args(&["medot-template-rmva", "--rpc-port", "51234"])),
            Some(51234)
        );
        assert_eq!(rpc_port_from(args(&["medot-template-rmva"])), None);
        assert_eq!(
            rpc_port_from(args(&["medot-template-rmva", "--rpc-port"])),
            None
        );
    }

    #[test]
    fn a_register_frame_matches_the_documented_wire_shape() {
        let encoded = serde_json::to_string(&Message::Register {
            template_id: TEMPLATE_ID.to_string(),
            commands: SUPPORTED_METHODS.iter().map(|m| m.to_string()).collect(),
        })
        .expect("register should encode");
        assert!(encoded.contains("\"type\":\"register\""));
        assert!(encoded.contains("\"templateId\":\"rmva\""));
    }

    #[test]
    fn every_advertised_method_is_actually_implemented() {
        // The editor rejects calls to methods a template did not advertise, so
        // a name here that dispatch does not handle would surface as a runtime
        // failure in the user's face rather than a build error.
        for method in SUPPORTED_METHODS {
            let outcome = dispatch(method, serde_json::Value::Null);
            if let Err(error) = outcome {
                assert_ne!(
                    error.code, "unknown_method",
                    "{method} is advertised but dispatch does not implement it"
                );
            }
        }
    }
}
