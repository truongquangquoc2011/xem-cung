use serde::Serialize;
use std::time::Duration;
use tokio::sync::Mutex;
use wreq::Client;

const WEB: &str = "https://xem-cung.vercel.app";
const COOKIE: &str = "xemcung_session";

#[derive(Default)]
pub struct DesktopAccount {
    token: Mutex<Option<String>>,
}

#[derive(Serialize)]
pub struct AccountResponse {
    status: u16,
    body: String,
}

fn request_has_body(action: &str) -> Option<bool> {
    match action {
        "session" | "rooms" => Some(false),
        "login" | "register" | "logout" | "library" | "change-password" | "link-email"
        | "verify-email" | "forgot-password" | "reset-password" => Some(true),
        _ => None,
    }
}

// None = no session cookie in this header. Some(None) = explicitly cleared.
fn session_from_header(header: &str) -> Option<Option<String>> {
    let (name, value) = header.split(';').next()?.split_once('=')?;
    if name != COOKIE || !header.split(';').skip(1).any(|x| x.trim().eq_ignore_ascii_case("Secure")) {
        return None;
    }
    if value.is_empty() {
        return Some(None);
    }
    if value.len() != 43 || !value.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return None;
    }
    Some(Some(value.to_owned()))
}

/// Only the bundled main window uses this bridge. The session stays in native memory;
/// no cookie or arbitrary host, path, method or response headers cross IPC.
#[tauri::command]
pub async fn desktop_account_request(
    state: tauri::State<'_, DesktopAccount>,
    action: String,
    payload: Option<String>,
) -> Result<AccountResponse, String> {
    let has_body = request_has_body(&action).ok_or_else(|| "Yêu cầu không hợp lệ.".to_owned())?;
    if has_body != payload.is_some() || payload.as_ref().is_some_and(|p| p.len() > 10_000) {
        return Err("Dữ liệu không hợp lệ.".to_owned());
    }
    let mut token = state.token.lock().await;
    let connection_error = || "Không kết nối được với máy chủ tài khoản.".to_owned();
    let client = Client::builder()
        .redirect(wreq::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|_| connection_error())?;
    let url = format!("{WEB}/api/account/{action}");
    let mut request = if let Some(body) = payload {
        client.post(&url)
            .header("Origin", WEB)
            .header("X-XemCung-Account", "1")
            .header("Content-Type", "application/json")
            .body(body)
    } else {
        client.get(&url)
    };
    request = request.header("Accept", "application/json");
    if let Some(value) = token.as_ref() {
        request = request.header("Cookie", format!("{COOKIE}={value}"));
    }
    let response = request.send().await.map_err(|_| connection_error())?;
    let status = response.status().as_u16();
    if !(200..=599).contains(&status) || (300..400).contains(&status) {
        return Err(connection_error());
    }
    let next_token = response.headers().get_all("set-cookie").iter()
        .filter_map(|value| value.to_str().ok())
        .find_map(session_from_header);
    let body = response.text().await.map_err(|_| connection_error())?;
    if let Some(value) = next_token {
        *token = value;
    }
    if status == 401 && (action == "session" || action == "library" || action == "rooms") {
        *token = None;
    }
    Ok(AccountResponse { status, body })
}

#[tauri::command]
pub fn open_download_page() -> Result<(), String> {
    let url = format!("{WEB}/download.html");
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url.as_str()]).spawn();
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("/usr/bin/open").arg(url).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let result = std::process::Command::new("xdg-open").arg(url).spawn();
    result.map(|_| ()).map_err(|_| "Không mở được trang tải trong trình duyệt.".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricts_endpoints_and_methods() {
        assert_eq!(request_has_body("rooms"), Some(false));
        assert_eq!(request_has_body("login"), Some(true));
        assert_eq!(request_has_body("session?next=https://example.com"), None);
    }

    #[test]
    fn accepts_only_the_secure_session_cookie() {
        let value = "z".repeat(43);
        assert_eq!(session_from_header(&format!("{COOKIE}={value}; Secure; HttpOnly")), Some(Some(value)));
        assert_eq!(session_from_header("xemcung_session=; Path=/api/account; Secure"), Some(None));
        assert_eq!(session_from_header("xemcung_session=other; Secure"), None);
        assert_eq!(session_from_header("unrelated=; Secure"), None);
    }
}
