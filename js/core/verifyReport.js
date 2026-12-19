(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else Object.assign(root.LogicCore ||= {}, factory(root.LogicSim));
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Sim) {
  'use strict';

  function runLevelCheck(circuit, level) {
    // verify 在创建模拟器时校验电路。复制结果，避免将关卡测试向量的引用暴露给调用方。
    return Sim.clone(Sim.verify(circuit, level));
  }

  function describe(values) {
    return Object.entries(values).map(([id, value]) => id + '=' + value).join('，');
  }

  function summarize(result, level) {
    const { pass, stars, gates = null, delay = null, rows } = result;
    const budget = { gates: level.budget.gates, delay: level.budget.delay };
    const total = level.tests.length;
    const passed = rows.filter(row => row.pass).length;
    const failed = rows.length - passed;
    const index = rows.findIndex(row => !row.pass);
    const row = rows[index];
    const firstFailure = row ? {
      index, label: row.label || '', inputs: { ...row.inputs },
      expected: { ...row.expected }, actual: { ...row.actual }
    } : null;

    const details = [], starHints = [];
    let headline = result.error || '验证未通过';
    if (pass) {
      headline = '通过 · ' + stars + ' 星';
      details.push('全部 ' + total + ' 组测试通过。');
    } else {
      if (failed && !result.error?.includes('振荡')) headline = '还有 ' + failed + ' 组输出不一致';
      if (result.error) details.push(result.error);
      if (row) {
        const at = '第 ' + (index + 1) + (level.sequential ? ' 步' : ' 组') + (row.label ? '（' + row.label + '）' : '');
        details.push(at + '输入为 ' + describe(row.inputs) + '。');
        details.push('目标输出为 ' + describe(row.expected) + '，实际输出为 ' + describe(row.actual) + '。');
      }
      if (total > rows.length) details.push('还有 ' + (total - rows.length) + ' 组未验证。');
      starHints.push('先接好所有输入并通过全部测试，即可获得第一颗星。');
    }
    if (gates !== null) details.push('使用 ' + gates + ' 个逻辑门，目标不超过 ' + budget.gates + ' 个。');
    if (delay !== null) details.push('最大传播延迟为 ' + delay + '，目标不超过 ' + budget.delay + '。');
    if (gates > budget.gates) starHints.push('门数 ' + gates + ' > 目标 ' + budget.gates);
    if (delay > budget.delay) starHints.push('延迟 ' + delay + ' > 目标 ' + budget.delay);
    return { pass, stars, gates, delay, budget, total, passed, failed, firstFailure, headline, details, starHints };
  }

  return { runLevelCheck, summarize };
});
