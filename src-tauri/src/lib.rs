mod commands;
mod models;

use commands::{ai, export, file};
use std::sync::Arc;
use tokio::sync::Mutex;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Arc::new(Mutex::new(ai::AIState::new())))
        .invoke_handler(tauri::generate_handler![
            file::read_document,
            file::save_document,
            file::create_document,
            file::scan_directory,
            file::write_text_file,
            ai::compile_paragraph,
            ai::instruction_modify,
            ai::generate_alternatives,
            ai::cancel_compile,
            export::export_pdf_content,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
