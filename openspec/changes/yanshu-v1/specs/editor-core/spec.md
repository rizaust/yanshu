# 编辑器核心 (Editor Core)

## 概述

基于 TipTap 的富文本编辑器，核心能力是将每个段落作为独立的"编译单元"管理。采用 NodeView + Content Hole 架构，ProseMirror 管理文本编辑（轻量 attrs: id + status），React 管理 UI 组件，段落重数据存储在 Zustand store 中。

**段落模型：** 段落以三个连续换行（两个空行）为边界分隔，段落内可包含多行文本。单个 Enter 在段落内创建换行（hardBreak），三连换行自动分裂为新段落。

**ContentHole 是显示文本的唯一真相源。** 所有需要"当前段落文本"的逻辑（风格生成、指令修改、保存等）一律从 ContentHole 读取，不依赖 Zustand store 的 compiled 字段。这保证了 Undo/Redo 的一致性。

## 功能需求

### 段落输入

- 用户在编辑器中自由输入口语文本
- Enter 键在段落内创建换行（hardBreak），段落内可以有多行
- 三个连续换行（两个空行）自动分裂为新段落
- 支持基本文本操作：撤销/重做、复制/粘贴
- 段落间可拖拽排序
- 粘贴含文本：按三连换行拆分为多个 `draft` 段落，段落内换行保留为 hardBreak

### 自动编译（光标离开触发）

- **自动编译不编译光标所在段落**
- 光标离开某个 `draft` 段落后，若该段落非空且非 IME 组合输入中，自动触发编译
- 编译前置条件：段落为 `draft` 状态、非空、光标已离开
- 编译期间：CompileOverlay 覆盖 ContentHole（不可编辑），逐字显示流式结果
- 编译完成后：单个 ProseMirror 事务提交（替换文本 + 更新 status），同步更新 Zustand store
- 编译上下文包含：全局提示词 + 前文已编译段落（截断，最多 5 段 / 2000 字）+ 当前口语原文
- 风格替代方案不在编译时生成，而是按需生成（见 Hover 浮层）

### 取消编译

- Esc 键：取消当前悬停/聚焦段落的编译
- 点击 CompileOverlay 上的 [取消] 按钮：取消该段落的编译
- 取消行为：中止 AI 请求 → 移除覆盖层 → ContentHole 恢复可见（仍是 source 原文）→ status 回到 `draft`
- 编译中 ContentHole 始终保留 source 文本（只是被覆盖层遮挡），取消后自然恢复
- **compiling 状态下 ContentHole 不可编辑**（覆盖层拦截输入），取消只能通过 Esc / 取消按钮

### 编译失败处理

- 网络错误、API 错误、超时等情况
- 移除覆盖层，ContentHole 恢复显示 source 原文
- 段落底部显示错误信息 + [重试] 按钮
- status 变为 `error`
- 点击重试 → 重新触发编译
- 保存到文件时 `error` 视为 `draft`

### 编译与 Undo/Redo

- 编译完成作为单个 ProseMirror 事务提交（原子操作）
- Ctrl+Z 撤销编译 → ProseMirror 恢复原文文本 + draft 状态
- Zustand store 中的 source/compiled 值不随 undo 回滚，但这不影响正确性：
  - **所有需要"当前文本"的逻辑都从 ContentHole 读取**，而非 Zustand store
  - store.compiled 仅作为参考副本，保存时从 ContentHole 读取
  - 多步撤销（如先编译再发指令再撤销两次）也安全，因为 ContentHole 被 ProseMirror 正确管理
- 编译中（流式阶段）CompileOverlay 的逐字显示不写入 ProseMirror，不产生 undo 历史
- 手动编辑 compiled 文本产生正常的 undo 历史

### Hover 浮层（仅非聚焦段落）

- **Hover 浮层与指令输入框互斥：**
  - 光标在段落内（focused）→ 显示指令输入框，不显示 Hover 浮层
  - 光标不在段落内 + 鼠标悬停 → 显示 Hover 浮层，不显示指令输入框
- 仅对已编译/已编辑段落显示（draft 段落不显示）
- 浮层内容：
  - 口语原文（可编辑，读取自 Zustand store[id].source）
  - 风格切换按钮组（正式/简洁/带数据感等）
  - 指令历史列表（读取自 Zustand store[id].instructions）
- 首次打开浮层时，若 `alternatives` 为空，按需触发风格生成（使用轻量模型）
- 生成期间风格按钮显示 loading 状态
- 编辑原文后：
  - 若当前状态为 `edited`，弹出确认提示（"重新编译将覆盖你的手动修改"）
  - 用户确认后，光标离开时触发重新编译
  - 若当前状态为 `compiled`，光标离开后自动触发重新编译
- 点击浮层中的"编辑原文"区域 → 光标聚焦进该段落 → HoverPanel 关闭 → InstructionInput 出现
- 切换风格直接替换 compiled 文本（ContentHole 文本 + store 数据同步更新）

### 段落指令框（仅聚焦段落）

- 仅在段落获得焦点时显示指令输入框，与 Hover 浮层互斥
- 用户输入自然语言指令，回车发送
- 指令修改立即触发（无需等光标离开，因为这是用户的明确操作）
- AI 基于 ContentHole 当前文本（即用户可能编辑过的版本）+ 指令进行修改（流式返回纯文本）
- 修改完成后清空 alternatives 缓存
- 指令记录保存在 Zustand store[id].instructions 中

### 直接编辑

- 编译后的文本可直接光标点击编辑
- 手动编辑后段落 status 变为 `edited`
- 后续指令或风格切换基于 ContentHole 当前文本（即手动编辑后的版本）

### 段落分裂与合并

编辑器不阻止任何正常的文本编辑操作。元数据在结构变化时优雅降级。

**分裂（三个连续换行）：**

用户连续 Enter 产生三个 hardBreak（两个空行）时，自动从该位置分裂为新段落。

| 原状态 | 结果状态 | source 处理 |
|--------|---------|------------|
| `draft` | 两个 `draft` | 各自继承拆分后的 content |
| `compiled` / `edited` | 两个 `draft` | 清空 source，ContentHole 内容作为新 draft 文本 |

注意：compiled/edited 分裂后变为 `draft`（而非 `edited`），因为拆分后的文本不再是有效的编译结果。光标离开后自动触发重新编译。

**合并（Backspace 删除段落间分隔）：**

在段落开头按 Backspace，将当前段落内容合并到上一段末尾。

| 状态组合 | 结果状态 | source 处理 |
|---------|---------|------------|
| `draft` + `draft` | `draft` | 拼接 |
| 其他组合 | `draft` | 清空 source，合并后 ContentHole 文本作为新 draft |

分裂/合并后：
- 清空相关段落的 `alternatives` 缓存和 `instructions` 历史
- 分裂时为新段落生成新 id 并在 Zustand store 中创建对应条目
- 合并时删除被合并段落的 Zustand store 条目
- 光标离开后自动触发编译（遵循"不编译光标所在段落"规则）

### 全局提示词

- 编辑器顶部固定区域，输入文档用途描述
- 修改后触发全篇重编译
- 若存在 `edited` 段落，弹出一次性提示：[全部重编译] [跳过已修改] [取消]
- **按段落顺序串行编译**（保证上下文连贯），跳过 draft 段落和光标所在段落
- 显示重编译进度 (n/total)
- 支持随时取消

## 非功能需求

- 编辑器响应流畅，输入无延迟
- 编译不阻塞输入（光标所在段落可正常编辑，编译发生在其他段落）
- 支持大文档（100+ 段落）
- 自动保存（debounce 2 秒，编辑/编译操作后触发）
- IME 输入法全程兼容（中文、日文等）
