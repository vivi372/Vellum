use std::path::PathBuf;

fn main() {
    // 아이콘 파일 변경 시 build.rs가 재실행되도록 Cargo에 알립니다.
    println!("cargo:rerun-if-changed=icons/icon.ico");

    // MinGW windres는 한글 경로(예: C:\Dev\밸럼\...)를 열지 못하므로 OUT_DIR(ASCII 경로)로 아이콘을 복사해 전달합니다.
    let windows = if let Ok(out_dir) = std::env::var("OUT_DIR") {
        let icon_src = PathBuf::from("icons/icon.ico");
        let icon_dst = PathBuf::from(out_dir).join("icon.ico");
        if icon_src.exists() && std::fs::copy(&icon_src, &icon_dst).is_ok() {
            tauri_build::WindowsAttributes::new().window_icon_path(icon_dst)
        } else {
            tauri_build::WindowsAttributes::new()
        }
    } else {
        tauri_build::WindowsAttributes::new()
    };

    if let Err(err) = tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows)) {
        eprintln!("tauri_build 실행 실패: {err}");
        std::process::exit(1);
    }
}
