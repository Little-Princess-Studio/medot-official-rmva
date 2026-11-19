use std::io::{Read, Write};

use flate2::{read::ZlibDecoder, write::ZlibEncoder, Compression};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
pub struct ScriptSection {
    pub id: i64,
    pub name: String,
    pub file: String,
    pub source: String,
}

pub fn export_scripts(path: &str) -> Result<Vec<ScriptSection>, String> {
    let graph = crate::parse_rvdata2(path)?;
    let rows = graph["items"]
        .as_array()
        .ok_or("Scripts must be an Array")?;
    rows.iter()
        .enumerate()
        .map(|(index, row)| {
            let values = row["items"]
                .as_array()
                .ok_or("Script section must be an Array")?;
            if values.len() != 3 {
                return Err(format!(
                    "Script section {index} must contain id, name and compressed source"
                ));
            }
            let id = values[0].as_i64().ok_or("Script id must be an integer")?;
            let name = values[1]
                .as_str()
                .ok_or("Script name must be text")?
                .to_owned();
            let hex = values[2]["__bytes"]
                .as_str()
                .ok_or("Script source must contain compressed bytes")?;
            if !hex.is_ascii() || hex.len() % 2 != 0 {
                return Err(format!("Invalid compressed bytes for {name}"));
            }
            let bytes = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).map_err(|e| e.to_string()))
                .collect::<Result<Vec<_>, _>>()?;
            let mut source = String::new();
            if !bytes.is_empty() {
                ZlibDecoder::new(bytes.as_slice())
                    .read_to_string(&mut source)
                    .map_err(|e| format!("Cannot inflate {name}: {e}"))?;
            }
            Ok(ScriptSection {
                id,
                name,
                file: format!("{:04}.rb", index + 1),
                source,
            })
        })
        .collect()
}

fn marshal_integer(output: &mut Vec<u8>, value: i64) -> Result<(), String> {
    if value == 0 {
        output.push(0);
    } else if (1..123).contains(&value) {
        output.push((value + 5) as u8);
    } else if (-123..0).contains(&value) {
        output.push((value - 5) as i8 as u8);
    } else {
        let value =
            i32::try_from(value).map_err(|_| "Script integer exceeds Marshal fixnum range")?;
        let bytes = value.to_le_bytes();
        let fill = if value < 0 { 255 } else { 0 };
        let mut length = 4;
        while length > 1 && bytes[length - 1] == fill {
            length -= 1;
        }
        output.push(if value < 0 {
            -(length as i8) as u8
        } else {
            length as u8
        });
        output.extend_from_slice(&bytes[..length]);
    }
    Ok(())
}

pub fn pack_script_bytes(sections: &[ScriptSection]) -> Result<Vec<u8>, String> {
    let mut output = vec![4, 8, b'['];
    marshal_integer(&mut output, sections.len() as i64)?;
    let mut encoding_symbol_written = false;
    for section in sections {
        output.push(b'[');
        marshal_integer(&mut output, 3)?;
        output.push(b'i');
        marshal_integer(&mut output, section.id)?;
        output.extend_from_slice(b"I\"");
        marshal_integer(&mut output, section.name.len() as i64)?;
        output.extend_from_slice(section.name.as_bytes());
        marshal_integer(&mut output, 1)?;
        if encoding_symbol_written {
            output.push(b';');
            marshal_integer(&mut output, 0)?;
        } else {
            output.push(b':');
            marshal_integer(&mut output, 1)?;
            output.push(b'E');
            encoding_symbol_written = true;
        }
        output.push(b'T');
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder
            .write_all(section.source.as_bytes())
            .map_err(|e| e.to_string())?;
        let bytes = encoder.finish().map_err(|e| e.to_string())?;
        output.push(b'"');
        marshal_integer(&mut output, bytes.len() as i64)?;
        output.extend_from_slice(&bytes);
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pack_retains_section_order_ids_names_and_ruby_source() {
        let sections = vec![
            ScriptSection {
                id: 9,
                name: "Main".into(),
                file: "main.rb".into(),
                source: "puts '你好'\n".into(),
            },
            ScriptSection {
                id: 2,
                name: "Empty".into(),
                file: "empty.rb".into(),
                source: String::new(),
            },
        ];
        let bytes = pack_script_bytes(&sections).expect("marshal");
        let path =
            std::env::temp_dir().join(format!("medot-script-test-{}.rvdata2", std::process::id()));
        std::fs::write(&path, bytes).expect("write fixture");
        let exported = export_scripts(path.to_str().expect("path")).expect("export");
        std::fs::remove_file(path).expect("cleanup");
        assert_eq!(exported[0].source, sections[0].source);
        assert_eq!(exported[0].id, 9);
        assert_eq!(exported[1].name, "Empty");
        assert_eq!(exported[1].source, "");
    }
}
