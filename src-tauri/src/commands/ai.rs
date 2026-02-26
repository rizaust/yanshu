use futures::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Mutex;

#[derive(Debug, Serialize, Clone)]
pub struct StreamToken {
    pub paragraph_id: String,
    pub token: String,
    pub done: bool,
}

#[derive(Debug, Serialize, Clone)]
pub struct CompileError {
    pub paragraph_id: String,
    pub error_type: String,
    pub message: String,
}

// Track active compile requests for cancellation
pub struct AIState {
    pub active_requests: HashMap<String, tokio::sync::watch::Sender<bool>>,
}

impl AIState {
    pub fn new() -> Self {
        Self {
            active_requests: HashMap::new(),
        }
    }
}

fn get_ai_state(app: &AppHandle) -> Arc<Mutex<AIState>> {
    app.state::<Arc<Mutex<AIState>>>().inner().clone()
}

#[derive(Serialize, Deserialize)]
struct ChatMessage {
    role: String,
    content: String,
}

#[derive(Serialize)]
struct ChatRequest {
    model: String,
    messages: Vec<ChatMessage>,
    stream: bool,
}

#[derive(Deserialize)]
struct SSEDelta {
    content: Option<String>,
}

#[derive(Deserialize)]
struct SSEChoice {
    delta: Option<SSEDelta>,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct SSEChunk {
    choices: Vec<SSEChoice>,
}

async fn stream_chat_completion(
    app: &AppHandle,
    paragraph_id: &str,
    endpoint: &str,
    api_key: &str,
    model: &str,
    messages: Vec<ChatMessage>,
    cancel_rx: tokio::sync::watch::Receiver<bool>,
) -> Result<(), String> {
    let client = Client::new();

    let url = format!("{}/chat/completions", endpoint.trim_end_matches('/'));

    let request_body = ChatRequest {
        model: model.to_string(),
        messages,
        stream: true,
    };

    let mut request = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&request_body);

    if !api_key.is_empty() {
        request = request.header("Authorization", format!("Bearer {}", api_key));
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response
            .text()
            .await
            .unwrap_or_else(|_| "unknown".to_string());
        return Err(format!("API error ({}): {}", status, body));
    }

    let mut stream = response.bytes_stream();

    let mut buffer = String::new();

    while let Some(chunk_result) = stream.next().await {
        // Check for cancellation
        if *cancel_rx.borrow() {
            return Err("cancelled".to_string());
        }

        let chunk = chunk_result.map_err(|e| format!("Stream error: {}", e))?;
        let chunk_str = String::from_utf8_lossy(&chunk);
        buffer.push_str(&chunk_str);

        // Process complete SSE lines
        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.is_empty() || line == "data: [DONE]" {
                if line == "data: [DONE]" {
                    // Stream complete
                    let _ = app.emit(
                        &format!("compile-token-{}", paragraph_id),
                        StreamToken {
                            paragraph_id: paragraph_id.to_string(),
                            token: String::new(),
                            done: true,
                        },
                    );
                    return Ok(());
                }
                continue;
            }

            if let Some(data) = line.strip_prefix("data: ") {
                if let Ok(sse_chunk) = serde_json::from_str::<SSEChunk>(data) {
                    for choice in &sse_chunk.choices {
                        if let Some(delta) = &choice.delta {
                            if let Some(content) = &delta.content {
                                let _ = app.emit(
                                    &format!("compile-token-{}", paragraph_id),
                                    StreamToken {
                                        paragraph_id: paragraph_id.to_string(),
                                        token: content.clone(),
                                        done: false,
                                    },
                                );
                            }
                        }
                        if choice.finish_reason.is_some() {
                            let _ = app.emit(
                                &format!("compile-token-{}", paragraph_id),
                                StreamToken {
                                    paragraph_id: paragraph_id.to_string(),
                                    token: String::new(),
                                    done: true,
                                },
                            );
                            return Ok(());
                        }
                    }
                }
            }
        }
    }

    // If stream ends without [DONE], emit done
    let _ = app.emit(
        &format!("compile-token-{}", paragraph_id),
        StreamToken {
            paragraph_id: paragraph_id.to_string(),
            token: String::new(),
            done: true,
        },
    );

    Ok(())
}

#[tauri::command]
pub async fn compile_paragraph(
    app: AppHandle,
    paragraph_id: String,
    source: String,
    system_prompt: String,
    context_paragraphs: Vec<String>,
    endpoint: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
) -> Result<(), String> {
    let ai_state = get_ai_state(&app);

    println!("[compile] paragraph_id={}, source={:?}", paragraph_id, source);

    // Create cancellation channel
    let (cancel_tx, cancel_rx) = tokio::sync::watch::channel(false);

    {
        let mut state = ai_state.lock().await;
        // Cancel any existing request for this paragraph
        if let Some(old_cancel) = state.active_requests.remove(&paragraph_id) {
            let _ = old_cancel.send(true);
        }
        state
            .active_requests
            .insert(paragraph_id.clone(), cancel_tx);
    }

    let doc_purpose = if system_prompt.is_empty() {
        "未指定".to_string()
    } else {
        system_prompt.clone()
    };

    let context_section = if context_paragraphs.is_empty() {
        String::new()
    } else {
        format!(
            "\n\n【前文参考】（仅供衔接参考，不代表目标风格）：\n{}",
            context_paragraphs.join("\n\n")
        )
    };

    let system_message = format!(
        "你是一个专业的书面语编译器。用户会给你一段口语化的文字，\n\
         你需要将其转换为适合正式文档的书面语。\n\n\
         【文档用途】（最高优先级，编译风格、用词和语气都必须服务于此用途）：\n\
         {}\n\
         {}\n\n\
         要求：\n\
         - 严格以上述文档用途为准，决定语气、措辞和详略程度\n\
         - 若前文参考的风格与当前文档用途不一致，以文档用途为准，忽略前文风格\n\
         - 保留原文的所有信息点，不增不减\n\
         - 语言正式、专业，但不过度官僚\n\
         - 原文中的全部换行必须予以保留\n\
         - 直接输出编译后的文本，不要解释，不要包装",
        doc_purpose, context_section
    );

    let messages = vec![
        ChatMessage {
            role: "system".to_string(),
            content: system_message,
        },
        ChatMessage {
            role: "user".to_string(),
            content: source,
        },
    ];

    let endpoint = endpoint
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_API_ENDPOINT").ok())
        .unwrap_or_else(|| "https://api.openai.com/v1".to_string());
    let api_key = api_key
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_API_KEY").ok())
        .or_else(|| std::env::var("OPENAI_API_KEY").ok())
        .unwrap_or_default();
    let model = model
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_COMPILE_MODEL").ok())
        .unwrap_or_else(|| "gpt-4o".to_string());

    let result = stream_chat_completion(
        &app,
        &paragraph_id,
        &endpoint,
        &api_key,
        &model,
        messages,
        cancel_rx,
    )
    .await;

    // Clean up
    {
        let mut state = ai_state.lock().await;
        state.active_requests.remove(&paragraph_id);
    }

    if let Err(e) = result {
        if e != "cancelled" {
            let _ = app.emit(
                &format!("compile-error-{}", paragraph_id),
                CompileError {
                    paragraph_id: paragraph_id.clone(),
                    error_type: "api_error".to_string(),
                    message: e,
                },
            );
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn instruction_modify(
    app: AppHandle,
    paragraph_id: String,
    current_text: String,
    instruction: String,
    system_prompt: String,
    endpoint: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
) -> Result<(), String> {
    let ai_state = get_ai_state(&app);

    let (cancel_tx, cancel_rx) = tokio::sync::watch::channel(false);

    {
        let mut state = ai_state.lock().await;
        if let Some(old_cancel) = state.active_requests.remove(&paragraph_id) {
            let _ = old_cancel.send(true);
        }
        state
            .active_requests
            .insert(paragraph_id.clone(), cancel_tx);
    }

    let system_message = format!(
        "你是一个文档编辑助手。用户会给你一段书面语文本和一条修改指令，\n\
         请按指令修改文本。\n\n\
         文档上下文：{}\n\n\
         请直接输出修改后的文本，不要解释。",
        system_prompt
    );

    let messages = vec![
        ChatMessage {
            role: "system".to_string(),
            content: system_message,
        },
        ChatMessage {
            role: "user".to_string(),
            content: format!(
                "当前文本：{}\n修改指令：{}",
                current_text, instruction
            ),
        },
    ];

    let endpoint = endpoint
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_API_ENDPOINT").ok())
        .unwrap_or_else(|| "https://api.openai.com/v1".to_string());
    let api_key = api_key
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_API_KEY").ok())
        .or_else(|| std::env::var("OPENAI_API_KEY").ok())
        .unwrap_or_default();
    let model = model
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("YANSHU_INSTRUCTION_MODEL").ok())
        .unwrap_or_else(|| "gpt-4o".to_string());

    let result = stream_chat_completion(
        &app,
        &paragraph_id,
        &endpoint,
        &api_key,
        &model,
        messages,
        cancel_rx,
    )
    .await;

    {
        let mut state = ai_state.lock().await;
        state.active_requests.remove(&paragraph_id);
    }

    if let Err(e) = result {
        if e != "cancelled" {
            let _ = app.emit(
                &format!("compile-error-{}", paragraph_id),
                CompileError {
                    paragraph_id: paragraph_id.clone(),
                    error_type: "api_error".to_string(),
                    message: e,
                },
            );
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn cancel_compile(app: AppHandle, paragraph_id: String) -> Result<(), String> {
    let ai_state = get_ai_state(&app);
    let mut state = ai_state.lock().await;
    if let Some(cancel_tx) = state.active_requests.remove(&paragraph_id) {
        let _ = cancel_tx.send(true);
    }
    Ok(())
}
