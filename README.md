<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="言述" width="128" height="128">
</p>

<h1 align="center">言述 Yanshu</h1>

<p align="center">
  <strong>口语编译型文档编辑器</strong><br>
  说人话，出正文。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1.0-blue" alt="version">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" alt="platform">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="license">
</p>

---

## 什么是言述？

**言述**是一个桌面端文档编辑器，核心理念很简单：

> 你用口语随便写，AI 帮你「编译」成正式书面语。

就像编程语言有编译器一样，言述是自然语言的编译器——你负责**想清楚要说什么**，它负责**说得漂亮**。

### 举个例子

你输入：

> 这个月业绩还行吧，主要是新客户拉了不少，老客户续费也还可以，就是成本有点高了

言述编译后：

> 本月业绩表现良好。新客户拓展成效显著，存量客户续费率维持在较高水平。但需关注运营成本上升的趋势。

你还可以通过「文档用途」控制编译风格——同样的口语，编译成给老板看的报告和发给同事的周报，语气截然不同。

## 核心特性

**段落级编译** — 每个段落独立编译，互不干扰。编辑原文自动触发重新编译。

**指令修改** — 对已编译的段落发送指令微调，比如「更简洁一点」「加一句过渡」。

**文档用途驱动** — 在顶部设定文档用途（如「给VP看的季度复盘」），所有编译都会围绕这个用途调整语气和措辞。

**全局重编译** — 一键重编译整篇文档，支持跳过手动修改过的段落。

**自动保存** — 编辑停止 3 秒后自动保存，不丢一个字。

**自定义 AI 后端** — 支持任何 OpenAI 兼容的 API（OpenAI、DeepSeek、本地 Ollama 等），编译和指令可用不同模型。

**Markdown 导出** — 一键导出编译后的正式文档。

## 技术栈

| 层       | 技术                   |
| -------- | ---------------------- |
| 桌面框架 | Tauri v2 (Rust)        |
| 前端     | React 18 + TypeScript  |
| 编辑器   | TipTap 3 (ProseMirror) |
| 样式     | Tailwind CSS 4         |
| 状态管理 | Zustand                |
| 构建     | Vite 6                 |

## 快速开始

### 环境要求

- **Node.js** >= 18
- **pnpm**（推荐）或 npm
- **Rust** >= 1.70（[安装指南](https://rustup.rs/)）
- Tauri v2 系统依赖（见下方平台说明）

### 安装系统依赖

**macOS:**

```bash
xcode-select --install
```

**Ubuntu / Debian:**

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

**Windows:**

- 安装 [Microsoft Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- 安装 [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)（Windows 10+ 通常已内置）

### 克隆并运行

```bash
# 克隆仓库
git clone https://github.com/your-username/yanshu.git
cd yanshu

# 安装前端依赖
pnpm install

# 开发模式运行（自动启动前端 + Rust 后端）
pnpm tauri dev
```

首次运行会编译 Rust 后端，可能需要几分钟，之后的启动会很快。

### 构建发布版本

```bash
pnpm tauri build
```

产物在 `src-tauri/target/release/bundle/` 下，包含对应平台的安装包。

## 配置 AI 服务

言述支持任何 OpenAI 兼容的 API。打开 **设置**（`Cmd+,` / `Ctrl+,`）进行配置：

| 配置项   | 说明                                       |
| -------- | ------------------------------------------ |
| API 端点 | 服务地址，如 `https://api.openai.com/v1` |
| API Key  | 你的密钥，留空则读取环境变量               |
| 编译模型 | 用于口语→书面语编译                       |
| 指令模型 | 用于指令修改                               |

### 环境变量（可选）

```bash
# 直接设置环境变量，无需在界面填写
export YANSHU_API_ENDPOINT="https://api.openai.com/v1"
export YANSHU_API_KEY="sk-..."
export YANSHU_COMPILE_MODEL="gpt-4o"
export YANSHU_INSTRUCTION_MODEL="gpt-4o"

# 也兼容通用 OpenAI 环境变量
export OPENAI_API_KEY="sk-..."
```

### 使用本地模型（Ollama）

```bash
# 启动 Ollama
ollama serve

# 在设置中填写
# API 端点：http://localhost:11434/v1
# API Key：留空
# 模型：qwen2.5:14b（或其他你喜欢的模型）
```

## 使用方式

1. **打开/创建文档** — 侧边栏管理 `.yanshu` 文档文件
2. **设定文档用途** — 在顶部文本框描述文档用途，如「给投资人看的项目进展汇报」
3. **输入口语** — 在段落中自由书写，不用在意措辞
4. **自动编译** — 光标离开段落后自动触发编译，口语→书面语
5. **指令微调** — 选中已编译段落，在底部输入指令进行微调
6. **全局重编译** — 修改文档用途后，点击「全部重编译」统一风格
7. **导出** — 点击「导出」获得 Markdown 格式的正式文档

### 快捷键

| 快捷键                | 功能          |
| --------------------- | ------------- |
| `Cmd/Ctrl + S`      | 保存文档      |
| `Cmd/Ctrl + E`      | 导出 Markdown |
| `Cmd/Ctrl + ,`      | 打开设置      |
| `Enter`             | 段内换行      |
| `Enter × 3`        | 分割段落      |
| `Backspace`（段首） | 合并段落      |
| `Escape`            | 取消编译      |

## 项目结构

```
yanshu/
├── src/                          # React 前端
│   ├── components/
│   │   ├── editor/               # TipTap 编辑器 & 自定义段落节点
│   │   ├── sidebar/              # 文件管理侧边栏
│   │   └── settings/             # 设置面板
│   ├── services/                 # 业务逻辑（编译、保存、导出）
│   ├── stores/                   # Zustand 状态管理
│   ├── hooks/                    # 自定义 React Hooks
│   └── types/                    # TypeScript 类型定义
├── src-tauri/                    # Rust 后端
│   └── src/
│       ├── commands/             # Tauri 命令（AI调用、文件操作）
│       └── models/               # 数据结构定义
├── package.json
└── README.md
```

## 参与贡献

欢迎提交 Issue 和 Pull Request。

```bash
# 开发流程
pnpm install
pnpm tauri dev

# 类型检查
npx tsc --noEmit

# Rust 检查
cd src-tauri && cargo check
```

## License

MIT
