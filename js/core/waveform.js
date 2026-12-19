(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else Object.assign(root.LogicCore ||= {}, factory(root.LogicSim));
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Sim) {
  'use strict';
  const kinds = { switch: 'input', button: 'button', clock: 'clock', led: 'output', sevenseg: 'output' };
  const segments = ['上', '右上', '右下', '下', '左下', '左上', '中'];

  function createTrace(circuit, options = {}) {
    try { Sim.validate(circuit); }
    catch (error) { return { error: error.message }; }

    // 保存顶层可读端口的紧凑快照，换信号时可直接回看，不必重放输入。
    const ports = [], byPart = new Map();
    for (const p of circuit.parts) {
      const kind = kinds[p.type] || 'internal';
      const count = kind === 'output' ? Sim.spec(p).inputs : Sim.spec(p).outputs;
      const indices = [];
      for (let pin = 0; pin < count; pin++) {
        const suffix = p.type === 'sevenseg' ? segments[pin] : p.type === 'custom' && count > 1 ? p.chip.outputs[pin] : '';
        const label = (p.label || p.chip?.name || p.id) + (suffix ? '·' + suffix : '');
        indices.push(ports.length);
        ports.push({ key: p.id + (pin ? ':' + pin : ''), part: p.id, pin, label, kind });
      }
      byPart.set(p.id, indices);
    }
    const defaults = [
      ...ports.filter(s => s.kind === 'input' || s.kind === 'button'),
      ...ports.filter(s => s.kind === 'clock'),
      ...ports.filter(s => s.kind === 'output')
    ];
    const limit = Number.isInteger(options.maxFrames) && options.maxFrames > 0 ? options.maxFrames : 512;
    const history = [];
    let selected, truncated, oscillating = false;

    function setSignals(refs = defaults) {
      const indices = refs.map(ref => {
        const { part, pin = 0 } = typeof ref === 'string' ? { part: ref } : ref;
        return byPart.get(part)?.[pin];
      }).filter(Number.isInteger);
      truncated = indices.length > 16;
      selected = indices.slice(0, 16);
    }
    setSignals(options.signals);

    const signals = () => selected.map(i => ({ ...ports[i] }));
    const values = frame => selected.map(i => frame.bits[i]);
    const snapshot = frame => ({ ...frame.meta, values: values(frame) });
    const frames = () => history.map(snapshot);
    const range = () => ({ start: history[0]?.meta.t ?? 0, end: history.at(-1)?.meta.t ?? 0 });

    function record(sim, event) {
      const t = sim.time;
      const meta = { t };
      if (event?.type) meta.event = event.type;
      if (event?.label !== undefined) meta.label = event.label;
      if (sim.oscillating) meta.oscillating = true;
      const bits = Uint8Array.from(ports, s => sim.read(s.part, s.pin));
      // 同一时刻的显示元件、芯片接口等零延迟更新合并成一帧。
      if (history.at(-1)?.meta.t === t) history.pop();
      history.push({ meta, bits });
      if (history.length > limit) history.shift();
    }

    function captureSettle(sim, event = { type: 'settle' }) {
      sim.oscillating = false;
      record(sim, event);
      // 统计本次采样的不同时间点，包含起始帧，不受历史帧淘汰影响。
      let count = 1;
      function step() {
        const previous = sim.time;
        const advanced = sim.step();
        if (sim.time !== previous) count++;
        record(sim, count === 1 ? event : { type: 'step' });
        return advanced;
      }
      // 只在本次 settle 中观察 step，沿用引擎的队列检查、振荡判定及事件上限。
      const observed = new Proxy(sim, {
        get(target, key) { return key === 'step' ? step : target[key]; }
      });
      const result = observed.settle();
      oscillating = result.oscillating;
      if (oscillating) history.at(-1).meta.oscillating = true;
      return { ...result, frames: count };
    }

    function valueAt(t) {
      if (!history.length) return [];
      let lo = 0, hi = history.length;
      while (lo + 1 < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (history[mid].meta.t <= t) lo = mid;
        else hi = mid;
      }
      return values(history[lo]);
    }

    return {
      get truncated() { return truncated; },
      signals, setSignals, record, captureSettle, frames, valueAt, range,
      oscillating: () => oscillating,
      clear() { history.length = 0; oscillating = false; },
      toJSON() { return { signals: signals(), frames: frames(), range: range(), oscillating }; }
    };
  }
  return { createTrace };
});
