'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/core/sim.js');
const { Builder, getLevel } = require('../js/core/levels.js');
const { createTrace } = require('../js/core/waveform.js');

test('输入切换后延迟 4 拍才翻转，零延迟指示灯与门输出同帧', () => {
  const b = new Builder(['甲'], ['灯']);
  const gate = b.not('甲');
  b.out('灯', gate);
  const c = b.finish();
  c.parts.find(p => p.id === gate).delay = 4;
  const sim = new Sim.Simulator(c);
  sim.settle();
  const trace = createTrace(c, { signals: ['甲', gate, '灯'] });
  const t = sim.time;
  const result = trace.captureSettle(sim.setInput('甲', 1), { type: 'input', label: '拨动甲' });
  assert.deepEqual(result, { stable: true, oscillating: false, delay: 4, time: t + 4, frames: 2 });
  assert.deepEqual(trace.frames(), [
    { t, event: 'input', label: '拨动甲', values: [1, 1, 1] },
    { t: t + 4, event: 'step', values: [1, 0, 0] }
  ]);
  assert.equal(sim.time, t + 4);
  assert.deepEqual(trace.valueAt(t - 1), [1, 1, 1]);
  assert.deepEqual(trace.valueAt(t + 3), [1, 1, 1]);
  assert.deepEqual(trace.valueAt(t + 4), [1, 0, 0]);
  assert.deepEqual(trace.valueAt(t + 8), [1, 0, 0]);
});

test('快慢两路产生 2 拍毛刺，延迟 3 拍的门取消待处理脉冲', () => {
  const b = new Builder(['甲'], ['灯']);
  const slow = b.not(b.not('甲'));
  const pulse = b.xor('甲', slow);
  const filter = b.and(pulse, pulse);
  b.out('灯', filter);
  const c = b.finish();
  c.parts.find(p => p.id === filter).delay = 3;
  const sim = new Sim.Simulator(c);
  sim.settle();
  const t = sim.time;
  const trace = createTrace(c);
  trace.captureSettle(sim.setInput('甲', 1));
  assert.deepEqual(trace.frames().map(f => f.t - t), [0, 1, 2, 3]);
  assert.ok(trace.frames().every(f => f.values[1] === 0));
  trace.setSignals([pulse, filter, '灯']);
  assert.equal(trace.signals()[0].kind, 'internal');
  assert.deepEqual(trace.frames().map(f => f.values), [[0,0,0], [1,0,0], [1,0,0], [0,0,0]]);
  assert.equal(sim.pending.size, 0);
});

test('稳定时不执行空 step，同一时刻重采样覆盖旧值', () => {
  const c = new Builder(['甲'], []).finish();
  const sim = new Sim.Simulator(c), trace = createTrace(c);
  trace.record(sim, { type: 'init' });
  const step = sim.step;
  const result = trace.captureSettle(sim.setInput('甲', 1), { type: 'input' });
  assert.equal(sim.step, step);
  assert.equal(sim.time, 0);
  assert.equal(result.delay, 0);
  assert.equal(result.frames, 1);
  assert.deepEqual(trace.frames(), [{ t: 0, values: [1], event: 'input' }]);
});

test('反馈振荡的停止时刻与 settle 一致，撤销使能后清除标记', () => {
  const b = new Builder(['使能'], ['灯']);
  const gate = b.gate('NAND', '使能');
  b.wire(gate, gate, 1);
  b.out('灯', gate);
  const c = b.finish(), trace = createTrace(c);
  const sim = new Sim.Simulator(c).setInput('使能', 1);
  const { frames, ...result } = trace.captureSettle(sim);
  assert.deepEqual(result, new Sim.Simulator(c).setInput('使能', 1).settle());
  assert.equal(trace.oscillating(), true);
  assert.equal(frames, trace.frames().length);
  assert.equal(trace.frames().at(-1).oscillating, true);
  assert.equal(sim.oscillating, true);
  assert.equal(trace.captureSettle(sim.setInput('使能', 0)).stable, true);
  assert.equal(trace.oscillating(), false);
  assert.equal(trace.toJSON().oscillating, false);
});

test('默认信号分组保持元件顺序，数码管逐段展开', () => {
  const c = { parts: [
    { id: '时钟', type: 'clock' }, { id: '屏', type: 'sevenseg' },
    { id: '按', type: 'button', value: 1 }, { id: '甲', type: 'switch' }, { id: '灯', type: 'led' }
  ], wires: [{ from: { part: '按', pin: 0 }, to: { part: '屏', pin: 6 } }] };
  const trace = createTrace(c);
  assert.deepEqual(trace.signals().map(s => s.key), ['按','甲','时钟','屏','屏:1','屏:2','屏:3','屏:4','屏:5','屏:6','灯']);
  assert.deepEqual(trace.signals().slice(0, 4).map(s => s.kind), ['button','input','clock','output']);
  trace.captureSettle(new Sim.Simulator(c), { type: 'init' });
  assert.deepEqual(trace.valueAt(0), [1,0,0,0,0,0,0,0,0,1,0]);
  assert.equal(trace.frames()[0].event, 'init');
});

test('自制芯片只暴露顶层引脚，可指定第二个输出', () => {
  const chip = Sim.packageCircuit(getLevel(7).reference, '半加器');
  const b = new Builder(['输入'], []);
  b.c.parts.push({ id: '芯片', type: 'custom', chip });
  b.wire('输入', '芯片', 0);
  b.wire('输入', '芯片', 1);
  const c = b.finish();
  const trace = createTrace(c, { signals: [{ part: '芯片', pin: 1 }, '门1', '芯片'] });
  assert.deepEqual(trace.signals().map(s => s.key), ['芯片:1', '芯片']);
  trace.captureSettle(new Sim.Simulator(c).setInput('输入', 1));
  assert.deepEqual(trace.frames().at(-1).values, [1, 0]);
});

test('默认和指定信号均截断为前 16 路，切换为少量信号后复位', () => {
  const ids = Array.from({ length: 18 }, (_, i) => '开关' + i);
  const c = new Builder(ids, []).finish();
  const trace = createTrace(c);
  assert.equal(trace.truncated, true);
  trace.setSignals([...ids].reverse());
  assert.deepEqual(trace.signals().map(s => s.part), ids.slice(2).reverse());
  assert.equal(trace.truncated, true);
  trace.setSignals(['开关0']);
  assert.equal(trace.truncated, false);
});

test('帧数上限、游标范围、快照隔离与清空后保留配置', () => {
  const c = new Builder(['甲', '乙'], []).finish();
  const sim = new Sim.Simulator(c);
  const trace = createTrace(c, { maxFrames: 2, signals: ['乙'] });
  const full = createTrace(c);
  for (let i = 0; i <= 512; i++) {
    trace.record(sim);
    full.record(sim);
    sim.step();
  }
  assert.deepEqual(full.range(), { start: 1, end: 512 });
  assert.deepEqual(trace.range(), { start: 511, end: 512 });
  const json = trace.toJSON();
  assert.deepEqual(JSON.parse(JSON.stringify(trace)), json);
  json.frames[0].values[0] = 1;
  assert.deepEqual(trace.valueAt(511), [0]);
  trace.clear();
  assert.deepEqual(trace.valueAt(0), []);
  assert.deepEqual(trace.range(), { start: 0, end: 0 });
  assert.deepEqual(trace.signals().map(s => s.key), ['乙']);
});

test('波形拒绝无效电路并返回中文提示', () => {
  assert.match(createTrace({ parts: [] }).error, /导线/);
});

test('浏览器 UMD 共用 LogicCore，计数器时钟事件与仿真时间同步', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const path = require('node:path');
  const browser = vm.createContext({});
  browser.window = browser;
  for (const file of ['sim', 'levels', 'waveform', 'truthTable', 'verifyReport']) {
    const filename = path.join(__dirname, '..', 'js', 'core', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), browser, { filename });
  }
  const core = browser.LogicCore;
  const level = browser.LogicLevels.getLevel(23);
  const check = core.runLevelCheck(level.reference, level);
  assert.equal(core.summarize(check, level).stars, 3);
  assert.equal(core.buildTruthTable(level.reference).sequential, true);
  const table = core.buildLevelTable(level, check);
  const trace = core.createTrace(level.reference);
  const sim = new browser.LogicSim.Simulator(level.reference);
  trace.captureSettle(sim, { type: 'init' });
  for (const step of table.steps) {
    const result = trace.captureSettle(sim.setInputs(step.inputs), { type: 'clock', label: step.label });
    assert.equal(result.stable, true);
    assert.equal(trace.range().end, sim.time);
    assert.deepEqual(Array.from(trace.valueAt(result.time)), [
      step.inputs.复位, step.inputs.时钟, step.expected.状态0, step.expected.状态1
    ]);
  }
  const { frames } = trace.toJSON();
  assert.ok(frames.length > table.steps.length);
  assert.ok(frames.every((f, i) => !i || f.t > frames[i - 1].t));
});
