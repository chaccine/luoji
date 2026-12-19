(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'), require('./levels.js'));
  else Object.assign(root.LogicCore ||= {}, factory(root.LogicSim, root.LogicLevels));
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Sim, Levels) {
  'use strict';
  const segments = ['上', '右上', '右下', '下', '左下', '左上', '中'];

  // 在展开后的电路上做拓扑排序，芯片内部的反馈也算时序逻辑。
  function isSequential({ nodes, wires }) {
    if (nodes.some(n => n.type === 'clock')) return true;
    const degree = new Map(nodes.map(n => [n.id, 0]));
    const next = new Map(nodes.map(n => [n.id, []]));
    for (const { from, to } of wires) {
      degree.set(to.part, degree.get(to.part) + 1);
      next.get(from.part).push(to.part);
    }
    const queue = nodes.filter(n => degree.get(n.id) === 0).map(n => n.id);
    for (const id of queue) {
      for (const to of next.get(id)) {
        degree.set(to, degree.get(to) - 1);
        if (!degree.get(to)) queue.push(to);
      }
    }
    return queue.length !== nodes.length;
  }

  function locateActiveRow(table, currentInputs) {
    if (!currentInputs || !table?.rows?.length) return -1;
    return table.rows.findIndex(row => table.inputs.every(id => row.inputs[id] === currentInputs[id]));
  }

  function buildTruthTable(circuit, { maxInputs = 8, currentInputs } = {}) {
    const table = { inputs: [], outputs: [], rows: [], sequential: false, error: '', code: '', activeRow: -1 };
    let sim;
    try {
      Sim.validate(circuit);
      sim = new Sim.Simulator(circuit);
    } catch (error) {
      return { ...table, code: 'invalid-circuit', error: error.message };
    }
    for (const p of circuit.parts) {
      if (Sim.SOURCE.has(p.type)) table.inputs.push(p.id);
      if (p.type === 'led' || p.type === 'sevenseg') {
        const suffixes = p.type === 'led' ? [''] : segments.map(s => '·' + s);
        suffixes.forEach((suffix, pin) => table.outputs.push({
          id: p.id + suffix, part: p.id, pin, label: (p.label || p.id) + suffix
        }));
      }
    }
    table.sequential = isSequential(sim);
    if (table.inputs.length > maxInputs) {
      return { ...table, code: 'too-many-inputs', error: '超过 ' + maxInputs + ' 个输入，请用开关逐组观察。' };
    }
    if (table.sequential) return { ...table, code: 'sequential' };

    // 组合逻辑稳定后与上一行无关，沿用关卡的二进制枚举顺序。
    const vectors = Levels.vectors(table.inputs, [], () => []);
    table.rows = vectors.map(({ inputs }, index) => {
      const { stable } = sim.setInputs(inputs).settle();
      const outputs = Object.fromEntries(table.outputs.map(o => [o.id, sim.read(o.part, o.pin)]));
      return { index, inputs, outputs, stable };
    });
    table.activeRow = locateActiveRow(table, currentInputs);
    return table;
  }

  function buildLevelTable(level, verifyResult, currentInputs, options = {}) {
    const entries = level.tests.map((test, index) => {
      const result = verifyResult?.rows?.[index];
      const entry = {
        index, inputs: { ...test.inputs }, expected: { ...test.expected },
        actual: result?.actual ? { ...result.actual } : null, pass: result?.pass ?? null, active: false
      };
      if (level.sequential) entry.label = test.label || '';
      return entry;
    });
    const table = {
      inputs: [...level.inputs], outputs: [...level.outputs], total: entries.length,
      passed: entries.filter(e => e.pass === true).length,
      failed: entries.filter(e => e.pass === false).length
    };
    if (level.sequential) {
      const failure = entries.findIndex(e => e.pass === false);
      const last = Math.max(0, (verifyResult?.rows?.length ?? 0) - 1);
      const step = Number.isInteger(options.step) ? options.step : failure < 0 ? last : failure;
      const activeStep = Math.max(0, Math.min(step, entries.length - 1));
      if (entries.length) entries[activeStep].active = true;
      return { ...table, mode: 'sequential', steps: entries, activeStep };
    }
    const activeRow = locateActiveRow({ ...table, rows: entries }, currentInputs);
    if (activeRow !== -1) entries[activeRow].active = true;
    return { ...table, mode: 'combinational', rows: entries, activeRow };
  }

  return { buildTruthTable, locateActiveRow, buildLevelTable };
});
