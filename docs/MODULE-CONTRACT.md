# 门电路工坊（luoji）模块契约

基线：`cd02536`。目标：保核优化 + 前端重写，新增「逻辑时间轴波形」「真值表实时高亮」「移动端连线与分析面板」。
本文件是并行开发的唯一接口约定；与本文件冲突时以本文件为准，需要变更请先找主控改契约，不要自行改对方目录。

## 1. 目录隔离（硬性）

| 负责方 | 允许修改 | 禁止修改 |
| --- | --- | --- |
| 核心与测试（Codex） | `js/core/waveform.js`、`js/core/truthTable.js`、`js/core/verifyReport.js`、`tests/**` | `index.html`、`style.css`、`css/**`、`js/ui/**`、`js/app.js`、`js/editor.js`、`js/sim.js`、`js/levels.js`、`js/core/sim.js`、`js/core/levels.js`、`README.md` |
| 前端（Antigravity） | `index.html`、`style.css`、`css/**`、`js/ui/**`、`js/app.js`、`js/editor.js` | `js/core/**`、`tests/**`、`js/sim.js`、`js/levels.js`、`README.md`、`docs/**` |
| 文案收口（CodeBuddy，联调全绿后） | `js/ui/copy.js`、`docs/SHORTCUTS.md`、`README.md`、`docs/screenshots/**` | 其他一切逻辑代码 |
| 主控 | 契约、联调修复分派、发布 | — |

`js/core/sim.js`、`js/core/levels.js` 是原 `js/sim.js`、`js/levels.js` 的原样副本，任何一方都不得修改。
`js/sim.js`、`js/levels.js` 是主控写好的兼容薄壳（Node `require` 转发到 `js/core/`），任何一方都不得修改。

禁止写入任何密码、token、邮箱或 `/workspace/` 之类的本机绝对路径；禁止引入远程依赖、构建步骤或框架（保持原生 HTML/CSS/JS + Canvas，直接静态托管）。

## 2. 脚本加载顺序（index.html）

```html
<link rel="stylesheet" href="style.css">
<script defer src="js/core/sim.js"></script>
<script defer src="js/core/levels.js"></script>
<script defer src="js/core/waveform.js"></script>
<script defer src="js/core/truthTable.js"></script>
<script defer src="js/core/verifyReport.js"></script>
<script defer src="js/sim.js"></script>
<script defer src="js/levels.js"></script>
<!-- 前端：js/ui/*.js，按依赖顺序排列 -->
<script defer src="js/editor.js"></script>
<script defer src="js/app.js"></script>
```

- `tests/app.test.js` 在 vm 中**严格按 `index.html` 里 `<script src="js/...">` 的出现顺序**加载脚本（文件不存在则跳过）。因此前端新增的 `js/ui/*.js` 必须写进 `index.html`，并排在 `js/editor.js` 之前；`js/editor.js`、`js/app.js` 保持最后两个且文件名不变。
- `style.css` 是 `@import` 入口。骨架阶段引入原版 `css/legacy.css`；前端重写后按 `css/tokens.css → css/base.css → css/home.css → css/editor.css → css/panels.css → css/analysis.css → css/responsive.css` 顺序引入，并删除对 `css/legacy.css` 的引用（文件本身可删）。

## 3. 全局对象

- `window.LogicSim`：仿真内核（原样），导出 `TYPES, SOURCE, spec, validate, flatten, Simulator, verify, gateCount, packageCircuit, clone`。
- `window.LogicLevels`：关卡数据（原样），导出 `levels, chapters, getLevel, starter, Builder, vectors`。
- `window.LogicCore`：新增核心模块的命名空间，由下面三个文件挂载：
  - `js/core/waveform.js` → `LogicCore.createTrace`
  - `js/core/truthTable.js` → `LogicCore.buildTruthTable`、`LogicCore.locateActiveRow`、`LogicCore.buildLevelTable`
  - `js/core/verifyReport.js` → `LogicCore.runLevelCheck`、`LogicCore.summarize`
- 三个新模块均为 UMD、零依赖：Node 中 `require('./js/core/xxx.js')` 可用；Node 环境下通过 `require('./sim.js')`（同目录，即 `js/core/sim.js`）和 `require('./levels.js')` 取引擎与关卡。浏览器环境下使用 `root.LogicSim`、`root.LogicLevels`。
- 前端调用新核心模块前要做存在性判断以外的容错没有必要，但**不得修改核心模块返回的对象**（需要时先 clone）。

## 4. 核心模块接口

通用约定：所有返回值都是可 JSON 序列化的纯数据（不含函数、Map、类实例）；不抛出面向用户的异常时，用 `error` 字段返回中文说明；输入电路先经 `LogicSim.validate`，非法电路返回 `error`。

### 4.1 `waveform.js`

```ts
createTrace(circuit, options?: { signals?: SignalRef[], maxFrames?: number /* 默认 512 */ }): Trace
type SignalRef = string | { part: string, pin?: number }   // 字符串等价于 { part: id, pin: 0 }
```

- 默认信号顺序：输入（开关/按钮，按电路 parts 顺序）→ 时钟 → 输出（指示灯；数码管按 7 段展开为 `{part, pin}`）。
- `signals` 显式给出时按给定顺序追踪，可包含任意内部元件（内部节点）；超过 **16 路**时只保留前 16 路，并在 `trace.truncated = true` 标记。
- `Trace` 方法：
  - `signals(): SignalInfo[]`，`SignalInfo = { key, part, pin, label, kind }`，`kind ∈ 'input'|'clock'|'button'|'output'|'internal'`，`key = part + (pin ? ':' + pin : '')`。
  - `setSignals(signals)`：更换追踪信号（最多 16 路），保留已有时间轴，按新信号重新采样已记录时刻的值（若无法回溯，则从当前时刻起记录新信号并保留时间轴）。
  - `record(sim, event?)`：在当前 `sim.time` 采样一帧。`event` 可选：`{ type: 'input'|'clock'|'step'|'settle'|'init', label?: string }`。同一时刻重复采样时覆盖该时刻最后一帧（用于输入变化瞬间）。
  - `captureSettle(sim, event?)`：先在调用时记录一帧（输入刚变化、尚未传播），然后循环调用 `sim.step()` 直到稳定或振荡，**每个事件时刻记录一帧**，从而体现门传播延迟与毛刺；返回 `{ stable, oscillating, delay, time, frames }`（与 `sim.settle()` 语义一致，但会推进同一个 sim）。若开始时已稳定，也至少记录当前帧。
  - `frames(): Frame[]`，`Frame = { t, values: number[], event?: string, label?: string, oscillating?: boolean }`，`values` 与 `signals()` 一一对应，取 0/1。超过 `maxFrames` 丢弃最早的帧。
  - `valueAt(t): number[]`：返回时刻 `t` 时各信号的值（取 `t' <= t` 的最后一帧；早于首帧时取首帧）。供游标查看。
  - `range(): { start, end }`：时间轴范围。
  - `oscillating(): boolean`：最近一次 `captureSettle` 是否检测到振荡。
  - `clear()`：清空帧，保留信号设置。
  - `toJSON()`：`{ signals, frames, range, oscillating }`。
- 读取信号值：对顶层元件 id 使用 `sim.read(part, pin)`；若需要内部节点值，以 `sim.read` 能读到的暴露端口为准（自定义芯片内部不展开为可选信号，芯片本身的输出引脚可选）。

### 4.2 `truthTable.js`

```ts
buildTruthTable(circuit, options?: { maxInputs?: number /* 默认 8 */ }): TruthTable
locateActiveRow(table, currentInputs: Record<string, 0|1>): number   // 找不到返回 -1
buildLevelTable(level, verifyResult?, currentInputs?, options?: { step?: number }): LevelTable
```

- `buildTruthTable` 返回：
  ```ts
  {
    inputs: string[],                 // 开关/按钮/时钟 id，按 parts 顺序
    outputs: { id, part, pin, label }[], // 指示灯与数码管各段
    rows: { index, inputs: Record<string,0|1>, outputs: Record<string,0|1>, stable: boolean }[],
    sequential: boolean,              // 含时钟或反馈回路时为 true，此时 rows 为空
    error: string,                    // 正常为 ''
    code: '' | 'too-many-inputs' | 'sequential' | 'invalid-circuit',
    activeRow: number                 // 传入 options.currentInputs 时给出，否则 -1
  }
  ```
  输入数量 > `maxInputs` 时 `code = 'too-many-inputs'`、`rows = []`。半加器（2 输入）应得到 4 行。
- `locateActiveRow`：按 `table.inputs` 比对 `currentInputs`，全部相等的行号；`table.rows` 为空返回 -1。
- `buildLevelTable(level, verifyResult?, currentInputs?, options?)`：
  - 组合关：`mode = 'combinational'`，`rows` 来自 `level.tests`，每行 `{ index, inputs, expected, actual: Record|null, pass: boolean|null, active: boolean }`。`verifyResult` 为 `LogicSim.verify` 的结果时，把其 `rows[i].actual / pass` 对齐填入（按顺序对齐）；`currentInputs` 给出时用输入值匹配设置 `active`，并给出 `activeRow`。
  - 时序关：`mode = 'sequential'`，`steps` 为 `level.tests` 序列，每步 `{ index, label, inputs, expected, actual, pass, active }`；`options.step` 指定当前步（默认：若给了 `verifyResult`，取第一个失败步，否则取最后一步或 0），`activeStep` 为当前步序号。
  - 另有 `inputs`、`outputs`、`passed: number`、`failed: number`、`total: number`。
  - `rows[i]` / `steps[i]` 的 `inputs` 可直接用于「点击某行把电路输入切换为该行」。

### 4.3 `verifyReport.js`

```ts
runLevelCheck(circuit, level): VerifyResult      // 等价于 LogicSim.verify(circuit, level)，但绝不修改入参
summarize(result, level): {
  pass, stars, gates, delay,
  budget: { gates, delay },
  total, passed, failed,
  firstFailure: null | { index, label, inputs, expected, actual },
  headline: string,      // 如「通过 · 3 星」「还有 2 组输出不一致」
  details: string[],     // 面向玩家的中文说明，逐条
  starHints: string[]    // 未拿到的星的原因，如「门数 5 > 目标 4」
}
```
`runLevelCheck` 的 `pass / stars / rows / error` 必须与 `LogicSim.verify` 完全一致（24 关参考解与若干错误解都要一致）。

## 5. UI 兼容性约定（前端必须遵守）

1. **`window.__game`** 保留全部现有方法与别名，签名与返回格式不变：
   `version, levels, getLevels, loadLevel, loadReference, openSandbox, home, getState, addPart, placePart, addWire, placeChip, wire, toggle, setInput, select, deleteSelection, undo, redo, runTest, getCircuit, setCircuit, tick, step, save, load, listDesigns, exportJSON, importJSON, packageChip, saveSandbox, loadSandbox, exportSandbox, importSandbox, sandbox{save,load,exportJSON,importJSON,packageChip,listDesigns}, getTruthTable, getWaveform, getChips, setMuted, getProgress, showPrinciple, showHints, openHelp`。
   - `getTruthTable()` 旧格式不变：`{ inputs, outputs: string[], rows: [{ inputs, expected, stable }], sequential }` 或 `{ error, ... }`。
   - `getWaveform()` 旧格式不变：`[{ time, values: { [partId]: number[] } }]`，保留最近 64 次交互。
   - 新增 `getTruthTableV2()`（返回 `LogicCore.buildTruthTable` 结果并带 `activeRow`）与 `getWaveformV2()`（返回当前 `Trace.toJSON()`）。
   - 新增可选调试钩子：`getAnalysisState()` → `{ open: boolean, tab: 'truth'|'wave', activeRow: number }`。
2. **本地存档键**全部保留且格式不变：`luoji-progress`、`luoji-chips`、`luoji-designs`、`luoji-settings`、`luoji-sandbox-draft`、`luoji-draft-关卡N`。导入导出格式 `{ format: 'luoji-circuit', version: 1, ... }` 不变。
3. **DOM 约定**：保留 `#app`、`#modal`（`<dialog>`）、`#modal-content`、`#toast`、`#drag-ghost`、`#import-file`；编辑器画布必须是 `<canvas id="board">`。
   现有测试与浏览器验收依赖这些 `data-action`：`close, zoom-in, zoom-out, fit, help, test, undo, redo, home, back, chapter, level, sandbox, principle, clock, analysis`。可以新增，但不要改名或删除。
   分析面板中真值表行使用 `[data-truth-row="i"]`，时序步骤使用 `[data-truth-step="i"]`，当前高亮行/步加 class `is-active`；波形画布使用 `#waveform`（可保留）或 `#waveform-timeline`。
4. **引脚坐标公式不变**（现有指针测试依赖）：
   - 尺寸：led `52×52`；开关/按钮/时钟 `78×48`；数码管 `91×154`；自定义芯片宽 `108`，其余门宽 `88`；高 `max(66, max(inputs, outputs) * 24 + 18)`。
   - 引脚：输入 `x = p.x - 8`，输出 `x = p.x + w + 8`，`y = p.y + h * (pin + 1) / (count + 1)`。
5. **原 48 条测试必须全绿**：`node --test tests/engine.test.js tests/app.test.js`。其中一条用合成指针事件在 `#board` 上点击开关（开关中心附近）、从输出引脚拖到输入引脚、拖动元件、双指缩放，因此 `#board` 的 pointer 事件处理与坐标换算需保持等价。

## 6. 前端三大亮点的验收口径

- **逻辑时间轴波形**：横轴为仿真时间 `t`（事件时刻），能看出输入变化后门输出延后若干时间单位才翻转；支持点击/拖动游标显示该时刻各信号值；提供信号勾选列表，可加入内部节点，总数最多 16 路。数据来自 `LogicCore.createTrace`。
- **真值表实时高亮**：组合关并排显示「目标 / 实际」，当前输入对应行高亮，拨动开关后高亮行随之变化；点击某行把电路输入切换为该行。时序关按测试序列列出步骤并高亮当前步。沙盒组合电路显示实时真值表并高亮当前输入行。数据来自 `LogicCore.buildLevelTable` / `buildTruthTable`。
- **移动端**：画布缩小时引脚触控命中半径在屏幕像素上保底 22–24px（可随缩放换算，但屏幕半径不小于 22px）；拖线过程中吸附候选目标引脚并高亮；≤800px 宽度下可通过底部栏或抽屉打开分析面板（真值表 / 波形），不得直接隐藏分析入口。桌面 1280×800 与手机 390×844 均无横向溢出、无控制台报错。

## 7. 测试命令

```sh
node --test tests/engine.test.js tests/app.test.js   # 原 48 条
node --test tests/*.test.js                          # 全部
python3 -m http.server 18813 --bind 127.0.0.1        # 本地预览 / E2E 基地址 http://127.0.0.1:18813
```
