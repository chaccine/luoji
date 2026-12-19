(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./sim.js') : root.LogicSim);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LogicLevels = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Sim) {
  'use strict';
  class Builder {
    constructor(inputs, outputs) {
      this.c = { parts: [], wires: [] }; this.serial = 0; this.inputs = inputs; this.outputs = outputs;
      inputs.forEach((id, i) => this.c.parts.push({ id, type: id === '时钟' ? 'clock' : 'switch', label: id, x: 36, y: 55 + i * 78 }));
      outputs.forEach((id, i) => this.c.parts.push({ id, type: 'led', label: id, x: 580, y: 55 + i * 78 }));
    }
    wire(from, to, pin = 0) { this.c.wires.push({ from: { part: from, pin: 0 }, to: { part: to, pin } }); }
    gate(type, ...args) {
      const id = '门' + ++this.serial;
      this.c.parts.push({ id, type, x: 165 + ((this.serial - 1) % 3) * 125, y: 65 + Math.floor((this.serial - 1) / 3) * 100 });
      args.forEach((a, i) => { if (a) this.wire(a, id, i); }); return id;
    }
    out(id, from) { this.wire(from, id); }
    not(a) { return this.gate('NOT', a); }
    and(a, b) { return this.gate('AND', a, b); }
    or(a, b) { return this.gate('OR', a, b); }
    xor(a, b) { return this.gate('XOR', a, b); }
    mux(a, b, s) { return this.or(this.and(a, this.not(s)), this.and(b, s)); }
    half(a, b) { return [this.xor(a, b), this.and(a, b)]; }
    full(a, b, c) { const x = this.xor(a, b); return [this.xor(x, c), this.or(this.and(a, b), this.and(x, c))]; }
    sr(s, r) {
      const q = this.gate('NOR', r); const qb = this.gate('NOR', s, q); this.wire(qb, q, 1); return [q, qb];
    }
    latch(d, e, reset) {
      let s = this.and(d, e), r = this.and(this.not(d), e);
      if (reset) { s = this.and(s, this.not(reset)); r = this.or(r, reset); }
      return this.sr(s, r)[0];
    }
    flip(d, clock, reset) { return this.latch(this.latch(d, this.not(clock), reset), clock, reset); }
    finish() { return this.c; }
  }
  const levels = [];
  const chapters = [
    { title: '基础门', subtitle: '从一颗与非门开始', description: '与、或、非 · 与非门的六种可能' },
    { title: '运算', subtitle: '让电路学会计算', description: '半加器 · 全加器 · 四位加法器' },
    { title: '选择与编码', subtitle: '把信号送到正确的地方', description: '选择器 · 译码器 · 数码管' },
    { title: '存储', subtitle: '给电路一点记忆', description: '锁存器 · 触发器 · 寄存器' }
  ];
  function vectors(inputs, outputs, fn) {
    return Array.from({ length: 2 ** inputs.length }, (_, n) => {
      const values = inputs.map((_, i) => (n >> (inputs.length - 1 - i)) & 1);
      const result = fn(...values);
      return { inputs: Object.fromEntries(inputs.map((id, i) => [id, values[i]])), expected: Object.fromEntries(outputs.map((id, i) => [id, result[i]])) };
    });
  }
  function add(chapter, title, inputs, outputs, fn, build, principle, hints, allowed) {
    const b = new Builder(inputs, outputs); build(b);
    const reference = b.finish();
    const tests = typeof fn === 'function' ? vectors(inputs, outputs, fn) : fn;
    const level = { id: '关卡' + (levels.length + 1), number: levels.length + 1, chapter, title, inputs, outputs,
      sequential: typeof fn !== 'function', tests, reference, principle, hints,
      goal: '输入 ' + inputs.join('、') + '，实现「' + title + '」的' + (typeof fn === 'function' ? '全部真值表' : '时序测试'),
      allowed: allowed || ['NOT', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'],
      budget: { gates: Sim.gateCount(reference), delay: 1000 } };
    const result = Sim.verify(reference, level);
    level.budget.delay = Math.max(1, result.delay || 1);
    level.referenceCheck = result.pass;
    levels.push(level);
  }
  const nandNot = (b, a) => b.gate('NAND', a, a);
  const nandAnd = (b, a, c) => nandNot(b, b.gate('NAND', a, c));
  const nandOr = (b, a, c) => b.gate('NAND', nandNot(b, a), nandNot(b, c));
  const nandXor = (b, a, c) => { const t = b.gate('NAND', a, c); return b.gate('NAND', b.gate('NAND', a, t), b.gate('NAND', c, t)); };
  [
    ['非门', ['甲'], a => [1 - a], b => b.out('结果', nandNot(b, '甲')),
      '非门把 0 变成 1，把 1 变成 0。与非门只在两个输入都为 1 时输出 0。把它的两个输入接在同一个开关上，就能完成取反。', ['先想想两个输入始终相同的情况。', '与非的表达式是 ¬(甲·乙)，令乙等于甲，就得到 ¬甲。', '放置一颗与非门，将开关同时接到它的两个输入，输出接指示灯。']],
    ['与门', ['甲', '乙'], (a, b) => [a & b], b => b.out('结果', nandAnd(b, '甲', '乙')),
      '与门要求所有条件同时成立。两个输入都是 1，输出才是 1。与非门已经给出了相反的结果，再取反一次就得到与门。', ['先做与非，再想办法翻转结果。', '两次取反会抵消：¬¬(甲·乙) = 甲·乙。', '第一颗与非门连接甲、乙；其输出同时接到第二颗与非门的两个输入，最后接灯。']],
    ['或门', ['甲', '乙'], (a, b) => [a | b], b => b.out('结果', nandOr(b, '甲', '乙')),
      '或门只要有一个条件成立就输出 1。只有两个输入都为 0，结果才为 0。先分别取反，再做与非，这就是德摩根定律。', ['试着分别反转两个输入。', '甲+乙 = ¬(¬甲·¬乙)，可用三颗与非门完成。', '两颗与非门分别将甲、乙取反，再把两个结果送入第三颗与非门。']],
    ['异或门', ['甲', '乙'], (a, b) => [a ^ b], b => b.out('结果', nandXor(b, '甲', '乙')),
      '异或门判断两个输入是否不同。恰好有一个输入为 1 时，输出为 1。共享一条与非中间信号，可以只用四颗与非门实现。', ['相同为 0，不同为 1。', '令中间量 T = ¬(甲·乙)，再分别求 ¬(甲·T) 与 ¬(乙·T)。', '第一颗与非得到 T；第二、三颗分别接甲与 T、乙与 T；第四颗对它们做与非。']],
    ['同或门', ['甲', '乙'], (a, b) => [1 - (a ^ b)], b => b.out('结果', nandNot(b, nandXor(b, '甲', '乙'))),
      '同或门判断两个输入是否相同。两个输入同为 0 或同为 1 时输出 1。它与异或的结果相反，可以用异或电路再加一次取反实现。', ['从上一关的异或电路出发。', '同或等于异或结果取反，也可以表示为甲·乙 + ¬甲·¬乙。', '先用四颗与非门做异或，再用第五颗与非门将异或输出取反。']],
    ['或非门', ['甲', '乙'], (a, b) => [1 - (a | b)], b => b.out('结果', nandNot(b, nandOr(b, '甲', '乙'))),
      '或非门是或门的反面。只在所有输入都为 0 时输出 1。它也能独立构造所有基础逻辑，下一章就开始用这些逻辑做运算。', ['先回顾或门，再翻转输出。', '或非为 ¬(甲+乙)；用德摩根定律构造或，再取反。', '两颗与非门各自取反输入，第三颗合成或，第四颗将或的结果取反。']]
  ].forEach(([title, inputs, fn, build, principle, hints]) => add(0, title, inputs, ['结果'], fn, build, principle, hints, ['NAND']));
  add(1, '半加器', ['甲', '乙'], ['和', '进位'], (a, b) => [a ^ b, a & b], b => { const [s, c] = b.half('甲', '乙'); b.out('和', s); b.out('进位', c); },
    '两个一位二进制数相加，结果可能需要两位。本位和由异或门计算，进位由与门计算。半加器没有接收低位进位的入口。',
    ['把和与进位分开看。', '输入不同才产生本位和；两个输入都是 1 才进位。', '将甲、乙同时接到一颗异或门和一颗与门，分别输出和、进位。']);
  add(1, '全加器', ['甲', '乙', '低位进位'], ['和', '进位'], (a, b, c) => [(a + b + c) & 1, (a + b + c) >> 1], b => { const [s, c] = b.full('甲', '乙', '低位进位'); b.out('和', s); b.out('进位', c); },
    '全加器接收两个加数和一个低位进位。先计算甲与乙的异或，再与低位进位异或得到和。甲乙同时为 1，或者中间和与低位进位同时为 1，都会产生进位。',
    ['把两个半加器串起来。', '和 = 甲⊕乙⊕低位进位；进位 = 甲·乙 + (甲⊕乙)·低位进位。', '用两颗异或计算和，两颗与门计算两种进位，再用或门合并。']);
  for (const bits of [2, 4]) {
    const ins = [...Array.from({ length: bits }, (_, i) => '甲' + i), ...Array.from({ length: bits }, (_, i) => '乙' + i), '低位进位'];
    const outs = [...Array.from({ length: bits }, (_, i) => '和' + i), '进位'];
    add(1, bits + ' 位加法器', ins, outs, (...v) => {
      let sum = v[bits * 2]; for (let i = 0; i < bits; i++) sum += (v[i] + v[bits + i]) * 2 ** i;
      return Array.from({ length: bits + 1 }, (_, i) => (sum >> i) & 1);
    }, b => { let c = '低位进位'; for (let i = 0; i < bits; i++) { const pair = b.full('甲' + i, '乙' + i, c); b.out('和' + i, pair[0]); c = pair[1]; } b.out('进位', c); },
    '多位加法从最低位开始。每一位使用一个全加器，把进位送给更高一位。编号 0 表示最低位，进位逐级传播会增加延迟。',
    ['从编号 0 的最低位开始。', '每一位都计算三个输入的和，上一位进位就是这一位的第三个输入。', '逐位搭建全加器，将进位串联；每位和接对应指示灯，最后一级进位接进位灯。']);
  }
  add(1, '一位比较器', ['甲', '乙'], ['大于', '等于', '小于'], (a, b) => [+(a > b), +(a === b), +(a < b)], b => {
    b.out('大于', b.and('甲', b.not('乙'))); b.out('等于', b.gate('XNOR', '甲', '乙')); b.out('小于', b.and(b.not('甲'), '乙'));
  }, '比较器把两个数的大小关系变成电信号。甲为 1、乙为 0 时甲大于乙，相反时甲小于乙。两个输入相同就相等，因此同或门非常合适。', ['分别处理三种关系。', '大于 = 甲·¬乙，小于 = ¬甲·乙，等于 = 甲同或乙。', '两颗非门配合两颗与门得到大小关系，再加一颗同或门判断相等。']);
  add(1, '四位奇偶校验', ['位0', '位1', '位2', '位3'], ['奇数'], (a, b, c, d) => [a ^ b ^ c ^ d], b => b.out('奇数', b.xor(b.xor('位0', '位1'), b.xor('位2', '位3'))),
    '奇偶校验统计信号中 1 的个数是否为奇数。异或可以把这个判断逐步累积。将四个输入两两异或，再合并，能减少传播层数。', ['连续异或能够累计奇偶性。', '偶数个 1 的异或为 0，奇数个 1 的异或为 1。', '位0与位1异或、位2与位3异或，再对这两个结果异或。']);
  add(2, '二选一选择器', ['甲', '乙', '选择'], ['输出'], (a, b, s) => [s ? b : a], b => b.out('输出', b.mux('甲', '乙', '选择')),
    '选择器根据控制信号选出一个数据输入。选择为 0 时输出甲，为 1 时输出乙。两条数据通路分别与选择信号及其反相信号相与，最后用或门合并。', ['给两路数据各加一个通行条件。', '输出 = 甲·¬选择 + 乙·选择。', '选择先取反，与甲相与；原选择与乙相与；两路结果相或。']);
  add(2, '一分二分配器', ['数据', '选择'], ['输出0', '输出1'], (d, s) => [d & (1 - s), d & s], b => { b.out('输出0', b.and('数据', b.not('选择'))); b.out('输出1', b.and('数据', '选择')); },
    '分配器把一路数据送往不同出口。选择为 0 时只有输出0能接收数据，为 1 时只有输出1能接收数据。未选中的通路保持为 0。', ['选择信号控制两个相反的通道。', '输出0 = 数据·¬选择，输出1 = 数据·选择。', '一颗非门将选择取反，两个与门分别接数据和两个选择条件。']);
  add(2, '二位译码器', ['高位', '低位'], ['输出0', '输出1', '输出2', '输出3'], (a, b) => [0, 1, 2, 3].map(n => +(n === a * 2 + b)), b => {
    const na = b.not('高位'), nb = b.not('低位'); [b.and(na, nb), b.and(na, '低位'), b.and('高位', nb), b.and('高位', '低位')].forEach((g, i) => b.out('输出' + i, g));
  }, '译码器把二进制编号变成独热信号。两个输入可以选择四条输出中的一条。每个输出对应一个输入组合，用与门识别该组合。', ['四个输出分别对应 00、01、10、11。', '把高位、低位和它们的反相信号组合成四种与运算。', '先对两输入各取反，再用四颗与门实现四个组合。']);
  add(2, '优先编码器', ['请求0', '请求1', '请求2', '请求3'], ['高位', '低位', '有效'], (a, b, c, d) => {
    const n = d ? 3 : c ? 2 : b ? 1 : 0; return [n >> 1, n & 1, +(a || b || c || d)];
  }, b => { b.out('高位', b.or('请求3', '请求2')); b.out('低位', b.or('请求3', b.and('请求1', b.not('请求2')))); b.out('有效', b.or(b.or('请求0', '请求1'), b.or('请求2', '请求3'))); },
    '编码器把请求变成二进制编号。多个请求同时到来时，本关优先选择编号最大的请求。有效输出区分没有请求与仅请求0到来的情况。', ['先决定谁的优先级最高。', '高位 = 请求3+请求2；低位 = 请求3 + 请求1·¬请求2；有效表示任意请求到来。', '高位用一颗或门，低位用非、与、或三颗门，有效用三颗或门合并四路。']);
  const digits = [[1,1,1,1,1,1,0], [0,1,1,0,0,0,0], [1,1,0,1,1,0,1], [1,1,1,1,0,0,1]];
  add(2, '数码管：零到三', ['高位', '低位'], ['上', '右上', '右下', '下', '左下', '左上', '中'], (a, b) => digits[a * 2 + b], b => {
    const na = b.not('高位'), nb = b.not('低位'), common = b.or('高位', nb), one = b.or('高位', na);
    [common, one, b.or(na, '低位'), common, nb, b.and(na, nb), '高位'].forEach((g, i) => b.out(['上', '右上', '右下', '下', '左下', '左上', '中'][i], g));
  }, '七段数码管由七条独立发光段组成。本关用两位输入显示 0 到 3，七个输出依次对应上、右上、右下、下、左下、左上和中。相同的逻辑可以共享一根导线，沙盒中可把七路输出接到数码管。', ['逐段观察哪些数字需要点亮它。', '上与下共用高位+¬低位；右上常亮；右下 = ¬高位+低位；左下 = ¬低位；左上 = ¬高位·¬低位；中 = 高位。', '先准备两个取反信号，按各段表达式接线；右上可用高位与其反相做或得到常量1。']);
  add(2, '四选一选择器', ['数据0', '数据1', '数据2', '数据3', '高位', '低位'], ['输出'], (a, b, c, d, hi, lo) => [[a, b, c, d][hi * 2 + lo]], b => b.out('输出', b.mux(b.mux('数据0', '数据1', '低位'), b.mux('数据2', '数据3', '低位'), '高位')),
    '两位选择信号可以指定四路数据中的一路。先用低位在两组数据中各选一路，再用高位决定最终输出。这种树形结构可以扩展成更多输入的选择器。', ['用三个二选一模块分两层选择。', '低位控制数据0/1与数据2/3的两个选择器，高位控制最后的选择器。', '搭建三个二选一选择器，前两路的输出作为第三路的数据输入。']);
  function seq(inputs, outputs, rows) {
    return rows.map(([values, expected, label]) => ({ inputs: Object.fromEntries(inputs.map((id, i) => [id, values[i]])), expected: Object.fromEntries(outputs.map((id, i) => [id, expected[i]])), label }));
  }
  add(3, '置位复位锁存器', ['置位', '复位'], ['状态', '反相'], seq(['置位', '复位'], ['状态', '反相'], [
    [[0,1],[0,1],'复位'], [[0,0],[0,1],'保持零'], [[1,0],[1,0],'置位'], [[0,0],[1,0],'保持一'], [[0,1],[0,1],'再次复位'], [[0,0],[0,1],'再次保持']
  ]), b => { const [q, qb] = b.sr('置位', '复位'); b.out('状态', q); b.out('反相', qb); },
    '交叉反馈让电路记住一个比特。置位为 1 时状态变成 1，复位为 1 时状态变成 0。两者都为 0 时保持原值；不要同时置位和复位，测试会先复位消除初始不确定性。', ['让两颗或非门互相反馈。', '状态 = ¬(复位+反相)，反相 = ¬(置位+状态)。', '两颗或非门的输出分别接对方的第二输入；复位接状态门，置位接反相门。'], ['NOR']);
  add(3, '数据锁存器', ['数据', '使能'], ['状态'], seq(['数据', '使能'], ['状态'], [
    [[0,1],[0],'写入零'], [[1,1],[1],'透明传递'], [[1,0],[1],'关门保持'], [[0,0],[1],'数据改变仍保持'], [[0,1],[0],'重新写入'], [[0,0],[0],'保持零'], [[1,0],[0],'关闭时忽略输入']
  ]), b => b.out('状态', b.latch('数据', '使能')),
    '数据锁存器用一个数据输入控制存储状态。使能为 1 时输出跟随数据，使能为 0 时保存最后的值。用数据及其反相信号生成互斥的置位与复位，可以避免同时置位和复位。', ['在置位复位锁存器前加两道使能门。', '置位 = 数据·使能，复位 = ¬数据·使能。', '数据和使能相与生成置位；数据取反后和使能相与生成复位，再接交叉或非锁存器。']);
  const ffRows = [
    [[0,0,1],[0],'复位'], [[0,0,0],[0],'准备'], [[1,0,0],[0],'低电平准备数据'], [[1,1,0],[1],'上升沿采样'], [[0,1,0],[1],'高电平保持'], [[0,0,0],[1],'下降沿保持'], [[0,1,0],[0],'下一上升沿'], [[1,1,0],[0],'沿后忽略变化'], [[1,0,0],[0],'等待'], [[1,1,0],[1],'再次采样'], [[1,1,1],[0],'异步复位']
  ];
  add(3, '上升沿触发器', ['数据', '时钟', '复位'], ['状态'], seq(['数据', '时钟', '复位'], ['状态'], ffRows), b => b.out('状态', b.flip('数据', '时钟', '复位')),
    '触发器只在时钟上升沿更新状态。主锁存器在时钟低电平接收数据，从锁存器在高电平接收主级的值。两级交替开放，实现边沿采样；本关还需要复位优先清零。', ['把两个数据锁存器串联，并给它们相反的使能。', '主级使能 = ¬时钟，从级使能 = 时钟；两级置位都与¬复位相与，复位都与复位输入相或。', '搭建两级锁存器，主级接数据、反相时钟，从级接主级输出、原时钟；两级均加入复位控制。']);
  add(3, '两位寄存器', ['数据0', '数据1', '时钟', '复位'], ['状态0', '状态1'], seq(['数据0','数据1','时钟','复位'], ['状态0','状态1'], [
    [[0,0,0,1],[0,0],'清零'], [[1,0,0,0],[0,0],'准备01'], [[1,0,1,0],[1,0],'采样01'], [[0,1,1,0],[1,0],'保持'], [[0,1,0,0],[1,0],'准备10'], [[0,1,1,0],[0,1],'采样10'], [[1,1,0,0],[0,1],'准备11'], [[1,1,1,0],[1,1],'采样11'], [[0,0,1,1],[0,0],'复位']
  ]), b => { for (let i = 0; i < 2; i++) b.out('状态' + i, b.flip('数据' + i, '时钟', '复位')); },
    '寄存器把多个触发器并排组合，保存一个多位数。所有位共用时钟，在同一个上升沿同时采样。每一位的数据通路独立，复位时全部清零。', ['每一位用一个上升沿触发器。', '时钟和复位可以分叉到所有位，数据要独立接线。', '复制两套触发器，数据0、数据1分别接入；共用时钟、复位，输出各接对应状态灯。']);
  const countRows = [[[0,1],[0,0],'复位'], [[0,0],[0,0],'等待']];
  for (let n = 1; n <= 8; n++) { countRows.push([[1,0],[n & 1, (n >> 1) & 1],'第' + n + '个上升沿']); countRows.push([[0,0],[n & 1, (n >> 1) & 1],'下降沿保持']); }
  countRows.push([[0,1],[0,0],'再次清零']);
  add(3, '两位计数器', ['时钟', '复位'], ['状态0', '状态1'], seq(['时钟','复位'], ['状态0','状态1'], countRows), b => {
    const d0 = b.gate('NOT'), d1 = b.gate('XOR');
    const q0 = b.flip(d0, '时钟', '复位'), q1 = b.flip(d1, '时钟', '复位');
    b.wire(q0, d0); b.wire(q0, d1); b.wire(q1, d1, 1); b.out('状态0', q0); b.out('状态1', q1);
  }, '计数器把自己的状态反馈到下一状态逻辑。低位每拍翻转，高位在旧低位为 1 时翻转。两位共用同一个时钟，形成 00、01、10、11 循环。', ['写出每一位的下一状态。', '下一低位 = ¬状态0；下一高位 = 状态1⊕状态0。', '两个触发器共用时钟和复位，低位输出经非门反馈到低位数据，高低位异或反馈到高位数据。']);
  add(3, '带使能的寄存器', ['数据', '使能', '时钟', '复位'], ['状态'], seq(['数据','使能','时钟','复位'], ['状态'], [
    [[0,0,0,1],[0],'复位'], [[1,0,0,0],[0],'禁止写入'], [[1,0,1,0],[0],'禁用时保持'], [[1,1,0,0],[0],'准备写入'], [[1,1,1,0],[1],'允许采样'], [[0,0,0,0],[1],'关闭使能'], [[0,0,1,0],[1],'保留旧值'], [[0,1,0,0],[1],'准备清零'], [[0,1,1,0],[0],'采样零'], [[1,1,1,1],[0],'复位优先']
  ]), b => { const old = b.gate('buffer'); const d = b.mux(old, '数据', '使能'); const q = b.flip(d, '时钟', '复位'); b.wire(q, old); b.out('状态', q); },
    '带使能的寄存器可以选择是否在这一拍更新。使能为 1 时采样新数据，为 0 时把原状态重新送回输入。选择器配合触发器就能实现这个功能，复位始终优先。', ['在触发器前加一个二选一选择器。', '触发器数据 = 使能 ? 新数据 : 原状态；复位独立控制触发器。', '选择器的甲接状态反馈、乙接新数据、选择接使能；输出送触发器，再把触发器状态分叉接回。'], ['NOT','AND','OR','NAND','NOR','XOR','XNOR','buffer']);
  function getLevel(id) { return typeof id === 'number' ? levels[id - 1] : levels.find(l => l.id === id); }
  function starter(level) { return { parts: Sim.clone(level.reference.parts.filter(p => level.inputs.includes(p.id) || level.outputs.includes(p.id))), wires: [] }; }
  return { levels, chapters, getLevel, starter, Builder, vectors };
});
