use std::collections::VecDeque;
use std::ffi::{c_char, c_int, CStr};
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::sync::{LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};

const MAX_FRAME_PAYLOAD_BYTES: usize = 1024 * 1024;
const MAX_WS_HEADER_BYTES: usize = 14;
const MAX_READ_BUF_BYTES: usize = MAX_FRAME_PAYLOAD_BYTES + MAX_WS_HEADER_BYTES;
const SEND_DEADLINE: Duration = Duration::from_millis(200);
const SEND_RETRY_BACKOFF: Duration = Duration::from_millis(1);
const FFI_PANIC_CODE: c_int = -99;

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

fn lock_client() -> MutexGuard<'static, Option<ClientState>> {
    match CLIENT.lock() {
        Ok(guard) => guard,
        Err(poisoned) => {
            let mut guard = poisoned.into_inner();
            *guard = None;
            focus_keepalive::uninstall();
            guard
        }
    }
}

fn ffi_guard(operation: impl FnOnce() -> c_int) -> c_int {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(operation)) {
        Ok(code) => code,
        Err(_) => FFI_PANIC_CODE,
    }
}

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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FrameError {
    PayloadTooLarge(u64),
    LengthOverflow,
}

fn decode_next_frame(buf: &mut Vec<u8>) -> Result<Option<(u8, Vec<u8>)>, FrameError> {
    if buf.len() < 2 {
        return Ok(None);
    }
    let opcode = buf[0] & 0x0f;
    let masked = (buf[1] & 0x80) != 0;
    let mut offset = 2usize;
    let mut len = (buf[1] & 0x7f) as usize;
    if len == 126 {
        if buf.len() < 4 {
            return Ok(None);
        }
        len = u16::from_be_bytes([buf[2], buf[3]]) as usize;
        offset = 4;
    } else if len == 127 {
        if buf.len() < 10 {
            return Ok(None);
        }
        let mut arr = [0u8; 8];
        arr.copy_from_slice(&buf[2..10]);
        let raw_len = u64::from_be_bytes(arr);
        let Ok(fixed_len) = usize::try_from(raw_len) else {
            return Err(FrameError::PayloadTooLarge(raw_len));
        };
        if fixed_len > MAX_FRAME_PAYLOAD_BYTES {
            return Err(FrameError::PayloadTooLarge(raw_len));
        }
        len = fixed_len;
        offset = 10;
    }
    if len > MAX_FRAME_PAYLOAD_BYTES {
        return Err(FrameError::PayloadTooLarge(len as u64));
    }
    let mask_len = if masked { 4 } else { 0 };
    let header_len = offset
        .checked_add(mask_len)
        .ok_or(FrameError::LengthOverflow)?;
    let total_len = header_len
        .checked_add(len)
        .ok_or(FrameError::LengthOverflow)?;
    if buf.len() < total_len {
        return Ok(None);
    }
    let mut payload = buf[header_len..total_len].to_vec();
    if masked {
        let mask = [
            buf[offset],
            buf[offset + 1],
            buf[offset + 2],
            buf[offset + 3],
        ];
        for (i, b) in payload.iter_mut().enumerate() {
            *b ^= mask[i & 3];
        }
    }
    buf.drain(..total_len);
    Ok(Some((opcode, payload)))
}

fn write_all_nonblocking(stream: &mut TcpStream, mut data: &[u8]) -> std::io::Result<()> {
    let deadline = Instant::now() + SEND_DEADLINE;
    while !data.is_empty() {
        match stream.write(data) {
            Ok(0) => {
                return Err(std::io::Error::new(
                    ErrorKind::WriteZero,
                    "failed to write WebSocket frame",
                ));
            }
            Ok(written) => data = &data[written..],
            Err(err) if err.kind() == ErrorKind::Interrupted => {}
            Err(err) if err.kind() == ErrorKind::WouldBlock => {
                if Instant::now() >= deadline {
                    return Err(err);
                }
                std::thread::sleep(SEND_RETRY_BACKOFF);
            }
            Err(err) => return Err(err),
        }
    }
    Ok(())
}

fn drain_frames(state: &mut ClientState) -> Result<(), c_int> {
    loop {
        match decode_next_frame(&mut state.read_buf) {
            Ok(Some((0x1, payload))) => {
                if let Ok(text) = String::from_utf8(payload) {
                    state.inbox.push_back(text);
                }
            }
            Ok(Some((0x8, _))) => return Err(-3),
            Ok(Some(_)) => {}
            Ok(None) => return Ok(()),
            Err(_) => return Err(-4),
        }
    }
}

fn connect_ws(url: &str) -> Result<ClientState, String> {
    let (host_port, path) = parse_loopback_ws_url(url)
        .ok_or_else(|| "only loopback ws://127.0.0.1:<port> URLs are permitted".to_string())?;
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
    stream
        .write_all(req.as_bytes())
        .map_err(|e| e.to_string())?;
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
    ffi_guard(|| {
        if url.is_null() {
            return -1;
        }
        let Ok(url_str) = CStr::from_ptr(url).to_str() else {
            return -2;
        };
        let Ok(state) = connect_ws(url_str) else {
            return -3;
        };
        *lock_client() = Some(state);
        focus_keepalive::install();
        0
    })
}

/// # Safety
/// `json_utf8` must be either null or a valid NUL-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "system" fn medot_tuning_send(json_utf8: *const c_char) -> c_int {
    ffi_guard(|| {
        if json_utf8.is_null() {
            return -1;
        }
        let Ok(text) = CStr::from_ptr(json_utf8).to_str() else {
            return -2;
        };
        let mut guard = lock_client();
        let Some(state) = guard.as_mut() else {
            return -3;
        };
        let frame = encode_client_text_frame(text.as_bytes());
        if write_all_nonblocking(&mut state.stream, &frame).is_err() {
            *guard = None;
            focus_keepalive::uninstall();
            return -4;
        }
        0
    })
}

/// # Safety
/// `out_buf` must be either null or writable for at least `cap` bytes.
#[no_mangle]
pub unsafe extern "system" fn medot_tuning_poll(out_buf: *mut u8, cap: c_int) -> c_int {
    ffi_guard(|| {
        if out_buf.is_null() || cap <= 1 {
            return -1;
        }
        let mut guard = lock_client();
        let Some(state) = guard.as_mut() else {
            return -2;
        };

        let mut tmp = [0u8; 4096];
        let mut disconnect_code: Option<c_int> = None;
        loop {
            match state.stream.read(&mut tmp) {
                Ok(0) => {
                    disconnect_code = Some(-3);
                    break;
                }
                Ok(n) => {
                    if state.read_buf.len().saturating_add(n)
                        > MAX_READ_BUF_BYTES.saturating_add(tmp.len())
                    {
                        disconnect_code = Some(-4);
                        break;
                    }
                    state.read_buf.extend_from_slice(&tmp[..n]);
                    if let Err(code) = drain_frames(state) {
                        disconnect_code = Some(code);
                        break;
                    }
                    if state.read_buf.len() > MAX_READ_BUF_BYTES {
                        disconnect_code = Some(-4);
                        break;
                    }
                }
                Err(err) if err.kind() == ErrorKind::WouldBlock => break,
                Err(err) if err.kind() == ErrorKind::Interrupted => continue,
                Err(_) => {
                    disconnect_code = Some(-4);
                    break;
                }
            }
        }
        if let Some(code) = disconnect_code {
            *guard = None;
            focus_keepalive::uninstall();
            return code;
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
    })
}

#[no_mangle]
pub extern "system" fn medot_tuning_close() -> c_int {
    ffi_guard(|| {
        focus_keepalive::uninstall();
        *lock_client() = None;
        0
    })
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
        let decoded = decode_next_frame(&mut buf)
            .expect("frame decode should not fail")
            .expect("frame should decode");
        assert_eq!(decoded.0, 0x1);
        assert_eq!(decoded.1, b"{\"type\":\"hello\"}");
        assert!(buf.is_empty());
    }

    #[test]
    fn rejects_oversized_64_bit_frame_lengths_without_panicking() {
        for raw_len in [0xffff_ffff_ffff_ffffu64, 0x0000_0001_0000_0000u64] {
            let mut buf = vec![0x81, 0x80 | 127];
            buf.extend_from_slice(&raw_len.to_be_bytes());
            buf.extend_from_slice(&[0x01, 0x02, 0x03, 0x04]);
            assert!(matches!(
                decode_next_frame(&mut buf),
                Err(FrameError::PayloadTooLarge(_))
            ));
        }
    }
}
