//! RTP (Runtime Package) discovery.
//!
//! RPG Maker VX Ace ships shared graphics and audio in a separately installed
//! RTP, and its installer records the location in the Windows registry under
//! `Enterbrain\RGSS3\RTP\<name>`. Knowing that key is RMVA knowledge, so it
//! lives with the format rather than in the editor core.

/// Resolve the install path of an RTP by name (e.g. "RPGVXAce"). Returns the
/// directory path, or an error string when it is not installed or the platform
/// has no registry to consult.
pub fn detect_rtp_path(rtp_name: &str) -> Result<String, String> {
    let name = rtp_name.trim();
    if name.is_empty() {
        return Err("rtp name is empty".to_string());
    }
    detect_rtp_path_impl(name)
}

#[cfg(windows)]
fn detect_rtp_path_impl(rtp_name: &str) -> Result<String, String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
        KEY_WOW64_32KEY, KEY_WOW64_64KEY, REG_SAM_FLAGS,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    // Try both registry views (32-bit RTP installer on 64-bit OS lands in WOW6432Node).
    let subkey = to_wide("SOFTWARE\\Enterbrain\\RGSS3\\RTP");
    let value_name = to_wide(rtp_name);

    for view in [KEY_WOW64_32KEY, KEY_WOW64_64KEY] {
        unsafe {
            let mut hkey: HKEY = std::ptr::null_mut();
            let access: REG_SAM_FLAGS = KEY_READ | view;
            let open = RegOpenKeyExW(HKEY_LOCAL_MACHINE, subkey.as_ptr(), 0, access, &mut hkey);
            if open != ERROR_SUCCESS {
                continue;
            }

            // First query the size, then the bytes.
            let mut data_len: u32 = 0;
            let size_query = RegQueryValueExW(
                hkey,
                value_name.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut data_len,
            );
            if size_query != ERROR_SUCCESS || data_len == 0 {
                RegCloseKey(hkey);
                continue;
            }

            let mut buffer = vec![0u8; data_len as usize];
            let read = RegQueryValueExW(
                hkey,
                value_name.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                buffer.as_mut_ptr(),
                &mut data_len,
            );
            RegCloseKey(hkey);

            if read != ERROR_SUCCESS {
                continue;
            }

            // REG_SZ is UTF-16; reinterpret the byte buffer as u16 and trim the NUL.
            let u16_len = (data_len as usize) / 2;
            let wide: Vec<u16> = (0..u16_len)
                .map(|i| u16::from_le_bytes([buffer[i * 2], buffer[i * 2 + 1]]))
                .take_while(|&c| c != 0)
                .collect();
            let path = String::from_utf16_lossy(&wide);
            if !path.trim().is_empty() && std::path::Path::new(path.trim()).is_dir() {
                return Ok(path.trim().to_string());
            }
        }
    }

    Err(format!(
        "RTP '{}' not found in the registry (no installed RTP)",
        rtp_name
    ))
}

#[cfg(not(windows))]
fn detect_rtp_path_impl(_rtp_name: &str) -> Result<String, String> {
    Err("RTP registry detection is only available on Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_empty_name_is_rejected_before_touching_the_registry() {
        assert_eq!(detect_rtp_path("   "), Err("rtp name is empty".to_string()));
    }

    #[test]
    fn an_uninstalled_rtp_reports_a_named_failure() {
        // Both platforms must fail rather than return a bogus path; the message
        // differs because only Windows has a registry to search.
        let result = detect_rtp_path("MedotNoSuchRtp");
        assert!(result.is_err(), "expected failure, got {result:?}");
    }
}
