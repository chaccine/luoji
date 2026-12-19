(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LogicSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TYPES = {
    switch: { name: '开关', inputs: 0, outputs: 1 },
    button: { name: '按钮', inputs: 0, outputs: 1 },
    clock: { name: '时钟', inputs: 0, outputs: 1 },
    led: { name: '指示灯', inputs: 1, outputs: 0 },
    sevenseg: { name: '数码管', inputs: 7, outputs: 0 },
    NOT: { name: '非门', inputs: 1, outputs: 1 },
    AND: { name: '与门', inputs: 2, outputs: 1 },
    OR: { name: '或门', inputs: 2, outputs: 1 },
    NAND: { name: '与非门', inputs: 2, outputs: 1 },
    NOR: { name: '或非门', inputs: 2, outputs: 1 },
    XOR: { name: '异或门', inputs: 2, outputs: 1 },
    XNOR: { name: '同或门', inputs: 2, outputs: 1 },
    buffer: { name: '缓冲器', inputs: 1, outputs: 1 }
  };
  const SOURCE = new Set(['switch', 'button', 'clock']);
  const clone = data => JSON.parse(JSON.stringify(data));
  const bit = n => n ? 1 : 0;
  function spec(part) {
    if (part.type === 'custom') {
      if (!part.chip || !Array.isArray(part.chip.inputs) || !Array.isArray(part.chip.outputs)) throw new Error('自制芯片缺少接口');
      return { name: part.chip.name || '自制芯片', inputs: part.chip.inputs.length, outputs: part.chip.outputs.length };
    }
    if (!Object.prototype.hasOwnProperty.call(TYPES, part.type)) throw new Error('未知元件类型：' + part.type);
    return TYPES[part.type];
  }
  function validate(circuit, depth = 0, budget = { count: 0 }) {
    if (depth > 12) throw new Error('芯片嵌套超过 12 层');
    if (!circuit || !Array.isArray(circuit.parts) || !Array.isArray(circuit.wires)) throw new Error('电路需要元件与导线列表');
    budget.count += circuit.parts.length;
    if (budget.count > 4000 || circuit.wires.length > 12000) throw new Error('电路过大');
    const ids = new Map();
    for (const p of circuit.parts) {
      if (typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw new Error('元件编号无效或重复');
      spec(p); ids.set(p.id, p);
      if (p.delay !== undefined && (!Number.isInteger(p.delay) || p.delay < 1 || p.delay > 100)) throw new Error('门延迟应在 1～100 之间');
      if (p.type === 'custom') {
        validate(p.chip.circuit, depth + 1, budget);
        if (new Set(p.chip.inputs).size !== p.chip.inputs.length || new Set(p.chip.outputs).size !== p.chip.outputs.length) throw new Error('芯片接口不能重复');
        for (const id of p.chip.inputs) if (!p.chip.circuit.parts.some(q => q.id === id && SOURCE.has(q.type))) throw new Error('芯片输入接口无效');
        for (const id of p.chip.outputs) if (!p.chip.circuit.parts.some(q => q.id === id && q.type === 'led')) throw new Error('芯片输出接口无效');
      }
    }
    const driven = new Set();
    for (const w of circuit.wires) {
      for (const [end, dir] of [[w.from, 'outputs'], [w.to, 'inputs']]) {
        if (!end || !ids.has(end.part) || !Number.isInteger(end.pin) || end.pin < 0 || end.pin >= spec(ids.get(end.part))[dir]) throw new Error('导线引脚无效');
      }
      const key = JSON.stringify([w.to.part, w.to.pin]);
      if (driven.has(key)) throw new Error('一个输入引脚只能连接一根导线');
      driven.add(key);
    }
    return true;
  }
  function flatten(circuit) {
    validate(circuit);
    const nodes = [], wires = [], exposed = new Map();
    let serial = 0;
    function visit(c, externalInputs) {
      const ports = new Map();
      for (const p of c.parts) {
        if (p.type === 'custom') {
          const sub = visit(p.chip.circuit, new Set(p.chip.inputs));
          ports.set(p.id, { ins: p.chip.inputs.map(id => sub.get(id).ins[0]), outs: p.chip.outputs.map(id => sub.get(id).outs[0]) });
        } else {
          const id = 'n' + serial++;
          const type = externalInputs && externalInputs.has(p.id) ? 'buffer' : p.type;
          const s = TYPES[type];
          const n = { ...p, id, originalId: p.id, type, delay: p.delay || 1 };
          nodes.push(n);
          ports.set(p.id, { ins: Array.from({ length: s.inputs }, (_, pin) => ({ part: id, pin })), outs: Array.from({ length: Math.max(1, s.outputs, type === 'sevenseg' ? 7 : 0) }, (_, pin) => ({ part: id, pin })) });
        }
      }
      for (const w of c.wires) wires.push({ from: ports.get(w.from.part).outs[w.from.pin], to: ports.get(w.to.part).ins[w.to.pin] });
      return ports;
    }
    for (const [id, ports] of visit(circuit)) exposed.set(id, ports);
    return { nodes, wires, exposed };
  }
  function evaluate(type, v) {
    const a = bit(v[0]), b = bit(v[1]);
    switch (type) {
      case 'NOT': return [1 - a];
      case 'AND': return [a & b];
      case 'OR': return [a | b];
      case 'NAND': return [1 - (a & b)];
      case 'NOR': return [1 - (a | b)];
      case 'XOR': return [a ^ b];
      case 'XNOR': return [1 - (a ^ b)];
      case 'sevenseg': return v.map(bit);
      default: return [a];
    }
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  class Simulator {
    constructor(circuit) {
      this.circuit = clone(circuit);
      const f = flatten(circuit);
      this.nodes = f.nodes; this.wires = f.wires; this.exposed = f.exposed;
      this.byId = new Map(this.nodes.map(n => [n.id, n]));
      this.connections = new Map(this.wires.map(w => [w.to.part + ':' + w.to.pin, w.from]));
      this.values = new Map(this.nodes.map(n => [n.id, n.type === 'sevenseg' ? Array(7).fill(0) : [SOURCE.has(n.type) ? bit(n.value) : 0]]));
      this.pending = new Map(); this.time = 0; this.oscillating = false; this.trace = [];
      this.schedule();
    }
    inputs(n) {
      return Array.from({ length: TYPES[n.type].inputs }, (_, pin) => {
        const src = this.connections.get(n.id + ':' + pin);
        return src ? this.values.get(src.part)[src.pin] || 0 : 0;
      });
    }
    schedule() {
      for (const n of this.nodes) {
        if (SOURCE.has(n.type)) continue;
        const desired = evaluate(n.type, this.inputs(n));
        if (same(desired, this.values.get(n.id))) this.pending.delete(n.id);
        else if (!this.pending.has(n.id) || !same(desired, this.pending.get(n.id).value)) this.pending.set(n.id, { at: this.time + (['led', 'sevenseg', 'buffer'].includes(n.type) ? 0 : n.delay), value: desired });
      }
    }
    setInput(id, value) {
      const ports = this.exposed.get(id);
      if (!ports || !SOURCE.has(this.byId.get(ports.outs[0].part).type)) throw new Error('不是可切换的输入：' + id);
      this.values.set(ports.outs[0].part, [bit(value)]);
      this.oscillating = false; this.schedule();
      return this;
    }
    setInputs(values) { for (const [id, value] of Object.entries(values)) this.setInput(id, value); return this; }
    step() {
      if (!this.pending.size) { this.time++; return false; }
      const at = Math.min(...Array.from(this.pending.values(), e => e.at));
      this.time = Math.max(this.time, at);
      for (const [id, event] of this.pending) if (event.at <= this.time) { this.values.set(id, event.value); this.pending.delete(id); }
      this.schedule();
      return true;
    }
    settle(maxEvents = 2000) {
      const seen = new Set(); const start = this.time;
      this.oscillating = false;
      for (let i = 0; this.pending.size; i++) {
        const key = this.nodes.map(n => this.values.get(n.id).join('')).join(',') + '|' + Array.from(this.pending, ([id, e]) => id + ':' + (e.at - this.time) + ':' + e.value.join('')).sort().join(',');
        if (seen.has(key) || i >= maxEvents) { this.oscillating = true; break; }
        seen.add(key); this.step();
      }
      return { stable: !this.oscillating, oscillating: this.oscillating, delay: this.time - start, time: this.time };
    }
    read(id, pin = 0) {
      const p = this.exposed.get(id);
      if (!p || !p.outs[pin]) return 0;
      const end = p.outs[pin]; return this.values.get(end.part)[end.pin] || 0;
    }
    readInputs(id) {
      const p = this.exposed.get(id);
      if (!p) return [];
      return p.ins.map(end => this.inputs(this.byId.get(end.part))[end.pin]);
    }
    getState() {
      return { time: this.time, oscillating: this.oscillating, stable: !this.pending.size,
        values: Object.fromEntries(Array.from(this.exposed, ([id, p]) => [id, p.outs.map((_, pin) => this.read(id, pin))])) };
    }
  }
  function gateCount(circuit) {
    return flatten(circuit).nodes.filter(n => !SOURCE.has(n.type) && !['led', 'sevenseg', 'buffer'].includes(n.type)).length;
  }
  function verify(circuit, level, onRow) {
    let sim;
    try { sim = new Simulator(circuit); } catch (e) { return { pass: false, error: e.message, rows: [], stars: 0 }; }
    const rows = []; let delay = 0;
    const ids = new Set(circuit.parts.map(p => p.id));
    if (level.inputs.some(id => !ids.has(id)) || level.outputs.some(id => !ids.has(id))) return { pass: false, error: '请保留关卡的输入和输出元件', rows, stars: 0 };
    if (level.inputs.some(id => !SOURCE.has(circuit.parts.find(p => p.id === id).type)) || level.outputs.some(id => circuit.parts.find(p => p.id === id).type !== 'led')) return { pass: false, error: '关卡输入必须为开关、按钮或时钟，输出必须为指示灯', rows, stars: 0 };
    for (const row of level.tests) {
      try { sim.setInputs(row.inputs); } catch (e) { return { pass: false, error: e.message, rows, stars: 0 }; }
      const result = sim.settle(); delay = Math.max(delay, result.delay);
      const actual = Object.fromEntries(Object.keys(row.expected).map(id => [id, sim.read(id)]));
      const pass = !result.oscillating && Object.entries(row.expected).every(([id, v]) => actual[id] === v);
      const entry = { inputs: row.inputs, expected: row.expected, actual, pass, delay: result.delay, label: row.label || '' };
      rows.push(entry); if (onRow) onRow(entry, rows.length - 1);
      if (result.oscillating) return { pass: false, error: '检测到振荡，请检查反馈回路', rows, delay, stars: 0 };
    }
    const disconnected = sim.nodes.some(n => TYPES[n.type].inputs && Array.from({ length: TYPES[n.type].inputs }, (_, pin) => !sim.connections.has(n.id + ':' + pin)).some(Boolean));
    const gates = gateCount(circuit);
    const pass = rows.every(r => r.pass) && !disconnected;
    return { pass, rows, gates, delay, error: disconnected ? '还有悬空的输入引脚，请接好所有输入' : pass ? '' : '输出与目标不一致，再检查一下接线', stars: pass ? 1 + Number(gates <= level.budget.gates) + Number(delay <= level.budget.delay) : 0 };
  }
  function packageCircuit(circuit, name, selected) {
    validate(circuit);
    let c = clone(circuit);
    if (selected && selected.length) {
      const set = new Set(selected);
      c.parts = c.parts.filter(p => set.has(p.id));
      c.wires = c.wires.filter(w => set.has(w.from.part) && set.has(w.to.part));
    }
    const inputs = c.parts.filter(p => SOURCE.has(p.type)).map(p => p.id);
    const outputs = c.parts.filter(p => p.type === 'led').map(p => p.id);
    if (!inputs.length || !outputs.length) throw new Error('封装选区需包含输入开关和输出指示灯');
    const drivers = new Set(c.wires.map(w => JSON.stringify([w.to.part, w.to.pin])));
    if (c.parts.some(p => Array.from({ length: spec(p).inputs }, (_, pin) => !drivers.has(JSON.stringify([p.id, pin]))).some(Boolean))) throw new Error('选区有悬空引脚，请同时选中输入、输出及完整电路');
    return { name: String(name || '自制芯片').slice(0, 30), inputs, outputs, circuit: c };
  }
  return { TYPES, SOURCE, spec, validate, flatten, Simulator, verify, gateCount, packageCircuit, clone };
});
