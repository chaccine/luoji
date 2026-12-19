'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/core/sim.js');
const { getLevel, starter } = require('../js/core/levels.js');
const { buildTruthTable, locateActiveRow, buildLevelTable } = require('../js/core/truthTable.js');

test('半加器按甲乙的二进制顺序展开四行，高亮精确匹配全部输入', () => {
  const table = buildTruthTable(getLevel(7).reference, { currentInputs: { 乙: 0, 甲: 1 } });
  assert.deepEqual(table.inputs, ['甲', '乙']);
  assert.deepEqual(table.outputs.map(o => o.id), ['和', '进位']);
  assert.equal(table.code, '');
  assert.equal(table.error, '');
  assert.equal(table.sequential, false);
  assert.deepEqual(table.rows, getLevel(7).tests.map(({ inputs, expected }, index) =>
    ({ index, inputs, outputs: expected, stable: true })));
  assert.equal(table.activeRow, 2);
  assert.equal(locateActiveRow(table, { 乙: 1, 甲: 0 }), 1);
  assert.equal(locateActiveRow(table, { 甲: 0 }), -1);
  assert.equal(locateActiveRow(table, { 甲: 2, 乙: 0 }), -1);
});

test('九输入默认不展开，支持调整上限', () => {
  const c = getLevel(10).reference;
  const table = buildTruthTable(c);
  assert.equal(table.code, 'too-many-inputs');
  assert.match(table.error, /8/);
  assert.deepEqual(table.rows, []);
  assert.equal(locateActiveRow(table, {}), -1);
  assert.equal(buildTruthTable(getLevel(7).reference, { maxInputs: 1 }).code, 'too-many-inputs');
  assert.equal(buildTruthTable(c, { maxInputs: 9 }).rows.length, 512);
});

test('按钮驱动七段数码管，各段有独立的标识、引脚和读数', () => {
  const c = { parts: [{ id: '屏', label: '显示', type: 'sevenseg' }, { id: '按', type: 'button' }],
    wires: [{ from: { part: '按', pin: 0 }, to: { part: '屏', pin: 4 } }] };
  const table = buildTruthTable(c);
  assert.deepEqual(table.inputs, ['按']);
  assert.equal(table.activeRow, -1);
  assert.equal(table.outputs.length, 7);
  assert.deepEqual(table.outputs.map(o => o.pin), [0,1,2,3,4,5,6]);
  assert.deepEqual(Object.values(table.rows[1].outputs), [0,0,0,0,1,0,0]);
  assert.equal(table.rows[1].outputs[table.outputs[4].id], 1);
  assert.match(table.outputs[4].label, /显示/);
});

test('时钟、锁存反馈和封装的反馈都禁用组合真值表', () => {
  const latch = getLevel(19).reference;
  const chip = Sim.packageCircuit(latch, '锁存器');
  for (const c of [latch, { parts: [{ id: '芯片', type: 'custom', chip }], wires: [] },
    { parts: [{ id: '时', type: 'clock' }], wires: [] }]) {
    const table = buildTruthTable(c);
    assert.equal(table.sequential, true);
    assert.equal(table.code, 'sequential');
    assert.deepEqual(table.rows, []);
  }
  assert.deepEqual(buildTruthTable(getLevel(23).reference).inputs, ['时钟', '复位']);
});

test('无效电路返回结构化错误', () => {
  const table = buildTruthTable({ parts: [{ type: 'bad', id: '坏' }], wires: [] });
  assert.equal(table.code, 'invalid-circuit');
  assert.match(table.error, /未知元件/);
  assert.equal(table.activeRow, -1);
  assert.deepEqual(table.rows, []);
});

test('组合关按原顺序对齐目标和实际值，未验证行保持空值', () => {
  const level = getLevel(7);
  const empty = buildLevelTable(level);
  assert.equal(empty.activeRow, -1);
  assert.ok(empty.rows.every(row => !row.active && row.actual === null && row.pass === null));
  assert.equal(empty.failed, 0);
  const result = Sim.verify(starter(level), level);
  const table = buildLevelTable(level, result, { 甲: 1, 乙: 1 });
  assert.equal(table.mode, 'combinational');
  assert.deepEqual([table.total, table.passed, table.failed], [4, 1, 3]);
  assert.equal(table.activeRow, 3);
  assert.deepEqual(table.rows.filter(r => r.active).map(r => r.index), [3]);
  assert.deepEqual(table.rows[3].expected, { 和: 0, 进位: 1 });
  assert.deepEqual(table.rows[3].actual, { 和: 0, 进位: 0 });
  assert.equal(table.rows[3].pass, false);
});

test('计数器按顺序连续步进，重复输入也只高亮指定的步骤', () => {
  const level = getLevel(23);
  const result = Sim.verify(level.reference, level);
  const sim = new Sim.Simulator(level.reference);
  for (const [step, test] of level.tests.entries()) {
    const table = buildLevelTable(level, result, test.inputs, { step });
    assert.equal(table.mode, 'sequential');
    assert.equal(table.activeStep, step);
    assert.equal(table.passed, level.tests.length);
    assert.equal(table.steps.filter(s => s.active).length, 1);
    const entry = table.steps[step];
    assert.ok(entry.active && entry.pass);
    assert.equal(entry.label, test.label);
    assert.equal(sim.setInputs(entry.inputs).settle().stable, true);
    assert.deepEqual(entry.expected, test.expected);
    assert.deepEqual(entry.actual, Object.fromEntries(level.outputs.map(id => [id, sim.read(id)])));
  }
  assert.equal(buildLevelTable(level, result).activeStep, level.tests.length - 1);
  const wrong = Sim.verify(starter(level), level);
  assert.equal(buildLevelTable(level, wrong).activeStep, 2);
  assert.equal(buildLevelTable(level, wrong, null, { step: 0 }).activeStep, 0);
});
