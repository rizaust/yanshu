use crate::models::document::YanshuDocument;
use std::fs;
use std::path::PathBuf;

#[tauri::command]
pub fn read_document(path: String) -> Result<YanshuDocument, String> {
    let content = fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))?;
    let doc: YanshuDocument =
        serde_json::from_str(&content).map_err(|e| format!("Failed to parse document: {}", e))?;
    Ok(doc)
}

#[tauri::command]
pub fn save_document(path: String, document: YanshuDocument) -> Result<(), String> {
    let content = serde_json::to_string_pretty(&document)
        .map_err(|e| format!("Failed to serialize document: {}", e))?;
    fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(())
}

#[tauri::command]
pub fn create_document(path: String) -> Result<YanshuDocument, String> {
    let doc = YanshuDocument::default();
    let content = serde_json::to_string_pretty(&doc)
        .map_err(|e| format!("Failed to serialize document: {}", e))?;
    fs::write(&path, content).map_err(|e| format!("Failed to create file: {}", e))?;
    Ok(doc)
}

#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(())
}

#[derive(serde::Serialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Option<Vec<FileEntry>>,
}

#[tauri::command]
pub fn scan_directory(path: String) -> Result<Vec<FileEntry>, String> {
    let dir_path = PathBuf::from(&path);
    if !dir_path.is_dir() {
        return Err("Path is not a directory".to_string());
    }
    scan_dir_recursive(&dir_path)
}

fn scan_dir_recursive(path: &PathBuf) -> Result<Vec<FileEntry>, String> {
    let mut entries = Vec::new();
    let read_dir =
        fs::read_dir(path).map_err(|e| format!("Failed to read directory: {}", e))?;

    for entry in read_dir {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let file_name = entry.file_name().to_string_lossy().to_string();

        // Skip hidden files/dirs
        if file_name.starts_with('.') {
            continue;
        }

        let file_path = entry.path();
        let is_dir = file_path.is_dir();

        if is_dir {
            let children = scan_dir_recursive(&file_path)?;
            // Only include dirs that contain .yanshu files (directly or nested)
            if !children.is_empty() {
                entries.push(FileEntry {
                    name: file_name,
                    path: file_path.to_string_lossy().to_string(),
                    is_dir: true,
                    children: Some(children),
                });
            }
        } else if file_name.ends_with(".yanshu") {
            entries.push(FileEntry {
                name: file_name,
                path: file_path.to_string_lossy().to_string(),
                is_dir: false,
                children: None,
            });
        }
    }

    entries.sort_by(|a, b| {
        // Directories first, then alphabetical
        b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name))
    });

    Ok(entries)
}
