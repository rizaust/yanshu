# 言述 v1 — 任务列表

## Phase 1: 项目脚手架

- [x] **T1: 初始化 Tauri v2 + React + TypeScript 项目**

  - 使用 `create-tauri-app` 创建项目
  - 配置 TypeScript strict mode
  - 安装核心依赖：TipTap、Zustand、Tailwind CSS
  - 验证 dev server + Tauri 窗口正常运行
- [x] **T2: 项目结构搭建**

  - 建立前端目录结构：`src/components/`, `src/stores/`, `src/services/`, `src/types/`
  - 建立 Rust 后端目录结构：`src-tauri/src/` 下的模块划分
  - 配置 Tailwind CSS
  - 配置路径别名 (`@/`)

## Phase 2: 核心数据层

- [x] **T3: 定义 TypeScript 类型系统**

  - `Document`, `Paragraph`, `ParagraphStatus`（含 `error` 状态）, `Alternative`, `Instruction` 类型
  - `AppConfig`, `AIProvider`, `ModelConfig` 配置类型
  - `.yanshu` 文件格式类型（source/compiled 可含换行符）
  - ProseMirror Node Attrs 类型（轻量：id + status）
  - Zustand Store 段落数据类型（source, compiled 副本, alternatives, instructions）
- [x] **T4: 实现 Zustand 状态管理**

  - `useParagraphStore`: 段落重数据存储（source, compiled 参考副本, alternatives, instructions），按 id 索引
  - `useDocumentStore`: 文档级状态（title, system_prompt, 段落 id 列表）
  - `useConfigStore`: 应用配置
  - `useUIStore`: UI 状态（侧边栏开关、当前聚焦段落等）
  - 注意：compiled 字段为参考副本，所有需要"当前文本"的逻辑从 ContentHole 读取
- [x] **T5: 实现 Rust 端文件读写**

  - Tauri command: `read_document`, `save_document`
  - `.yanshu` 文件的序列化/反序列化
  - 保存逻辑：从 ContentHole 读取显示文本（唯一真相源）+ Zustand store → .yanshu
  - 加载逻辑：.yanshu → ProseMirror nodes + Zustand store
  - 自动保存机制（debounce 2 秒，前端触发，Rust 端写入）
  - 文件夹扫描（用于侧边栏目录树）

## Phase 3: 编辑器核心

- [x] **T6: 实现 TipTap 基础编辑器**

  - 基础编辑器实例挂载
  - 自定义 `CompileParagraph` Node 类型（NodeView + Content Hole 架构）
  - Node 内容 schema 允许 inline content + hardBreak（段落内多行）
  - Node Attrs 仅含 id + status（轻量）
  - 段落的 NodeView React 组件骨架（ContentHole + 占位 UI 区域）
  - 默认 Enter → hardBreak（段内换行）
  - 三连换行检测 → 自动分裂为新段落
- [x] **T7: 实现段落状态机与编译触发（光标离开触发）**

  - **光标离开检测**：监听段落 blur / 光标移出事件，触发 draft 段落编译
  - 编译前置条件：段落为 draft、非空、光标已离开、非 IME 组合中
  - 段落状态流转：draft → compiling → compiled → edited → error
  - CompileOverlay 覆盖层：compiling 时覆盖遮挡 ContentHole（不可编辑），逐字显示流式结果
  - 编译完成：单个 ProseMirror 事务提交（替换文本 + 更新 status），同步 Zustand store（compiled 为参考副本）
  - 取消编译：Esc 键 / 点击覆盖层取消按钮 → 中止请求 → 恢复 draft
  - 编译失败：显示错误信息 + 重试按钮，status → error
  - 编译过渡动画（ContentHole 淡出 → 覆盖层淡入 → 完成后覆盖层淡出 → ContentHole 淡入）
- [x] **T8: 实现 Hover 浮层（与指令框互斥）**

  - 仅在鼠标悬停 **非聚焦** 的已编译段落时显示
  - 光标在段落内（focused）→ 不显示 Hover 浮层
  - 浮层内容：原文查看/编辑（读 Zustand store）、风格切换按钮组、指令历史
  - 首次打开浮层时按需触发 alternatives 生成（调用轻量模型），loading 状态
  - 编辑原文 + edited 状态 → 弹出确认提示（"重新编译将覆盖你的手动修改"）
  - 风格切换替换 ContentHole 文本 + 更新 store
  - 点击"编辑原文"→ 光标聚焦进段落 → HoverPanel 关闭 → InstructionInput 出现
- [x] **T9: 实现段落指令框（与 Hover 互斥）**

  - 仅在段落获得焦点时显示输入框，与 Hover 浮层互斥
  - 回车发送指令（立即触发，无需等光标离开）
  - 指令基于 ContentHole 当前文本（含用户手动编辑），流式返回纯文本
  - 完成后清空 alternatives 缓存
  - 指令记录保存到 Zustand store
- [x] **T10: 实现段落分裂与合并（三换行模型）**

  - 三连换行检测（三个连续 hardBreak）→ 分裂为新段落
  - Backspace 在段落开头 → 与上一段合并
  - 分裂：draft → 两个 draft；compiled/edited → 两个 draft（source 清空，需重新编译）
  - 合并：draft+draft → draft（拼接）；其他组合 → draft（source 清空）
  - 分裂/合并后清空 alternatives 和 instructions
  - 分裂时创建新 Zustand store 条目；合并时删除被合并条目

## Phase 4: AI 编译引擎

- [x] **T11: 实现 Rust 端 AI Proxy**

  - HTTP client 调用 ChatCompletion API
  - 支持流式响应 (SSE)
  - 通过 Tauri Event 将流式 token 推送给前端
  - **同一文档内批量编译强制串行**（粘贴多段、全篇重编译），确保上下文正确
  - 并发 slot（默认 3 个）仅用于不同文档的并行操作
  - 请求取消、超时（30s）、重试（最多 2 次）机制
  - API Key 管理（配置文件 / 环境变量 fallback）
  - 失败后通过 Tauri Event 通知前端（错误类型 + 错误信息）
- [x] **T12: 实现编译 Prompt 与前端对接**

  - 段落编译 prompt 构建（system_prompt + 前文截断上下文 + source）→ 流式纯文本
  - **前文上下文截断**：最近 5 段已编译段落，总字符上限 2000 字，超限从最早段落裁剪
  - 指令修改 prompt 构建（ContentHole 当前文本 + 指令 + system_prompt）→ 流式纯文本
  - 风格生成 prompt 构建（ContentHole 当前文本 + styles + system_prompt）→ 非流式 JSON
  - 前端：流式编译/指令 → CompileOverlay 逐字显示 → 完成后提交事务
  - 前端：风格生成 → 解析 JSON → 写入 Zustand store
- [x] **T13: 实现全篇重编译**

  - 全局提示词修改检测
  - 检测 edited 段落 → 弹出处理策略提示（全部重编译 / 跳过已修改 / 取消）
  - **按段落顺序串行编译**（跳过 draft 段落和光标所在段落，根据选择处理 edited）
  - 进度显示 (n/total)
  - 中途取消支持

## Phase 5: 文件管理与侧边栏

- [x] **T14: 实现侧边栏文件浏览器**

  - 文件夹树形组件
  - 过滤只显示 `.yanshu` 文件和文件夹
  - 点击切换文档
  - 右键菜单：新建文件、新建文件夹、重命名、删除
- [x] **T15: 实现文件操作**

  - 新建文档（全局提示词引导弹窗）
  - 打开文件夹作为项目
  - Ctrl+S 保存（从 ContentHole 读取显示文本 + Zustand → .yanshu）
  - 另存为
  - 最近文件记录与启动页

## Phase 6: 导出

- [x] **T16: 实现 Markdown 导出**

  - 遍历段落，拼接 ContentHole 文本（compiled/edited 状态）
  - draft 段落以原文导出（标注为未编译）
  - 标题作为一级标题
  - 保存为 `.md` 文件
- [x] **T17: 实现 PDF 导出**

  - Rust 端使用 typst 排版引擎
  - 支持中文字体
  - 可配置页边距
  - 导出为 `.pdf` 文件

## Phase 7: 设置与收尾

- [x] **T18: 实现设置页面**

  - AI 服务配置表单（端点、Key、模型选择）
  - "测试连接"功能
  - 编辑器设置（自动编译开关、风格选项）
  - 导出设置
  - 配置持久化到 Tauri `app_config_dir()` 下的 `config.json`
- [x] **T19: UI 打磨与动画**

  - CompileOverlay 编译过渡动画（淡入淡出）
  - 排队等待指示动画（灰色脉冲，区别于编译中逐字显示）
  - 错误状态 UI（错误信息 + 重试按钮）
  - 全局色调、字体、间距统一
  - 空状态、加载状态的 UI
  - 底部状态栏（字数、段落数、编译进度、当前模型）
  - 响应式布局与窗口最小尺寸
- [x] **T20: 快捷键与交互细节**

  - Ctrl+S 保存
  - Ctrl+E 导出菜单
  - Ctrl+, 打开设置
  - Ctrl+N 新建文档
  - Esc 取消编译 / 关闭浮层/弹窗
  - 编辑器自动聚焦
