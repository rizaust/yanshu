use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YanshuDocument {
    pub version: u32,
    pub title: String,
    pub system_prompt: String,
    pub created_at: String,
    pub updated_at: String,
    pub paragraphs: Vec<DocumentParagraph>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentParagraph {
    pub id: String,
    pub source: String,
    pub compiled: String,
    pub alternatives: Vec<Alternative>,
    pub status: String,
    pub instructions: Vec<Instruction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Alternative {
    pub style: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Instruction {
    pub command: String,
    pub timestamp: String,
}

impl Default for YanshuDocument {
    fn default() -> Self {
        Self {
            version: 1,
            title: String::new(),
            system_prompt: String::new(),
            created_at: chrono_now(),
            updated_at: chrono_now(),
            paragraphs: vec![DocumentParagraph {
                id: generate_id(),
                source: String::new(),
                compiled: String::new(),
                alternatives: vec![],
                status: "draft".to_string(),
                instructions: vec![],
            }],
        }
    }
}

fn chrono_now() -> String {
    // Simple ISO 8601 timestamp without external dependency
    use std::time::SystemTime;
    let duration = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = duration.as_secs();
    // Format as ISO 8601 (approximate, good enough for file timestamps)
    format!("{}Z", secs)
}

pub fn generate_id() -> String {
    use std::time::SystemTime;
    let duration = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default();
    format!("p_{:x}{:x}", duration.as_secs(), duration.subsec_nanos())
}
