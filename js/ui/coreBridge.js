(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;

  const MAX_TRACE_SIGNALS = 16;
  const SEG_LABELS = ['上', '右上', '右下', '下', '左下', '左上', '中'];

  function normalizeSignalRef(ref) {
    if (typeof ref === 'string') return { part: ref, pin: 0 };
    return { part: String(ref.part), pin: Number(ref.pin || 0) };
  }

  function signalKey(ref) {
    return ref.part + (ref.pin ? ':' + ref.pin : '');
  }

  function hasFeedback(circuit) {
    try {
      const { nodes, wires } = S.flatten(circuit);
      const indegree = new Map(nodes.map(n => [n.id, 0]));
      const next = new Map(nodes.map(n => [n.id, []]));
      for (const w of wires) {
        indegree.set(w.to.part, indegree.get(w.to.part) + 1);
        next.get(w.from.part).push(w.to.part);
      }
      const queue = nodes.filter(n => !indegree.get(n.id)).map(n => n.id);
      let visited = 0;
      while (queue.length) {
        const id = queue.pop();
        visited++;
        for (const to of next.get(id)) {
          indegree.set(to, indegree.get(to) - 1);
          if (!indegree.get(to)) queue.push(to);
        }
      }
      return visited !== nodes.length;
    } catch (_) {
      return false;
    }
  }

  function classifyKind(part) {
    if (part.type === 'clock') return 'clock';
    if (part.type === 'button') return 'button';
    if (part.type === 'switch') return 'input';
    if (part.type === 'led' || part.type === 'sevenseg') return 'output';
    return 'internal';
  }

  // 枚举波形面板可勾选的全部顶层信号（含内部节点；自定义芯片不展开内部）。
  function listSelectableSignals(circuit) {
    const inputs = [];
    const clocks = [];
    const outputs = [];
    const internals = [];
    if (!circuit || !Array.isArray(circuit.parts)) return [];

    for (const p of circuit.parts) {
      const kind = classifyKind(p);
      const baseLabel = p.label || p.id;
      if (p.type === 'sevenseg') {
        for (let i = 0; i < 7; i++) {
          outputs.push({
            key: signalKey({ part: p.id, pin: i }),
            part: p.id,
            pin: i,
            label: baseLabel + '·' + SEG_LABELS[i],
            kind: 'output'
          });
        }
        continue;
      }
      if (p.type === 'custom' && p.chip && Array.isArray(p.chip.outputs)) {
        for (let i = 0; i < p.chip.outputs.length; i++) {
          const outId = p.chip.outputs[i];
          const suffix = p.chip.outputs.length > 1 ? '·' + outId : '';
          internals.push({
            key: signalKey({ part: p.id, pin: i }),
            part: p.id,
            pin: i,
            label: (p.label || p.chip.name || p.id) + suffix,
            kind: 'internal'
          });
        }
        continue;
      }
      const item = {
        key: signalKey({ part: p.id, pin: 0 }),
        part: p.id,
        pin: 0,
        label: baseLabel,
        kind
      };
      if (kind === 'clock') clocks.push(item);
      else if (kind === 'input' || kind === 'button') inputs.push(item);
      else if (kind === 'output') outputs.push(item);
      else internals.push(item);
    }

    return [...inputs, ...clocks, ...outputs, ...internals];
  }

  function defaultSignalRefs(circuit) {
    const all = listSelectableSignals(circuit).filter(s => s.kind !== 'internal');
    return all.slice(0, MAX_TRACE_SIGNALS).map(s => ({ part: s.part, pin: s.pin }));
  }

  function buildSignalInfos(circuit, refs) {
    const map = new Map(listSelectableSignals(circuit).map(s => [s.key, s]));
    const out = [];
    for (const raw of refs) {
      const ref = normalizeSignalRef(raw);
      const key = signalKey(ref);
      const known = map.get(key);
      if (known) {
        out.push({ ...known });
      } else {
        const part = circuit.parts.find(p => p.id === ref.part);
        out.push({
          key,
          part: ref.part,
          pin: ref.pin,
          label: (part ? (part.label || part.id) : ref.part) + (ref.pin ? ':' + ref.pin : ''),
          kind: part ? classifyKind(part) : 'internal'
        });
      }
    }
    return out;
  }

  // ---------- 兜底实现：仅在并行核心模块仍为占位骨架时启用 ----------
  function fallbackCreateTrace(circuit, options = {}) {
    const maxFrames = Number(options.maxFrames) || 512;
    let truncated = false;
    let rawRefs = Array.isArray(options.signals) && options.signals.length
      ? options.signals.map(normalizeSignalRef)
      : defaultSignalRefs(circuit);
    if (rawRefs.length > MAX_TRACE_SIGNALS) {
      rawRefs = rawRefs.slice(0, MAX_TRACE_SIGNALS);
      truncated = true;
    }
    let sigInfos = buildSignalInfos(circuit, rawRefs);
    let frames = [];
    let lastOsc = false;

    function readSnapshot(sim) {
      return sigInfos.map(s => sim.read(s.part, s.pin) ? 1 : 0);
    }

    function pushFrame(t, values, event, extra = {}) {
      const frame = { t, values };
      if (event && event.type) frame.event = event.type;
      if (event && event.label) frame.label = event.label;
      if (extra.oscillating) frame.oscillating = true;
      if (frames.length && frames[frames.length - 1].t === t) {
        frames[frames.length - 1] = frame;
      } else {
        frames.push(frame);
        if (frames.length > maxFrames) frames.shift();
      }
    }

    const trace = {
      get truncated() { return truncated; },
      signals() { return S.clone(sigInfos); },
      setSignals(nextSignals) {
        let refs = (Array.isArray(nextSignals) ? nextSignals : []).map(normalizeSignalRef);
        truncated = refs.length > MAX_TRACE_SIGNALS;
        if (truncated) refs = refs.slice(0, MAX_TRACE_SIGNALS);
        sigInfos = buildSignalInfos(circuit, refs);
        // 无法回溯时保留时间轴并从下一帧开始以新信号采样。
        frames = [];
        return trace.signals();
      },
      record(sim, event) {
        pushFrame(sim.time, readSnapshot(sim), event, { oscillating: sim.oscillating });
      },
      captureSettle(sim, event) {
        const start = sim.time;
        const seen = new Set();
        const beforeCount = frames.length;
        lastOsc = false;
        sim.oscillating = false;
        pushFrame(sim.time, readSnapshot(sim), event || { type: 'input' });
        for (let i = 0; sim.pending && sim.pending.size; i++) {
          const key = sim.nodes.map(n => sim.values.get(n.id).join('')).join(',') + '|' +
            Array.from(sim.pending, ([id, e]) => id + ':' + (e.at - sim.time) + ':' + e.value.join('')).sort().join(',');
          if (seen.has(key) || i >= 2000) {
            sim.oscillating = true;
            lastOsc = true;
            pushFrame(sim.time, readSnapshot(sim), { type: 'settle', label: '振荡' }, { oscillating: true });
            break;
          }
          seen.add(key);
          sim.step();
          pushFrame(sim.time, readSnapshot(sim), { type: 'step' });
        }
        return {
          stable: !lastOsc,
          oscillating: lastOsc,
          delay: sim.time - start,
          time: sim.time,
          frames: frames.length - beforeCount
        };
      },
      frames() { return S.clone(frames); },
      valueAt(t) {
        if (!frames.length) return sigInfos.map(() => 0);
        if (t <= frames[0].t) return frames[0].values.slice();
        let chosen = frames[0];
        for (const f of frames) {
          if (f.t <= t) chosen = f;
          else break;
        }
        return chosen.values.slice();
      },
      range() {
        if (!frames.length) return { start: 0, end: 0 };
        return { start: frames[0].t, end: frames[frames.length - 1].t };
      },
      oscillating() { return lastOsc; },
      clear() { frames = []; lastOsc = false; },
      toJSON() {
        return {
          signals: trace.signals(),
          frames: trace.frames(),
          range: trace.range(),
          oscillating: lastOsc
        };
      }
    };
    return trace;
  }

  function fallbackBuildTruthTable(circuit, options = {}) {
    const maxInputs = Number(options.maxInputs) || 8;
    try {
      S.validate(circuit);
    } catch (err) {
      return {
        inputs: [],
        outputs: [],
        rows: [],
        sequential: false,
        error: err.message || '电路无效',
        code: 'invalid-circuit',
        activeRow: -1
      };
    }
    const inputs = circuit.parts.filter(p => S.SOURCE.has(p.type)).map(p => p.id);
    const outputs = circuit.parts.filter(p => p.type === 'led' || p.type === 'sevenseg').flatMap(p =>
      p.type === 'led'
        ? [{ id: p.id, part: p.id, pin: 0, label: p.label || p.id }]
        : SEG_LABELS.map((seg, pin) => ({ id: p.id + '·' + seg, part: p.id, pin, label: (p.label || p.id) + '·' + seg }))
    );
    if (hasFeedback(circuit) || circuit.parts.some(p => p.type === 'clock')) {
      return { inputs, outputs, rows: [], sequential: true, error: '', code: 'sequential', activeRow: -1 };
    }
    if (inputs.length > maxInputs) {
      return {
        inputs,
        outputs,
        rows: [],
        sequential: false,
        error: '超过 ' + maxInputs + ' 个输入时，请用开关逐组观察，避免展开过大的真值表。',
        code: 'too-many-inputs',
        activeRow: -1
      };
    }
    const rows = [];
    for (let n = 0; n < (1 << inputs.length); n++) {
      const sim = new S.Simulator(circuit);
      const values = Object.fromEntries(inputs.map((id, i) => [id, (n >> (inputs.length - 1 - i)) & 1]));
      sim.setInputs(values);
      const settled = sim.settle();
      const outMap = Object.fromEntries(outputs.map(o => [o.id, sim.read(o.part, o.pin)]));
      rows.push({ index: n, inputs: values, outputs: outMap, stable: settled.stable });
    }
    const table = { inputs, outputs, rows, sequential: false, error: '', code: '', activeRow: -1 };
    if (options.currentInputs) {
      table.activeRow = fallbackLocateActiveRow(table, options.currentInputs);
    }
    return table;
  }

  function fallbackLocateActiveRow(table, currentInputs) {
    if (!table || !Array.isArray(table.rows) || !table.rows.length || !currentInputs) return -1;
    const keys = table.inputs || [];
    for (let i = 0; i < table.rows.length; i++) {
      const row = table.rows[i];
      if (keys.every(k => Number(row.inputs[k] ? 1 : 0) === Number(currentInputs[k] ? 1 : 0))) {
        return i;
      }
    }
    return -1;
  }

  function fallbackBuildLevelTable(level, verifyResult, currentInputs, options = {}) {
    const inputs = level.inputs.slice();
    const outputs = level.outputs.slice();
    const resultRows = verifyResult && Array.isArray(verifyResult.rows) ? verifyResult.rows : null;

    if (level.sequential) {
      let passed = 0;
      let failed = 0;
      let firstFail = -1;
      const steps = level.tests.map((test, index) => {
        const vr = resultRows && resultRows[index] ? resultRows[index] : null;
        const pass = vr ? Boolean(vr.pass) : null;
        if (pass === true) passed++;
        if (pass === false) {
          failed++;
          if (firstFail < 0) firstFail = index;
        }
        return {
          index,
          label: test.label || ('第 ' + (index + 1) + ' 步'),
          inputs: S.clone(test.inputs),
          expected: S.clone(test.expected),
          actual: vr && vr.actual ? S.clone(vr.actual) : null,
          pass,
          active: false
        };
      });
      let activeStep = Number.isInteger(options.step) ? options.step : (firstFail >= 0 ? firstFail : 0);
      if (steps.length) activeStep = Math.max(0, Math.min(steps.length - 1, activeStep));
      else activeStep = -1;
      if (activeStep >= 0) steps[activeStep].active = true;
      return {
        mode: 'sequential',
        inputs,
        outputs,
        steps,
        activeStep,
        passed,
        failed,
        total: steps.length
      };
    }

    let passed = 0;
    let failed = 0;
    let activeRow = -1;
    const rows = level.tests.map((test, index) => {
      const vr = resultRows && resultRows[index] ? resultRows[index] : null;
      const pass = vr ? Boolean(vr.pass) : null;
      if (pass === true) passed++;
      if (pass === false) failed++;
      const active = Boolean(currentInputs) && inputs.every(k => Number(test.inputs[k] ? 1 : 0) === Number(currentInputs[k] ? 1 : 0));
      if (active && activeRow < 0) activeRow = index;
      return {
        index,
        inputs: S.clone(test.inputs),
        expected: S.clone(test.expected),
        actual: vr && vr.actual ? S.clone(vr.actual) : null,
        pass,
        active
      };
    });
    return {
      mode: 'combinational',
      inputs,
      outputs,
      rows,
      activeRow,
      passed,
      failed,
      total: rows.length
    };
  }

  function fallbackRunLevelCheck(circuit, level) {
    return S.verify(S.clone(circuit), level);
  }

  function fallbackSummarize(result, level) {
    const rows = result && Array.isArray(result.rows) ? result.rows : [];
    const total = level && Array.isArray(level.tests) ? level.tests.length : rows.length;
    const passed = rows.filter(r => r.pass).length;
    const failed = rows.filter(r => !r.pass).length;
    const firstFailIdx = rows.findIndex(r => !r.pass);
    const firstFailure = firstFailIdx >= 0 ? {
      index: firstFailIdx,
      label: rows[firstFailIdx].label || '',
      inputs: S.clone(rows[firstFailIdx].inputs),
      expected: S.clone(rows[firstFailIdx].expected),
      actual: S.clone(rows[firstFailIdx].actual)
    } : null;

    const budget = level && level.budget ? { gates: level.budget.gates, delay: level.budget.delay } : { gates: 0, delay: 0 };
    const gates = result && Number.isFinite(result.gates) ? result.gates : 0;
    const delay = result && Number.isFinite(result.delay) ? result.delay : 0;
    const pass = Boolean(result && result.pass);
    const stars = result && Number.isFinite(result.stars) ? result.stars : 0;

    const headline = pass
      ? '通过 · ' + stars + ' 星'
      : failed > 0
        ? '还有 ' + failed + ' 组输出不一致'
        : (result && result.error) || '电路尚未通过检查';

    const details = [];
    if (result && result.error) details.push(result.error);
    if (total > 0) details.push('共验证 ' + total + ' 组，通过 ' + passed + ' 组' + (failed ? '，未通过 ' + failed + ' 组' : '') + '。');

    const starHints = [];
    if (pass) {
      if (gates > budget.gates) starHints.push('门数 ' + gates + ' > 目标 ' + budget.gates);
      if (delay > budget.delay) starHints.push('传播延迟 ' + delay + ' > 目标 ' + budget.delay);
    }

    return { pass, stars, gates, delay, budget, total, passed, failed, firstFailure, headline, details, starHints };
  }

  // ---------- 对外统一桥接（优先调用 window.LogicCore） ----------
  function core() {
    return root.LogicCore || {};
  }

  function createTrace(circuit, options) {
    const c = core();
    if (typeof c.createTrace === 'function') return c.createTrace(S.clone(circuit), options);
    return fallbackCreateTrace(S.clone(circuit), options);
  }

  function buildTruthTable(circuit, options) {
    const c = core();
    const res = typeof c.buildTruthTable === 'function'
      ? c.buildTruthTable(S.clone(circuit), options)
      : fallbackBuildTruthTable(S.clone(circuit), options);
    return S.clone(res);
  }

  function locateActiveRow(table, currentInputs) {
    const c = core();
    if (typeof c.locateActiveRow === 'function') return c.locateActiveRow(table, currentInputs);
    return fallbackLocateActiveRow(table, currentInputs);
  }

  function buildLevelTable(level, verifyResult, currentInputs, options) {
    const c = core();
    const res = typeof c.buildLevelTable === 'function'
      ? c.buildLevelTable(level, verifyResult, currentInputs, options)
      : fallbackBuildLevelTable(level, verifyResult, currentInputs, options);
    return S.clone(res);
  }

  function runLevelCheck(circuit, level) {
    const c = core();
    const res = typeof c.runLevelCheck === 'function'
      ? c.runLevelCheck(S.clone(circuit), level)
      : fallbackRunLevelCheck(circuit, level);
    return S.clone(res);
  }

  function summarize(result, level) {
    const c = core();
    const res = typeof c.summarize === 'function'
      ? c.summarize(result, level)
      : fallbackSummarize(result, level);
    return S.clone(res);
  }

  // 兼容旧版 __game.getTruthTable() 返回格式：
  // { inputs, outputs: string[], rows: [{ inputs, expected, stable }], sequential }
  function legacyTruthTable(circuit) {
    const v2 = buildTruthTable(circuit, { maxInputs: 8 });
    if (v2.code === 'too-many-inputs' || v2.code === 'invalid-circuit') {
      return {
        error: v2.error || '无法生成真值表',
        inputs: v2.inputs || [],
        outputs: [],
        rows: []
      };
    }
    const outputIds = (v2.outputs || []).map(o => typeof o === 'string' ? o : o.id);
    if (v2.sequential) {
      return { sequential: true, inputs: v2.inputs || [], outputs: outputIds, rows: [] };
    }
    return {
      inputs: v2.inputs || [],
      outputs: outputIds,
      rows: (v2.rows || []).map(r => ({
        inputs: r.inputs,
        expected: r.outputs,
        stable: r.stable
      })),
      sequential: false
    };
  }

  root.LuojiUI.coreBridge = {
    MAX_TRACE_SIGNALS,
    hasFeedback,
    listSelectableSignals,
    defaultSignalRefs,
    createTrace,
    buildTruthTable,
    locateActiveRow,
    buildLevelTable,
    runLevelCheck,
    summarize,
    legacyTruthTable
  };
})(window);
