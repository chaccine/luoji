# 门电路工坊

一个中文、移动端优先的逻辑门解谜与电路沙盒。从一颗与非门出发，在四章 24 个关卡里搭出加法器、译码器、锁存器与计数器，也可以进入自由沙盒随意创造，并把通过验证的电路封装成可复用芯片。

项目坚持原生 **HTML / CSS / JavaScript + Canvas**：无框架、无构建步骤、无远程依赖，静态托管即可运行。界面采用暖纸白、浅绿电路板、深色芯片与柔和橙色通电导线，所有进度和设计只保存在当前设备的浏览器中。

**在线体验：<https://chaccine.github.io/luoji/>**

## 本次升级亮点

- **逻辑时间轴波形**：横轴是仿真时间 `t`（逻辑时间），按事件时刻绘制阶梯波形，能清楚看到信号变化经过**传播延迟**才翻转，以及延迟过程中短暂出现的**毛刺**。点击或拖动波形可移动游标，读取任意时刻各信号的值；信号列表可勾选内部节点，最多同时追踪 16 路，并在检测到振荡时标出振荡区间。
- **真值表实时联动**：组合关并排显示「目标 / 实际」输出，当前输入对应的行实时高亮，点击任意行即可把电路输入切换为该组；时序关按测试序列逐步列出并高亮当前步，支持上一步 / 下一步与回到第 1 步。沙盒组合同样显示实时真值表并高亮当前输入行。
- **移动端连线与分析面板优化**：画布缩放后，引脚触控命中半径按屏幕像素保底，拖动连线时会吸附并高亮候选目标引脚；手机上通过底部「真值表 / 分析」按钮打开底部抽屉查看真值表与波形；修复了 Chrome 移动端在画布上拖线后第一次点按按钮无响应的问题。

底层保留原仿真内核与 24 关数据，并迁入 `js/core/`；波形、真值表与验证报告作为独立零依赖模块提供；前端按职责拆分到 `js/ui/`，样式按模块组织在 `css/`。

## 项目截图

![编辑器与逻辑分析面板](docs/screenshots/desktop-editor.png)

![带传播延迟与毛刺的逻辑时间轴波形](docs/screenshots/waveform.png)

![移动端底部抽屉中的分析面板](docs/screenshots/mobile-analysis.png)

## 关卡与星级

共四章，每章六关，总计 24 关、72 颗星：

| 章节 | 六个挑战 |
| --- | --- |
| 基础门 | 使用与非门构造非、与、或、异或、同或、或非 |
| 运算 | 半加器、全加器、两位加法器、四位加法器、一位比较器、四位奇偶校验 |
| 选择与编码 | 二选一选择器、一分二分配器、二位译码器、优先编码器、七段数码管零到三、四选一选择器 |
| 存储 | 置位复位锁存器、数据锁存器、上升沿触发器、两位寄存器、两位计数器、带使能的寄存器 |

每关包含原理说明、迷你真值表、目标栏和三级提示。点击「原理卡」可以重看说明；点击问号查看「思路」「详细原理」「关键步骤」，第三层默认折叠并提示“建议先自己试试”。展开过的提示会被记录，但不会影响星级。

「测试」逐行验证所有输入组合；时序关卡连续执行测试序列，不会在行与行之间清除记忆。四位加法器覆盖两个四位输入及低位进位的全部 512 种组合。测试通过得一星，达到门数目标和传播延迟目标各再得一星；自制芯片按内部展开后的逻辑门数计分，封装不会隐藏成本。最高星级永久保留。

完成上一章的全部六关即可解锁下一章，同章内可自由选择关卡。通过的实际电路会被封装为芯片，可在后续关卡与沙盒中复用。

## 操作与快捷键

完整操作说明见 [docs/SHORTCUTS.md](docs/SHORTCUTS.md)，包括键盘快捷键、鼠标 / 触控手势、连线与缩放，以及真值表、逻辑时间轴波形和移动端底部抽屉的用法。

速览：

- 从底部元件盒点击或拖入元件；从输出引脚拖到输入引脚连线；拖动元件移动，拖动空白处平移；滚轮或双指缩放。
- 轻点开关 / 时钟切换电平，按住按钮产生脉冲；时钟支持自动运行与单步翻转。
- `Ctrl/Cmd+Z` 撤销，`Ctrl/Cmd+Shift+Z` 或 `Ctrl/Cmd+Y` 重做，`Delete` / `Backspace` 删除选中项，`Esc` 取消当前引脚与选区。
- 桌面端右侧查看「逻辑分析」，点击「展开」在弹窗中打开；移动端用底部「真值表 / 分析」按钮打开底部抽屉。
- 点击真值表行或时序步骤可切换电路输入；波形中点击 / 拖动移动游标，勾选信号列表可加入内部节点（最多 16 路）。

## 自由沙盒

提供开关、按钮、时钟、指示灯、七段数码管、七种基础门和已解锁芯片。

- **实时真值表**：组合电路修改后自动更新；最多 8 路输入时穷举全部组合，每页最多显示 32 行，超过 8 路会提示用开关逐组观察。数码管的七段可独立查看。
- **逻辑时间轴波形**：含时钟或反馈回路的电路自动切换到波形视角；输入变化、时钟翻转与单步都会按事件时刻记录，最多同时追踪 16 路输入、输出或内部节点信号。平台自动时钟每约 650 毫秒翻转一次，切到后台时自动暂停。
- **保存与加载**：草稿自动保存；命名保存支持多个设计；「更多 → 打开设计」可恢复或删除指定设计。
- **导入与导出**：使用 JSON 文件，包含电路及嵌套芯片定义。导入前校验版本、元件编号、类型、引脚、单输入驱动、坐标、芯片接口及嵌套深度；错误文件不会覆盖当前电路，文件上限为 2 MB。
- **封装芯片**：使用「多选」选出完整电路，再点击「封装」；无选区时封装整个画布。选区必须包含输入开关、按钮或时钟，以及输出指示灯，并连接好所有输入。输入、输出顺序分别按这些元件在电路数组中的顺序排列，名称标在芯片引脚旁。封装后，原来的输入源成为外部输入接口，输出灯成为外部输出接口。芯片允许继续嵌套封装，内部逻辑门传播延迟与反馈保持有效。

## 模块结构

```text
index.html                 静态入口与脚本加载顺序
style.css                  样式 @import 入口
css/
  tokens.css               颜色、间距、圆角、字体等设计变量
  base.css                 基础排版、按钮、弹窗与通用组件
  home.css                 首页与章节页
  editor.css               编辑器外壳、画布与工具栏
  panels.css               弹窗、侧栏与元件面板
  analysis.css             真值表、波形与分析抽屉
  responsive.css           移动端与底部抽屉适配
js/core/
  sim.js                   仿真内核：事件驱动、校验、封装、参考实现
  levels.js                24 关数据、说明、提示、测试序列与参考电路
  waveform.js              逻辑时间轴追踪与阶梯波形采样（LogicCore.createTrace）
  truthTable.js            组合 / 时序真值表与当前行定位
  verifyReport.js          关卡验证报告与星级说明
js/sim.js, js/levels.js    Node require 兼容薄壳，转发到 js/core/
js/ui/
  copy.js                  全部界面文案与引导提示
  utils.js                 图标、转义与通用 DOM 工具
  store.js                 本地进度、芯片、设计、设置与草稿
  audio.js                 轻触音效与触觉反馈
  coreBridge.js            内核调用适配、信号枚举与容错
  editorCanvas.js          Canvas 绘制、指针 / 触控编辑与键盘快捷键
  editorView.js            编辑器外壳、元件盒与观察面板
  homeView.js              首页
  chapterView.js           章节关卡列表
  waveformPanel.js         逻辑时间轴波形面板
  truthTablePanel.js       真值表面板
  analysisPanel.js         桌面侧栏与移动端弹窗 / 抽屉协调
  dialogs.js               弹窗：原理卡、提示、测试结果、保存等
  gameApi.js               window.__game 自动化接口
js/editor.js               CircuitEditor 兼容入口
js/app.js                  导航、测试流程、时钟与分析面板组装
docs/MODULE-CONTRACT.md    模块接口契约
docs/SHORTCUTS.md          操作与快捷键说明
tests/                     单元、集成与双端 E2E 测试
```

## 启动

在项目目录运行任意静态文件服务器，例如：

```sh
python3 -m http.server 8000
```

浏览器打开 `http://localhost:8000`。页面没有网络资源请求，首次加载后完全在本地运行。也可直接打开 `index.html`，但部分浏览器对本地文件的存储有限制，建议使用静态服务器。

## 测试

运行自动化测试需要 Node.js 18 或更新版本，不需要安装依赖：

```sh
node --test tests/*.test.js
```

测试覆盖：原仿真内核与 24 个参考解、反馈与振荡、连续时序、嵌套芯片与星级校验，以及真值表、逻辑时间轴追踪、验证报告、应用存储与编辑交互等。

浏览器双端 E2E（桌面 1280×800 与手机 390×844）使用本机 Chrome 与 Playwright：

```sh
node tests/e2e/playwright.e2e.js
```

可用环境变量：

| 变量 | 作用 |
| --- | --- |
| `BASE_URL` | 页面地址，默认 `http://127.0.0.1:18813`；默认地址不可用时会自动启动内置静态服务 |
| `PLAYWRIGHT_MODULE` | 指定 Playwright 模块所在路径 |
| `E2E_OUT` | 指定 E2E 截图输出目录 |

E2E 会检查关卡拖线过关、撤销重做、放大适应、三级提示、计数器逻辑时间轴波形、真值表实时高亮与点击换行、缩小画布后的触控连线、分析抽屉、JSON 导入导出与旧存档读取，并断言无页面错误、无控制台错误、无横向溢出。

## 仿真模型

- 二值逻辑：0 为低电平，1 为高电平；未接线输入暂按 0 观察，关卡验证会拒绝悬空输入。
- 事件驱动传播：`step()` 执行下一批同时到期的事件，`settle()` 推进到稳定状态或检测到振荡。每次输入变化、时钟翻转与单步都会在逻辑时间轴上留下事件帧。
- 逻辑门具有 1～100 个逻辑时间单位的惯性传播延迟，短于门延迟的脉冲会被取消；线缆、显示元件与芯片接口不引入额外逻辑延迟。正是这些延迟让波形呈现阶梯与毛刺。
- 锁存器使用交叉或非门反馈，触发器使用两级互补使能的数据锁存器，不用真值表黑箱代替存储电路；寄存器与计数器由这些门级结构组成。
- 对称反馈电路上电时可能无法自行稳定，请先置位、复位，或给数据锁存器一次有效写入；时序测试第一步会初始化状态。
- 用信号状态及待执行事件的相对时序检测重复状态来报告振荡，另设事件数量保护；振荡不会被判为测试通过。
- 自制芯片递归展开，最多 12 层，总元件上限 4000。

示例：

```js
const { Simulator, verify } = require('./js/sim.js');
const { getLevel } = require('./js/levels.js');
const level = getLevel(7); // 半加器
const sim = new Simulator(level.reference);
sim.setInputs({ 甲: 1, 乙: 1 });
sim.settle();
console.log(sim.read('和'), sim.read('进位')); // 0 1
console.log(verify(level.reference, level).pass); // true
```

## 浏览器自动化接口

`window.__game` 在页面加载后可用。编号为 `1`～`24`，稳定关卡 ID 为 `关卡1`～`关卡24`，所有引脚编号从 0 开始。正常用户界面遵循章节解锁规则，而测试钩子可直接加载任意关卡。

| 接口 | 用途 |
| --- | --- |
| `getLevels()` | 返回全部关卡数据副本，含原理、提示、测试向量与参考电路 |
| `loadLevel(id, { principle: false })` | 加载关卡草稿，第二参数可选 |
| `loadReference(id)` | 直接装载指定关卡参考解，供自动化验收 |
| `addPart(type, x, y, options)` / `placePart` | 添加元件，返回带 `id` 的元件副本 |
| `addWire(fromId, toId, fromPin, toPin)` / `wire` | 连接导线，支持对象与端点形式 |
| `runTest({ show: false })` | 同步验证当前关卡，返回逐行结果、星级、门数与传播延迟 |
| `getState()` | 返回页面、关卡、电路、仿真输出、视图、选区、进度、芯片、设计与最近测试结果 |
| `openHelp()` / `showPrinciple()` | 打开三级提示、原理卡或沙盒帮助 |
| `openSandbox(circuit?)` | 打开沙盒；未传电路时恢复沙盒草稿 |
| `getCircuit()` / `setCircuit(circuit)` | 获取或替换电路 |
| `toggle(id, value?)` / `setInput(id, value)` | 切换或设置输入并推进到稳定状态 |
| `tick()` / `step()` | 切换所有外部时钟一次，或执行一个仿真事件批次 |
| `select(ids)` / `deleteSelection()` | 多选与删除 |
| `undo()` / `redo()` | 撤销与重做 |
| `saveSandbox(name, id?)` / `loadSandbox(id)` | 保存、覆盖或加载命名设计 |
| `exportSandbox()` / `importSandbox(json)` | 返回 JSON 字符串或导入文件内容 |
| `packageChip(name, selectedIds?)` | 将选区或整个电路封装为芯片 |
| `placeChip(id, x, y)` / `getChips()` | 放置或列出已解锁芯片 |
| `getTruthTable()` / `getWaveform()` | 兼容旧格式的真值表与时序采样历史 |
| `getTruthTableV2()` / `getWaveformV2()` | 返回完整真值表（含当前高亮行）与逻辑时间轴追踪数据 |
| `getAnalysisState()` | 返回分析面板状态 `{ open, tab, activeRow }` |

兼容别名：`placePart` 等同 `addPart`，`wire` 等同 `addWire`；还提供 `save`、`load`、`exportJSON`、`importJSON`、`listDesigns`。沙盒也可使用 `__game.sandbox.save/load/exportJSON/importJSON/packageChip/listDesigns`。

浏览器驱动示例：

```js
const game = window.__game;
game.loadLevel(1, { principle: false });
const gate = game.addPart('NAND', 250, 120);
game.addWire('甲', gate.id, 0, 0);
game.addWire('甲', gate.id, 0, 1);
game.addWire(gate.id, '结果');
const result = game.runTest(); // pass: true, stars: 3

game.openSandbox(game.getCircuit());
const saved = game.saveSandbox('我的非门');
const json = game.exportSandbox();
game.importSandbox(json);
game.loadSandbox(saved.id);
```

## 本地数据

所有本地存储键均以 `luoji-` 开头：`luoji-progress`、`luoji-chips`、`luoji-designs`、`luoji-settings`、`luoji-sandbox-draft`、`luoji-draft-关卡N`。存储失败时给出中文提示。清除浏览器站点数据会清除本地进度；重要设计可导出备份。

## 原创实现、许可与理念参考

本仓库的游戏脚本、仿真器、测试、图形绘制与界面实现为独立编写，没有复制第三方项目的源代码、图标或其他资源，也没有引入第三方运行时依赖。视觉方向参考任务提供的浅色设计稿，参考目录由 `.gitignore` 排除，不作为交付代码提交。

用户指定的 **Logisim-evolution** 与 **Digital** 仅作为门电路编辑、子电路封装和时序观察的理念参考。本实现没有复制、翻译、改编、捆绑或链接这两个 GPL 项目的源码与资源，也没有将它们作为依赖。

项目未采用 MIT、BSD 或 Apache 项目的代码，因此没有需要附带的第三方许可证副本或版权声明。后续如复制这类许可下的代码，必须保留原项目的版权及许可证通知，并在本节注明项目、来源文件与所做修改；GPL 项目继续仅限理念参考。
