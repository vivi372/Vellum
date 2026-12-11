use std::fs;
use std::io::Read;
use std::path::Path;

use crate::shared::error::AppError;

/// 로컬 파일시스템 디렉토리 엔트리 원시 정보 (도메인 규칙 없는 순수 I/O)
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawDirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

/// 지정된 디렉토리의 1뎁스 엔트리 목록을 읽습니다.
pub fn read_dir_entries(dir: &Path) -> Result<Vec<RawDirEntry>, AppError> {
    let entries = fs::read_dir(dir)
        .map_err(|e| AppError::ToolExecutionFailed(format!("디렉토리 읽기 실패: {e}")))?;

    let mut result = Vec::new();
    for entry_res in entries {
        let entry = entry_res
            .map_err(|e| AppError::ToolExecutionFailed(format!("엔트리 읽기 실패: {e}")))?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry
            .file_type()
            .map(|ft| ft.is_dir())
            .unwrap_or_else(|_| path.is_dir());

        result.push(RawDirEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_dir,
        });
    }

    Ok(result)
}

/// 지정된 경로의 UTF-8 텍스트 파일을 읽습니다.
pub fn read_text_file(path: &Path) -> Result<String, AppError> {
    if !path.exists() {
        return Err(AppError::ToolNotFound(path.display().to_string()));
    }
    fs::read_to_string(path)
        .map_err(|e| AppError::ToolExecutionFailed(format!("파일 읽기 실패: {e}")))
}

/// 지정된 경로에 텍스트 파일을 작성합니다 (필요 시 부모 디렉토리 생성).
pub fn write_text_file(path: &Path, content: &str) -> Result<(), AppError> {
    if let Some(parent) = path.parent()
        && !parent.exists()
    {
        fs::create_dir_all(parent)
            .map_err(|e| AppError::ToolExecutionFailed(format!("상위 디렉토리 생성 실패: {e}")))?;
    }
    fs::write(path, content)
        .map_err(|e| AppError::ToolExecutionFailed(format!("파일 쓰기 실패: {e}")))
}

/// 지정된 경로에서 최대 `max_bytes`까지 바이트를 읽고 상한 초과 여부를 반환합니다.
pub fn read_bytes_with_limit(path: &Path, max_bytes: usize) -> Result<(Vec<u8>, bool), AppError> {
    if !path.exists() {
        return Err(AppError::ToolNotFound(path.display().to_string()));
    }
    let file = fs::File::open(path)
        .map_err(|e| AppError::ToolExecutionFailed(format!("파일 열기 실패: {e}")))?;
    let mut buf = Vec::new();
    file.take((max_bytes as u64).saturating_add(1))
        .read_to_end(&mut buf)
        .map_err(|e| AppError::ToolExecutionFailed(format!("파일 읽기 실패: {e}")))?;

    if buf.len() > max_bytes {
        buf.truncate(max_bytes);
        Ok((buf, true))
    } else {
        Ok((buf, false))
    }
}
