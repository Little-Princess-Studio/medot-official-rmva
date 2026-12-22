use std::collections::VecDeque;
use std::ffi::{CStr, c_char, c_int};
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

#[cfg(windows)]
mod focus_keepalive {
    use std::sync::atomic::{AtomicIsize, Ordering};

    const GWLP_WNDPROC: i32 = -4;
    const WM_ACTIVATE: u32 = 0x0006;
    const WM_KILLFOCUS: u32 = 0x0008;
    const WM_ACTIVATEAPP: u32 = 0x001C;
    const WM_NCDESTROY: u32 = 0x0082;

    static HOOKED_HWND: AtomicIsize = AtomicIsize::new(0);
    static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);

    type EnumWindowsProc = unsafe extern "system" fn(isize, isize) -> i32;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcessId() -> u32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(lp_enum_func: EnumWindowsProc, lparam: isize) -> i32;
        fn GetWindowThreadProcessId(hwnd: isize, lpdw_process_id: *mut u32) -> u32;
        fn IsWindowVisible(hwnd: isize) -> i32;
        fn SetWindowLongW(hwnd: isize, n_index: i32, dw_new_long: isize) -> isize;
        fn CallWindowProcW(
            lp_prev_wnd_func: isize,
            hwnd: isize,
            msg: u32,
            wparam: usize,
            lparam: isize,
        ) -> isize;
    }

    unsafe extern "system" fn find_own_window_cb(hwnd: isize, lparam: isize) -> i32 {
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == GetCurrentProcessId() && IsWindowVisible(hwnd) != 0 {
            *(lparam as *mut isize) = hwnd;
            return 0;
        }
        1
    }

    unsafe extern "system" fn keepalive_wndproc(
        hwnd: isize,
        msg: u32,
        wparam: usize,
        lparam: isize,
    ) -> isize {
        if msg == WM_ACTIVATE && (wparam & 0xFFFF) == 0 {
            return 0;
        }
        if msg == WM_ACTIVATEAPP && wparam == 0 {
            return 0;
        }
        if msg == WM_KILLFOCUS {
            return 0;
        }
        let orig = ORIG_WNDPROC.load(Ordering::Acquire);
        if msg == WM_NCDESTROY && orig != 0 {
            SetWindowLongW(hwnd, GWLP_WNDPROC, orig);
            HOOKED_HWND.store(0, Ordering::Release);
            ORIG_WNDPROC.store(0, Ordering::Release);
        }
        if orig != 0 {
            CallWindowProcW(orig, hwnd, msg, wparam, lparam)
        } else {
            0
        }
    }

    pub fn install() {
        if HOOKED_HWND.load(Ordering::Acquire) != 0 {
            return;
        }
        let mut found: isize = 0;
        unsafe {
            EnumWindows(find_own_window_cb, (&mut found as *mut isize) as isize);
            if found == 0 {
                return;
            }
            let prev = SetWindowLongW(
                found,
                GWLP_WNDPROC,
                keepalive_wndproc as *const () as usize as isize,
            );
            if prev != 0 {
                ORIG_WNDPROC.store(prev, Ordering::Release);
                HOOKED_HWND.store(found, Ordering::Release);
            }
        }
    }

    pub fn uninstall() {
        let hwnd = HOOKED_HWND.swap(0, Ordering::AcqRel);
        let orig = ORIG_WNDPROC.swap(0, Ordering::AcqRel);
        if hwnd != 0 && orig != 0 {
            unsafe {
                SetWindowLongW(hwnd, GWLP_WNDPROC, orig);
            }
        }
    }
}

#[cfg(not(windows))]
mod focus_keepalive {
    pub fn install() {}
    pub fn uninstall() {}
}

struct ClientState {
    stream: TcpStream,
    read_buf: Vec<u8>,
    inbox: VecDeque<String>,
}

static CLIENT: LazyLock<Mutex<Option<ClientState>>> = LazyLock::new(|| Mutex::new(None));

fn parse_loopback_ws_url(url: &str) -> Option<(String, String)> {
    let rest = url.strip_prefix("ws://")?;
    let (host_port, path) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };
    if !host_port.starts_with("127.0.0.1:") && !host_port.starts_with("localhost:") {
        return None;
    }
    Some((host_port.to_string(), path.to_string()))
}

fn encode_client_text_frame(payload: &[u8]) -> Vec<u8> {
    let mask = [0x37u8, 0xfa, 0x21, 0x3d];
    let len = payload.len();
    let mut frame = Vec::with_capacity(len + 14);
    frame.push(0x81);
    if len <= 125 {
        frame.push(0x80 | (len as u8));
    } else if len <= 65535 {
        frame.push(0x80 | 126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(0x80 | 127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(&mask);
    for (i, byte) in payload.iter().enumerate() {
        frame.push(byte ^ mask[i & 3]);
    }
    frame
}

fn decode_next_frame(buf: &mut Vec<u8>) -> Option<(u8, Vec<u8>)> {
    if buf.len() < 2 {
        return None;
    }
    let opcode = buf[0] & 0x0f;
    let masked = (buf[1] & 0x80) != 0;
    let mut offset = 2usize;
    let mut len = (buf[1] & 0x7f) as usize;
    if len == 126 {
        if buf.len() < 4 {
            return None;
        }
        len = u16::from_be_bytes([buf[2], buf[3]]) as usize;
        offset = 4;
    } else if len == 127 {
        if buf.len() < 10 {
            return None;
        }
        let mut arr = [0u8; 8];
        arr.copy_from_slice(&buf[2..10]);
        len = u64::from_be_bytes(arr) as usize;
        offset = 10;
    }
    let mask_len = if masked { 4 } else { 0 };
    if buf.len() < offset + mask_len + len {
        return None;
    }
    let mut payload = buf[offset + mask_len..offset + mask_len + len].to_vec();
    if masked {
        let mask = [buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]];
        for (i, b) in payload.iter_mut().enumerate() {
            *b ^= mask[i & 3];
        }
    }
    buf.drain(..offset + mask_len + len);
    Some((opcode, payload))
}

fn connect_ws(url: &str) -> Result<ClientState, String> {
    let (host_port, path) =
        parse_loopback_ws_url(url).ok_or_else(|| "only loopback ws://127.0.0.1:<port> URLs are permitted".to_string())?;
    let mut stream = TcpStream::connect(&host_port).map_err(|e| e.to_string())?;
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| e.to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| e.to_string())?;

    let req = format!(
        "GET {path} HTTP/1.1\r\nHost: {host_port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n"
    );
    stream.write_all(req.as_bytes()).map_err(|e| e.to_string())?;
    stream.flush().map_err(|e| e.to_string())?;

    let mut header_buf = Vec::with_capacity(512);
    let mut byte = [0u8; 1];
    while !header_buf.ends_with(b"\r\n\r\n") && header_buf.len() < 4096 {
        stream.read_exact(&mut byte).map_err(|e| e.to_string())?;
        header_buf.push(byte[0]);
    }
    let header_text = String::from_utf8_lossy(&header_buf);
    if !header_text.starts_with("HTTP/1.1 101") {
        return Err(format!("WebSocket upgrade failed: {header_text}"));
    }

    stream.set_nonblocking(true).map_err(|e| e.to_string())?;
    Ok(ClientState {
        stream,
        read_buf: Vec::with_capacity(4096),
        inbox: VecDeque::new(),
    })
}

/// # Safety
/// `url` must be either null or a valid NUL-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "system" fn medot_tuning_connect(url: *const c_char) -> c_int {
    if url.is_null() {
        return -1;
    }
    let Ok(url_str) = CStr::from_ptr(url).to_str() else {
        return -2;
    };
    let Ok(state) = connect_ws(url_str) else {
        return -3;
    };
    let mut guard = CLIENT
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = Some(state);
    drop(guard);
    focus_keepalive::install();
    0
}

/// # Safety
/// `json_utf8` must be either null or a valid NUL-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "system" fn medot_tuning_send(json_utf8: *const c_char) -> c_int {
    if json_utf8.is_null() {
        return -1;
    }
    let Ok(text) = CStr::from_ptr(json_utf8).to_str() else {
        return -2;
    };
    let mut guard = CLIENT
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let Some(state) = guard.as_mut() else {
        return -3;
    };
    let frame = encode_client_text_frame(text.as_bytes());
    if state.stream.write_all(&frame).is_err() {
        *guard = None;
        return -4;
    }
    0
}

/// # Safety
/// `out_buf` must be either null or writable for at least `cap` bytes.
#[no_mangle]
pub unsafe extern "system" fn medot_tuning_poll(out_buf: *mut u8, cap: c_int) -> c_int {
    if out_buf.is_null() || cap <= 1 {
        return -1;
    }
    let mut guard = CLIENT
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let Some(state) = guard.as_mut() else {
        return -2;
    };

    let mut tmp = [0u8; 4096];
    loop {
        match state.stream.read(&mut tmp) {
            Ok(0) => {
                *guard = None;
                return -3;
            }
            Ok(n) => state.read_buf.extend_from_slice(&tmp[..n]),
            Err(err) if err.kind() == ErrorKind::WouldBlock => break,
            Err(_) => {
                *guard = None;
                return -4;
            }
        }
    }

    while let Some((opcode, payload)) = decode_next_frame(&mut state.read_buf) {
        if opcode == 0x1 {
            if let Ok(text) = String::from_utf8(payload) {
                state.inbox.push_back(text);
            }
        } else if opcode == 0x8 {
            *guard = None;
            return -3;
        }
    }

    let Some(msg) = state.inbox.pop_front() else {
        return 0;
    };
    let bytes = msg.as_bytes();
    let max_copy = (cap as usize).saturating_sub(1);
    let copy_len = bytes.len().min(max_copy);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out_buf, copy_len);
    *out_buf.add(copy_len) = 0;
    copy_len as c_int
}

#[no_mangle]
pub extern "system" fn medot_tuning_close() -> c_int {
    focus_keepalive::uninstall();
    let mut guard = CLIENT
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    *guard = None;
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_loopback_ws_urls() {
        assert!(parse_loopback_ws_url("ws://example.com:8080").is_none());
        assert!(parse_loopback_ws_url("http://127.0.0.1:8080").is_none());
        assert_eq!(
            parse_loopback_ws_url("ws://127.0.0.1:54312"),
            Some(("127.0.0.1:54312".to_string(), "/".to_string()))
        );
    }

    #[test]
    fn roundtrips_masked_client_text_frame_encoding() {
        let frame = encode_client_text_frame(b"{\"type\":\"hello\"}");
        let mut buf = frame;
        let decoded = decode_next_frame(&mut buf).expect("frame should decode");
        assert_eq!(decoded.0, 0x1);
        assert_eq!(decoded.1, b"{\"type\":\"hello\"}");
        assert!(buf.is_empty());
    }
}
