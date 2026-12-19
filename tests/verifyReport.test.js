'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/core/sim.js');
const { levels, getLevel, starter } = require('../js/core/levels.js');
const { runLevelCheck, summarize } = require('../js/core/verifyReport.js');

test('24 关参考解和未接线电路的完整验证结果逐项等于 LogicSim.verify', () => {
  assert.equal(levels.length, 24);
  for (const level of levels) {
    const before = Sim.clone(level);
    for (const c of [level.reference, starter(level)]) {
      const expected = Sim.verify(c, level);
      const result = runLevelCheck(c, level);
      assert.deepEqual(result, expected, level.title);
      assert.notEqual(result.rows[0].inputs, level.tests[0].inputs);
    }
    assert.deepEqual(level, before);
  }
});

test('验证保留无效电路、缺少端点、振荡和接错线的错误信息', () => {
  const level = getLevel(1);
  const loop = Sim.clone(level.reference);
  loop.wires[0].from.part = loop.wires[1].from.part = '门1';
  const wrong = Sim.clone(level.reference);
  wrong.parts.find(p => p.id === '门1').type = 'AND';
  for (const c of [{}, { parts: [], wires: [] }, loop, wrong]) {
    const result = runLevelCheck(c, level);
    assert.deepEqual(result, Sim.verify(c, level));
    assert.equal(result.pass, false);
    assert.ok(result.error);
    const summary = summarize(result, level);
    assert.ok(summary.details.includes(result.error));
    assert.equal(summary.failed + summary.passed, result.rows.length);
    assert.equal(summary.total, level.tests.length);
  }
});

test('三星说明包含测试数、门数和传播延迟，无失败行或缺星提示', () => {
  const level = getLevel(7);
  const report = summarize(runLevelCheck(level.reference, level), level);
  assert.equal(report.pass, true);
  assert.equal(report.headline, '通过 · 3 星');
  assert.deepEqual([report.total, report.passed, report.failed], [4, 4, 0]);
  assert.deepEqual(report.budget, level.budget);
  assert.equal(report.firstFailure, null);
  assert.deepEqual(report.starHints, []);
  assert.match(report.details.join(''), /4 组.*门.*延迟/);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

test('未达到门数和延迟预算时分别说明缺星原因', () => {
  const level = { ...getLevel(2), budget: { gates: 1, delay: 1 } };
  const report = summarize(runLevelCheck(level.reference, level), level);
  assert.equal(report.stars, 1);
  assert.deepEqual(report.starHints, ['门数 2 > 目标 1', '延迟 2 > 目标 1']);
});

test('时序失败说明定位第一处错误，展示输入、目标和实际结果', () => {
  const level = getLevel(23);
  const report = summarize(runLevelCheck(starter(level), level), level);
  assert.deepEqual(report.firstFailure, {
    index: 2, label: '第1个上升沿', inputs: { 时钟: 1, 复位: 0 },
    expected: { 状态0: 1, 状态1: 0 }, actual: { 状态0: 0, 状态1: 0 }
  });
  assert.equal(report.headline, '还有 12 组输出不一致');
  assert.match(report.details.join(''), /第1个上升沿.*时钟=1.*目标.*状态0=1.*实际.*状态0=0/);
});
