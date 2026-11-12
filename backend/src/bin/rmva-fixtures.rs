use std::{env, path::PathBuf, process::ExitCode};

fn main() -> ExitCode {
    match run() {
        Ok(output) => {
            if let Some(output) = output {
                println!("{output}");
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<Option<String>, String> {
    let mut args = env::args_os().skip(1);
    let command = args
        .next()
        .and_then(|value| value.into_string().ok())
        .ok_or_else(usage)?;
    if command == "seed-json" {
        if args.next().is_some() {
            return Err(usage());
        }
        return medot_template_rmva::create_rmva_seed()
            .and_then(|value| serde_json::to_string(&value).map_err(|error| error.to_string()))
            .map(Some);
    }
    if command == "default-project-json" {
        let installation = match args.next() {
            Some(value) => Some(
                value
                    .into_string()
                    .map_err(|_| "installation path is not valid UTF-8".to_string())?,
            ),
            None => None,
        };
        if args.next().is_some() {
            return Err(usage());
        }
        return medot_template_rmva::read_default_project(installation.as_deref())
            .map_err(|error| error.to_string())
            .and_then(|project| {
                serde_json::to_string(&serde_json::json!({
                    "installationPath": project.installation_path,
                    "files": project.files,
                }))
                .map_err(|error| error.to_string())
            })
            .map(Some);
    }
    if command == "native-runtime-json" {
        let installation = match args.next() {
            Some(value) => Some(
                value
                    .into_string()
                    .map_err(|_| "installation path is not valid UTF-8".to_string())?,
            ),
            None => None,
        };
        let executable = match args.next() {
            Some(value) => Some(
                value
                    .into_string()
                    .map_err(|_| "executable path is not valid UTF-8".to_string())?,
            ),
            None => None,
        };
        if args.next().is_some() {
            return Err(usage());
        }
        return medot_template_rmva::read_native_runtime(
            installation.as_deref(),
            executable.as_deref(),
        )
        .map_err(|error| error.to_string())
        .and_then(|runtime| {
            let sizes: std::collections::BTreeMap<&str, usize> = runtime
                .files
                .iter()
                .map(|(name, bytes)| (name.as_str(), bytes.len()))
                .collect();
            serde_json::to_string(&serde_json::json!({
                "executableSource": runtime.executable_source,
                "sizes": sizes,
            }))
            .map_err(|error| error.to_string())
        })
        .map(Some);
    }
    let fixture_dir = args.next().map(PathBuf::from).ok_or_else(usage)?;
    if args.next().is_some() {
        return Err(usage());
    }

    match command.as_str() {
        "serialize-json" => {
            let graph = std::fs::read(&fixture_dir)
                .map_err(|error| error.to_string())
                .and_then(|bytes| {
                    serde_json::from_slice(&bytes).map_err(|error| error.to_string())
                })?;
            let bytes = medot_template_rmva::serialize_rvdata2_bytes(&graph)
                .map_err(|error| error.cause)?;
            serde_json::to_string(&bytes)
                .map(Some)
                .map_err(|error| error.to_string())
        }
        "parse-json" => medot_template_rmva::parse_rvdata2(&fixture_dir.to_string_lossy())
            .and_then(|value| serde_json::to_string(&value).map_err(|error| error.to_string()))
            .map(Some),
        "generate" => {
            medot_template_rmva::generate_rmva_fixtures(&fixture_dir)?;
            Ok(None)
        }
        "inspect" => medot_template_rmva::inspect_rmva_fixtures(&fixture_dir)
            .and_then(|value| serde_json::to_string(&value).map_err(|error| error.to_string()))
            .map(Some),
        "inspect-maps" => medot_template_rmva::inspect_rmva_maps(&fixture_dir)
            .and_then(|value| serde_json::to_string(&value).map_err(|error| error.to_string()))
            .map(Some),
        _ => Err(usage()),
    }
}

fn usage() -> String {
    "usage: rmva-fixtures <generate|inspect|inspect-maps> <directory> | seed-json | default-project-json [installation-directory] | native-runtime-json [installation-directory] [executable] | <serialize-json|parse-json> <file>"
        .to_string()
}
