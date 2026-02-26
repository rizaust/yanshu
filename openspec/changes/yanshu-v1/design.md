# 言述 v1 — 技术设计

## 架构总览

```
┌──────────────────────────────────────────────────────┐
│                    Tauri v2 Shell                     │
│  ┌────────────────────────────────────────────────┐  │
│  │              React + TypeScript                 │  │
│  │  ┌──────────────────────────────────────────┐  │  │
│  │  │            TipTap 编辑器                  │  │  │
│  │  │  ┌─────────────┐  ┌─────────────────┐   │  │  │
│  │  │  │ Compiled    │  │ CompileOverlay  │   │  │  │
│  │  │  │ Paragraph   │  │ (流式显示覆盖层)  │   │  │  │
│  │  │  │ NodeView    │  │                 │   │  │  │
│  │  │  └─────────────┘  └─────────────────┘   │  │  │
│  │  │  ┌─────────────┐  ┌─────────────────┐   │  │  │
│  │  │  │ HoverPanel  │  │ InstructionInput│   │  │  │
│  │  │  │ (hover浮层)  │  │ (聚焦时显示)     │   │  │  │
│  │  │  └─────────────┘  └─────────────────┘   │  │  │
│  │  └──────────────────────────────────────────┘  │  │
│  │                                                │  │
│  │  ┌──────────────┐  ┌───────────────────────┐  │  │
│  │  │ AI Service   │  │ File Service          │  │  │
│  │  │ (编译引擎)    │  │ (文件读写/导出)        │  │  │
│  │  └──────┬───────┘  └───────────┬───────────┘  │  │
│  └─────────┼──────────────────────┼──────────────┘  │
│            │                      │                  │
│  ┌─────────▼──────────────────────▼──────────────┐  │
│  │              Tauri Rust Backend                │  │
│  │  ┌──────────────┐  ┌───────────────────────┐  │  │
│  │  │ AI Proxy     │  │ File System           │  │  │
│  │  │ (API调用)     │  │ (读写.yanshu/导出)     │  │  │
│  │  └──────────────┘  └───────────────────────┘  │  │
│  └───────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

### 为什么 AI 调用走 Rust 后端

- 避免前端暴露 API Key
- Rust 端可以做请求排队、限流、retry
- 流式响应通过 Tauri event 推送给前端，前端 React 覆盖层逐字显示

## 段落模型

段落是编译的基本单位。与传统编辑器"一个 Enter = 一个段落"不同：

```
单个 Enter    → 段落内换行（保留在同一段落中）
三个连续换行  → 段落分隔（创建新段落）

视觉效果：
┌─────────────────────────────────────────┐
│ 这是第一段落的第一行                       │
│ 这是同一段落的第二行（一个 Enter）          │
│ 这还是同一段落（再一个 Enter）              │
│                                         │
│              ← 三个换行产生的视觉分隔       │
│                                         │
│ 这是第二个段落                             │
└─────────────────────────────────────────┘
```

**ProseMirror 实现：**
- 顶层节点类型为 `compileParagraph`（自定义 Block Node）
- 节点内容 schema 允许 inline content + `hardBreak`
- 默认 Enter → 插入 `hardBreak`（段内换行）
- 连续三个 `hardBreak`（即光标上方有两个连续空行）→ 自动分裂为新的 `compileParagraph` 节点
- 视觉上段落间有明显间距（≥ 1.5em）

**编译触发规则：自动编译不编译光标所在段落。** 用户在段落内输入时不触发编译。光标离开段落后，若该段落为 `draft` 且非空，启动编译。详见"段落状态机"。

## 数据模型

### 文档结构 (`.yanshu` 文件)

```jsonc
{
  "version": 1,
  "title": "Q3运营复盘报告",
  "system_prompt": "这是一份给VP看的季度运营复盘...",
  "created_at": "2026-02-26T10:00:00Z",
  "updated_at": "2026-02-26T14:30:00Z",
  "paragraphs": [
    {
      "id": "p_a1b2c3",
      "source": "Q3客户投诉多了不少，主要是发货慢\n我们跟物流那边扯了半天",
      "compiled": "Q3客户投诉量较上季度有所上升，主要集中在物流时效方面。\n经与物流部门协调，已制定改进方案。",
      "alternatives": [],       // 按需生成，可为空（缓存）
      "status": "compiled",
      "instructions": [
        {
          "command": "把'有所上升'改成具体百分比，用23%",
          "timestamp": "2026-02-26T10:05:00Z"
        }
      ]
    }
  ]
}
```

注意：`source` 和 `compiled` 可包含换行符（`\n`），对应段落内的多行文本。

`alternatives` 是缓存字段：用户首次打开 hover 浮层时按需生成，编辑/重编译后清空。

### 配置文件

存储位置：Tauri `app_config_dir()`（macOS: `~/Library/Application Support/com.yanshu.app/config.json`）

```jsonc
{
  "ai": {
    "providers": [
      {
        "id": "default",
        "name": "OpenAI",
        "endpoint": "https://api.openai.com/v1",
        "api_key": "",           // 空则读环境变量 OPENAI_API_KEY
        "models": {
          "compile": "gpt-4o",          // 段落编译（流式纯文本）
          "alternatives": "gpt-4o-mini", // 风格生成（按需，非流式 JSON）
          "instruction": "gpt-4o"        // 指令修改（流式纯文本）
        }
      }
    ],
    "active_provider": "default"
  },
  "editor": {
    "auto_compile": true,          // 光标离开段落时自动编译
    "default_styles": ["正式", "简洁", "带数据感"]
  },
  "export": {
    "pdf_font": "思源宋体",
    "pdf_margin": "2cm"
  }
}
```

## 段落状态机

```
                      用户打字
                         │
                         ▼
                   ┌──────────┐
            ┌──────│  draft    │◀──── 新段落 / 三换行分裂
            │      └────┬─────┘         ▲
            │           │               │ 取消编译 / 编译失败
            │           │ 光标离开段落   │
            │           │ 且段落非空     │
            │           ▼               │
            │      ┌──────────┐─────────┘
            │      │ compiling │◀─────────────────────┐
            │      └────┬─────┘                       │
            │           │ AI 返回                      │
            │           ▼                              │
            │      ┌──────────┐                       │
            │      │ compiled  │───────┐              │
            │      └────┬─────┘       │              │
            │           │              │              │
            │     ┌─────┴─────┐       │              │
            │     ▼           ▼       │              │
            │  直接编辑    发指令      │              │
            │     │           │       │              │
            │     ▼           ▼       │              │
            │  ┌────────┐  重新编译───┘              │
            │  │ edited  │                            │
            │  └────┬───┘                             │
            │       │                                 │
            │       │ 编辑原文（需用户确认）            │
            │       └─────────────────────────────────┘
            │                                         │
            │  编辑原文 / 全局提示词变更                │
            └─────────────────────────────────────────┘
```

### 状态说明

| 状态 | 含义 | 显示 |
|------|------|------|
| `draft` | 用户正在输入口语 | 显示口语原文，浅色背景 |
| `compiling` | AI 正在编译 | ContentHole 被 CompileOverlay 覆盖遮挡（不可编辑），逐字显示流式结果 |
| `compiled` | 编译完成 | 显示书面语，正常样式 |
| `edited` | 用户手动修改了编译结果 | 显示修改后文本，带小标记 |
| `error` | 编译失败 | 显示原文 + 错误提示，可重试 |

### 编译触发规则（核心：光标离开触发）

**自动编译不编译光标所在段落。** 编译仅在光标离开段落后触发。

| 触发条件 | 影响范围 | 行为 |
|----------|---------|------|
| 光标离开 draft 段落（非空，非 IME 组合中） | 该段落 | draft → compiling |
| 编辑原文（非 edited 状态） | 当前段落 | 光标离开后 → compiling（用新 source） |
| 编辑原文（edited 状态） | 当前段落 | 弹出确认 → 确认后光标离开时 → compiling |
| 发送指令 | 当前段落 | 立即 → compiling（基于当前 compiled + 指令，无需等光标离开） |
| 全局提示词修改 | 所有非 draft、非聚焦段落 | 见"全篇重编译"交互 |
| 切换风格 | 当前段落 | 直接替换 compiled（从 alternatives 取） |
| 取消编译（Esc / 点击 CompileOverlay） | 当前段落 | compiling → draft，恢复原文 |
| 编译失败 | 当前段落 | compiling → error，显示原文 + 错误提示 |

**注意：** 指令修改和风格切换是用户的明确操作，立即执行，不受"光标离开"限制。自动编译（draft → compiling）才受此限制。

### 段落分裂与合并

段落以三个连续换行（两个空行）为边界自动分裂和合并。编辑器不阻止正常文本操作。

**分裂（三个连续换行）：**

用户在段落末尾连续按 Enter，当检测到三个连续 `hardBreak`（两个空行）时，自动从该位置分裂为两个段落。

| 原状态 | 结果状态 | source 处理 |
|--------|---------|------------|
| `draft` | 两个 `draft` | 各自继承拆分后的 content |
| `compiled` / `edited` | 两个 `draft` | 清空 source，ContentHole 内容作为新的 draft 文本 |

注意：compiled/edited 分裂后变为 `draft`（而非 `edited`），因为拆分后的文本不再是有效的编译结果，需要重新编译。这避免了"用户只是按了 Enter 拆段就触发保护确认"的问题。

**合并（Backspace 删除段落间分隔）：**

在段落开头按 Backspace，将当前段落内容合并到上一段末尾。

| 状态组合 | 结果状态 | source 处理 |
|---------|---------|------------|
| `draft` + `draft` | `draft` | 拼接 |
| 其他组合 | `draft` | 清空 source，合并后的 ContentHole 文本作为新 draft |

合并后统一变为 `draft`，简化逻辑，避免状态混合带来的复杂性。

**分裂/合并后：**
- 清空 `alternatives` 缓存和 `instructions` 历史
- 分裂时为新段落生成新 id 并在 Zustand store 创建条目
- 合并时删除被合并段落的 Zustand store 条目
- 光标离开后触发自动编译（遵循"不编译光标所在段落"规则）

## 编辑器设计

### 数据分层架构

运行时数据分为两层，避免 ProseMirror 状态膨胀：

```
┌────────────────────────────────────────────────────────────┐
│                    运行时数据架构                             │
│                                                             │
│  ProseMirror 层（轻量，支持 Undo/Redo）                      │
│  ┌──────────────────────────────────────────┐               │
│  │ Node Attrs: { id, status }               │               │
│  │ Node Content: 当前显示的文本               │               │
│  └──────────────────┬───────────────────────┘               │
│                     │ id                                     │
│                     ▼                                        │
│  Zustand Store 层（重数据，按 id 索引）                       │
│  ┌──────────────────────────────────────────┐               │
│  │ paragraphs[id]: {                        │               │
│  │   source: string,                        │               │
│  │   compiled: string,                      │               │
│  │   alternatives: Alternative[],           │               │
│  │   instructions: Instruction[]            │               │
│  │ }                                        │               │
│  └──────────────────────────────────────────┘               │
└────────────────────────────────────────────────────────────┘
```

**为什么不全放 Node Attrs：**
- ProseMirror 每个 transaction 都会序列化 attrs
- 100 段落 × 每段 5 个文本变体 + 指令历史 = 严重的性能问题
- 轻量 attrs（id + status）让 ProseMirror 操作保持高效
- NodeView 通过 `attrs.id` 从 Zustand store 读取重数据进行渲染

**ContentHole 是显示文本的唯一真相源：**
- 当前显示的文本始终以 ContentHole（ProseMirror 管理）为准
- Zustand store 中的 `compiled` 字段是参考副本，仅用于保存到文件
- 需要读取"当前段落文本"时（如风格生成输入、指令修改基础），一律从 ContentHole 读取
- 这保证了 Undo/Redo 的一致性：ProseMirror 撤销后 ContentHole 文本回滚，所有依赖当前文本的逻辑自动正确
- Zustand store 不需要跟踪 Undo/Redo，只在编译完成时更新 `compiled` 副本

### TipTap NodeView + Content Hole 架构

```
CompileParagraph NodeView (ReactNodeViewRenderer)
├── React 控制层
│   ├── ContentHole (data-node-view-content)
│   │   └── ProseMirror 管理的可编辑文本（可含 hardBreak 多行）
│   │       draft 时 = source 原文（多行）
│   │       compiled/edited 时 = compiled 文本（多行）
│   │
│   ├── CompileOverlay (compiling 时覆盖 ContentHole)
│   │   ├── 逐字显示流式编译结果
│   │   ├── 不写入 ProseMirror，不产生 undo 历史
│   │   └── [取消] 按钮 / 点击覆盖层取消
│   │
│   ├── ErrorIndicator (error 时显示)
│   │   └── 错误信息 + [重试] 按钮
│   │
│   ├── InstructionInput (聚焦段落时显示)
│   │   └── 自然语言指令输入框
│   │
│   └── HoverPanel (hover 时浮层，position: absolute)
│       ├── 原文查看/编辑
│       ├── 风格切换按钮组
│       └── 指令历史
│
├── Node Attrs（轻量）
│   ├── id: string         → 关联 Zustand store
│   └── status: ParagraphStatus
│
├── Node Content: 当前显示的文本 (ProseMirror 管理)
│
└── Zustand Store（通过 id 读取）
    ├── source: string
    ├── compiled: string
    ├── alternatives: Alternative[]
    └── instructions: Instruction[]

GlobalPrompt (顶部固定区域，非 TipTap 节点)
Toolbar (工具栏)
```

### 编译过程的三个阶段

```
阶段 1: draft（用户输入，光标在段落内）
  ContentHole = source 原文（可多行），ProseMirror 正常编辑
  段内 Enter → hardBreak；三连换行 → 分裂为新段落
  不触发编译（光标仍在本段落内）

  → 光标离开段落（点击其他段落 / Tab / 鼠标点击别处）
  → 检查：段落非空 且 非 IME 组合中 → 触发编译

阶段 2: compiling（AI 流式返回）
  CompileOverlay 覆盖 ContentHole（ContentHole 不可编辑，被遮挡）
  覆盖层逐字接收 token 显示
  不写入 ProseMirror，不产生 undo 历史
  用户可取消：Esc 键 / 点击覆盖层上的取消按钮

  注意：compiling 期间 ContentHole 被覆盖层完全遮挡，
  用户无法直接编辑该段落文本。取消仅通过 Esc / 取消按钮。

  取消 → 中止 AI 请求 → 移除覆盖层 → ContentHole 恢复可见（仍是 source）→ status 回到 draft
  失败 → 移除覆盖层 → ContentHole 恢复可见 → status 变为 error → 显示错误提示 + 重试按钮

阶段 3: compiled（流式完成，提交事务）
  ProseMirror Transaction（一个 undo step）:
    ① ContentHole 文本替换为 compiled
    ② attrs.status = "compiled"
  Zustand Store 更新（与事务同步）:
    ① store[id].source = 编译前 ContentHole 的原文
    ② store[id].compiled = compiled 文本（参考副本）
    ③ store[id].alternatives = []（清空缓存）
```

### Undo/Redo 一致性保证

**核心原则：ContentHole 是显示文本的唯一真相源。**

```
Ctrl+Z 撤销编译:
  ProseMirror 恢复: ContentHole → source 原文, status → draft
  Zustand store: 不回滚（source/compiled 值保留）
  → 正确：draft 状态下，所有 UI 读 ContentHole 文本，不读 store.compiled

Ctrl+Z 撤销指令修改（多步撤销场景）:
  ProseMirror 恢复: ContentHole → 指令修改前的文本, status → compiled
  Zustand store: compiled 仍是指令修改后的值（未回滚）
  → 正确：因为所有需要"当前文本"的逻辑都从 ContentHole 读取
  → 风格生成输入 = ContentHole 文本 ✓
  → 指令修改基础 = ContentHole 文本 ✓
  → 保存时 compiled = ContentHole 文本 ✓

关键规则:
  需要"当前段落文本"→ 读 ContentHole（ProseMirror 管理，支持 undo/redo）
  需要"原始口语"→ 读 store[id].source（不随 undo 变化，这是正确的）
  需要"指令历史"→ 读 store[id].instructions
  保存文件时 → compiled 字段从 ContentHole 读取，不从 store 读取
```

### 持久化逻辑

**保存（ProseMirror + Zustand → .yanshu 文件）：**

```
对每个段落:
  if status == "draft" or status == "error":
    file.source   = ContentHole.text    // 正在编辑的口语
    file.compiled  = ""
  if status in ["compiled", "edited"]:
    file.source   = store[id].source    // 编译前的口语
    file.compiled  = ContentHole.text   // 当前显示的文本（可能被用户编辑过）
  file.alternatives  = store[id].alternatives
  file.instructions  = store[id].instructions
  file.status        = attrs.status (error 保存为 draft)
```

**加载（.yanshu 文件 → ProseMirror + Zustand）：**

```
对每个段落:
  ProseMirror Node:
    ContentHole.text = (status == "draft") ? file.source : file.compiled
    attrs = { id: file.id, status: file.status }
  Zustand Store:
    store[id] = { source, compiled, alternatives, instructions }
```

注意：`edited` 状态下 ContentHole 的文本可能与 `store[id].compiled` 不同（用户手动改过）。保存时始终以 ContentHole 文本为准。

### 关键交互细节

**编译过渡动画**
- draft → compiling：ContentHole 淡出，CompileOverlay 淡入
- compiling 中：覆盖层逐字显示，底部细线进度条
- compiling → compiled：覆盖层淡出，ContentHole 淡入显示最终结果
- 编译发生在光标已离开的段落，不会打断用户当前输入

**取消编译**
- Esc 键：取消当前聚焦/悬停段落的编译
- 点击 CompileOverlay 上的 [取消] 按钮：取消该段落的编译
- 取消后：中止 AI 请求，移除覆盖层，ContentHole 恢复显示 source 原文，status 回到 draft
- 编译中 ContentHole 始终保留 source 文本（只是被覆盖层遮挡），取消后自然恢复
- **compiling 状态下 ContentHole 不可编辑**（覆盖层拦截所有输入），不存在"编辑取消编译"的路径

**编译失败**
- 网络错误、API 错误、超时等情况
- 移除覆盖层，ContentHole 恢复显示 source 原文
- 段落底部显示错误信息 + [重试] 按钮
- status 变为 `error`，保存时视为 `draft`
- 点击重试 → 重新触发编译

**Hover 浮层与指令输入框的互斥关系**

```
┌─────────────────────────────────────────────────────────┐
│  规则：Hover 浮层和指令输入框互斥，不同时显示            │
│                                                         │
│  光标在段落内（focused）:                                │
│    → 显示 InstructionInput（段落下方）                   │
│    → 不显示 HoverPanel（即使鼠标悬停）                   │
│    → 不触发自动编译                                      │
│                                                         │
│  光标不在段落内（unfocused）+ 鼠标悬停:                  │
│    → 显示 HoverPanel（浮层）                             │
│    → 不显示 InstructionInput                             │
│                                                         │
│  光标不在段落内 + 鼠标未悬停:                             │
│    → 两者都不显示                                        │
└─────────────────────────────────────────────────────────┘
```

点击浮层中的"编辑原文"区域 → 光标聚焦进该段落 → HoverPanel 关闭 → InstructionInput 出现。

**Hover 浮层**
```
┌──────────────────────────────────────────┐
│ 原文                                      │
│ ┌──────────────────────────────────────┐ │
│ │ Q3客户投诉多了不少，主要是发货慢，   │ │
│ │ 我们跟物流那边扯了半天...            │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ 风格 ● 正式  ○ 简洁  ○ 带数据感         │
│        (首次打开时按需生成)               │
│                                          │
│ 指令历史                                  │
│ • "把'有所上升'改成具体百分比，用23%"     │
└──────────────────────────────────────────┘
```

首次打开浮层时，若 `alternatives` 为空，自动调用风格生成 API。生成期间风格按钮显示 loading 状态。

**edited 状态下编辑原文的保护**
```
用户在浮层里修改 source
         │
    当前是 edited？── 否 ──▶ 直接重编译
         │
         是
         ▼
    ┌──────────────────────────────────┐
    │  ⚠ 你手动修改过这段的编译结果。     │
    │  重新编译将覆盖你的修改。           │
    │                                  │
    │  [重新编译]    [取消]             │
    └──────────────────────────────────┘
```

**指令输入框**
- 仅在段落获得焦点时显示，非所有段落始终可见
- 避免 30 个段落 = 30 个输入框的视觉噪音

**全篇重编译**
- 修改全局提示词后触发
- 若存在 `edited` 状态的段落，弹出一次性提示：
```
    ┌──────────────────────────────────────────┐
    │  有 N 个段落有手动修改。                    │
    │                                          │
    │  [全部重编译]  [跳过已修改]  [取消]        │
    └──────────────────────────────────────────┘
```
- 按段落顺序串行编译（跳过 draft 段落，根据用户选择跳过或包含 edited 段落）
- 每段编译完成后立即更新显示
- 显示进度：(3/12 段落已编译)
- 可随时取消

**多段落批量编译**
- 粘贴多段文本：按三换行分隔，每段创建为 `draft` 段落
- 光标落在最后一个粘贴的段落中，其余段落无光标
- 无光标的 `draft` 段落自动进入编译队列

**批量编译强制串行（修复上下文依赖）：**
```
粘贴 5 个段落，光标在 P5:
  P1 → 立即编译（无前文依赖）
  P2 → 等待 P1 完成（需要 P1 的 compiled 作为上下文）
  P3 → 等待 P2 完成
  P4 → 等待 P3 完成
  P5 → 光标在此，不自动编译（光标离开后进入队列末尾）
```

所有涉及多段落的编译场景（粘贴、全篇重编译）一律按段落顺序串行执行，确保每段编译时前文上下文已就绪。Rust 后端的并发 slot 仅用于不同文档或无序列依赖的独立操作，不用于同一文档的顺序编译。

- 排队中的段落显示队列等待指示（灰色脉冲动画，区别于编译中的逐字显示）
- 排队可取消：点击排队段落的取消按钮，将其从队列移除，status 保持 draft

## AI Prompt 设计

### 段落编译（流式纯文本）

```
System:
你是一个专业的中文书面语编译器。用户会给你一段口语化的文字，
你需要将其转换为适合正式文档的书面语。

文档上下文：{system_prompt}

要求：
- 保留原文的所有信息点，不增不减
- 语言正式、专业，但不过度官僚
- 与前文风格保持一致
- 直接输出编译后的文本，不要解释，不要包装

前文（已编译）：
{前文上下文，见下方截断策略}

User:
{当前段落的 source（可含换行，多行文本）}
```

输出：纯文本，流式传输。

**前文上下文截断策略：**

编译 prompt 中的"前文"不能无限增长，需要截断以避免 token 溢出：

```
截断规则（按优先级）：
1. 取当前段落之前、最近 N 个已编译段落的 compiled 文本（N 默认 = 5）
2. 拼接后总字符数不超过 2000 字（约 3000 token）
3. 若超限，从最早的段落开始裁剪，保留最近的段落
4. 若单个段落超限，截取其末尾部分

示例（编译第 8 段）：
  上下文 = P7.compiled + P6.compiled + P5.compiled + P4.compiled + P3.compiled
  若总字符 > 2000：丢弃 P3，保留 P4-P7
```

N 和字符上限可在配置中调整（高级设置，默认不暴露给用户）。

### 风格替代方案生成（按需，非流式 JSON）

```
System:
你是一个文档风格转换助手。给定一段已编译的书面语文本，
请用不同风格重写这段文本。

文档上下文：{system_prompt}

要求：
- 保留原文的所有信息点
- 每种风格特点鲜明
- 输出 JSON 数组

User:
原文：{当前段落的 compiled}

请用以下风格各重写一遍：{styles 列表，如 "简洁", "带数据感"}

输出格式：
[
  {"style": "简洁", "text": "..."},
  {"style": "带数据感", "text": "..."}
]
```

使用轻量模型（如 gpt-4o-mini），非流式调用。仅在用户首次打开 hover 浮层时触发。

### 指令修改（流式纯文本）

```
System:
你是一个文档编辑助手。用户会给你一段书面语文本和一条修改指令，
请按指令修改文本。

文档上下文：{system_prompt}

User:
当前文本：{当前 compiled}
修改指令：{用户的指令}

请直接输出修改后的文本，不要解释。
```

输出：纯文本，流式传输。

## 文件管理

### 项目结构（用户视角）

```
我的文档/
├── Q3运营复盘.yanshu        ← 工程文件
├── 项目方案-新零售.yanshu
└── 周报/
    ├── 2026-W09.yanshu
    └── 2026-W08.yanshu
```

### 文件操作

| 操作 | 行为 |
|------|------|
| 打开 `.yanshu` | 加载工程文件，恢复所有段落状态（见加载逻辑） |
| 保存 | 序列化 ProseMirror + Zustand 到 `.yanshu`（见保存逻辑） |
| 导出 Markdown | 只导出 compiled 文本，拼成标准 .md |
| 导出 PDF | compiled 文本排版为 PDF |
| 新建文档 | 创建空 `.yanshu`，弹出全局提示词输入 |

## UI 布局

```
┌─────────────────────────────────────────────────────────┐
│  ◀ ▶  Q3运营复盘报告              [导出 ▾] [设置 ⚙]    │
├──────────┬──────────────────────────────────────────────┤
│          │                                              │
│ 📁 侧边栏 │  🎯 文档用途                                │
│          │  ┌────────────────────────────────────────┐  │
│ 我的文档  │  │ 给VP看的季度运营复盘报告...            │  │
│ ├ Q3复盘  │  └────────────────────────────────────────┘  │
│ ├ 方案    │                                              │
│ └ 周报/   │  ──────────────────────────────────────────  │
│   ├ W09  │                                              │
│   └ W08  │  Q3客户投诉量较上季度有所上升，主要集中在    │
│          │  物流时效方面。经与物流部门协调，已完成供应    │
│          │  商切换，目前投诉率已恢复正常水平。            │
│          │                                     ← 聚焦段 │
│          │  ┌ 指令 ──────────────────────── ⏎ ┐        │
│          │  │                                  │        │
│          │  └──────────────────────────────────┘        │
│          │                                              │
│          │  在成本控制方面，本季度通过优化采购流程，      │
│          │  实现了整体运营成本8%的缩减。                  │
│          │                                              │
│          │  下个季度打算重点搞一下客服体系，现在客服太█  │
│          │                                              │
│          │                ⏳ 编译中...  [取消]            │
│          │                                              │
├──────────┴──────────────────────────────────────────────┤
│  字数: 1,234  │  段落: 8  │  已编译: 7/8  │  gpt-4o    │
└─────────────────────────────────────────────────────────┘
```

注：指令输入框仅在聚焦段落下方显示，非聚焦段落不显示。

### 设置页面

```
┌─────────────────────────────────────────────┐
│  设置                                        │
├─────────────────────────────────────────────┤
│                                             │
│  AI 服务                                     │
│  ┌─────────────────────────────────────┐    │
│  │ 服务商    [OpenAI          ▾]       │    │
│  │ API 端点  [https://api.openai.com/v1│    │
│  │ API Key   [sk-•••••••••••••••      ]│    │
│  │           未填写则使用环境变量         │    │
│  │                                     │    │
│  │ 模型配置                             │    │
│  │ 段落编译  [gpt-4o            ▾]     │    │
│  │ 风格生成  [gpt-4o-mini       ▾]     │    │
│  │ 指令修改  [gpt-4o            ▾]     │    │
│  └─────────────────────────────────────┘    │
│                                             │
│  编辑器                                      │
│  ┌─────────────────────────────────────┐    │
│  │ 自动编译      [✓] (光标离开后触发)    │    │
│  │ 自动保存      [✓]                   │    │
│  │ 默认风格选项  [正式, 简洁, 带数据感]  │    │
│  └─────────────────────────────────────┘    │
│                                             │
│  导出                                        │
│  ┌─────────────────────────────────────┐    │
│  │ PDF 字体    [思源宋体        ▾]     │    │
│  │ PDF 页边距  [2] cm                  │    │
│  └─────────────────────────────────────┘    │
│                                             │
└─────────────────────────────────────────────┘
```

## 关键技术决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 桌面框架 | Tauri v2 | 轻量（~5MB vs Electron ~150MB），Rust 后端安全 |
| 前端框架 | React + TypeScript | 生态成熟，TipTap 原生支持 |
| 编辑器引擎 | TipTap (ProseMirror) | Extension 机制适合自定义段落行为 |
| 编辑器架构 | NodeView + Content Hole | ProseMirror 管理文本编辑，React 管理 UI 组件，互不干扰 |
| 数据分层 | 轻量 Attrs + Zustand Store | ProseMirror 只存 id/status，重数据在 Zustand，避免 transaction 性能瓶颈 |
| 样式方案 | Tailwind CSS | 快速开发，一致的设计系统 |
| 状态管理 | Zustand | 轻量，适合中等复杂度，兼作段落重数据存储 |
| 文件格式 | 单文件 JSON (.yanshu) | 简单，便于管理，一个文件一个文档 |
| AI 编译输出 | 流式纯文本 | 可逐字显示，不被 JSON 结构阻塞 |
| AI 风格生成 | 按需非流式 JSON | 仅在用户需要时调用，节省 API 成本 |
| AI 通信 | Rust 端 HTTP + Tauri Event 流式推送 | 保护 API Key，支持 streaming |
| 并发编译 | Rust 端队列，最多 3 并发 | 平衡响应速度与 API 限流 |
| 配置存储 | Tauri `app_config_dir()` | 遵循各平台原生惯例 |
| PDF 导出 | Rust 端 typst 或前端 print-to-pdf | typst 排版质量高，可控 |
| Markdown 导出 | 前端拼接 compiled 文本 | 简单直接 |
