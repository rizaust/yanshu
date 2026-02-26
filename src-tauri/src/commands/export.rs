use std::fs;

#[tauri::command]
pub fn export_pdf_content(
    path: String,
    title: String,
    paragraphs: Vec<String>,
    font: String,
    margin: String,
) -> Result<(), String> {
    // Generate a simple HTML file and write it
    // In v1 we use a simple HTML-to-PDF approach
    let html = generate_html(&title, &paragraphs, &font, &margin);

    // Write HTML alongside the PDF path for now
    // Full typst integration can be added later
    let html_path = path.replace(".pdf", ".html");
    fs::write(&html_path, &html).map_err(|e| format!("Failed to write HTML: {}", e))?;

    // For v1, we export as HTML that can be printed to PDF
    // A full typst-based PDF export would be a future improvement
    Ok(())
}

fn generate_html(title: &str, paragraphs: &[String], font: &str, margin: &str) -> String {
    let para_html: String = paragraphs
        .iter()
        .map(|p| format!("<p>{}</p>", html_escape(p)))
        .collect::<Vec<_>>()
        .join("\n");

    format!(
        r#"<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>{title}</title>
<style>
@page {{
  margin: {margin};
}}
body {{
  font-family: '{font}', 'Noto Serif CJK SC', 'Source Han Serif SC', serif;
  font-size: 14px;
  line-height: 1.8;
  color: #333;
  max-width: 800px;
  margin: 0 auto;
  padding: {margin};
}}
h1 {{
  font-size: 24px;
  margin-bottom: 1em;
  text-align: center;
}}
p {{
  margin-bottom: 1em;
  text-indent: 2em;
}}
</style>
</head>
<body>
<h1>{title}</h1>
{para_html}
</body>
</html>"#,
        title = html_escape(title),
        margin = margin,
        font = font,
        para_html = para_html,
    )
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}
