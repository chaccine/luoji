(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  // 移动端/缩放时引脚屏幕像素命中半径保底 24px，拖线吸附半径 28px。
  const PIN_HIT_SCREEN_RADIUS = 24;
  const PIN_SNAP_SCREEN_RADIUS = 28;
  const BODY_PRIORITY_PIN_SCREEN_RADIUS = 14;

  class CircuitEditor {
    constructor(canvas, circuit, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.options = options;
      this.view = { x: 0, y: 0, scale: 1 };
      this.selection = new Set();
      this.selectedWire = -1;
      this.history = [];
      this.future = [];
      this.pointers = new Map();
      this.multiSelect = false;
      this.pendingPin = null;
      this.snapPin = null;
      this.pointer = null;
      this.mode = null;
      this.serial = 0;
      this.running = true;

      this.abort = new AbortController();
      const signal = this.abort.signal;

      canvas.addEventListener('pointerdown', e => this.down(e), { signal });
      canvas.addEventListener('pointermove', e => this.move(e), { signal });
      canvas.addEventListener('pointerup', e => this.up(e), { signal });
      canvas.addEventListener('pointercancel', e => this.up(e, true), { signal });
      // Chrome 移动端已知问题：在 touch-action:none 的画布上触摸拖动后，紧接着的下一次点按不会派发 click，
      // 导致拖线后第一次点「测试」等按钮无响应。对画布 touchmove 调用 preventDefault 可避免该问题；
      // 画布本身已是 touch-action:none，不会因此改变滚动行为。
      canvas.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false, signal });
      canvas.addEventListener('wheel', e => {
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * 0.0015), this.local(e));
      }, { passive: false, signal });

      document.addEventListener('keydown', e => {
        if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target && e.target.tagName || '')) return;
        const key = (e.key || '').toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === 'z') {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
        } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
          e.preventDefault();
          this.redo();
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          this.deleteSelection();
        } else if (e.key === 'Escape') {
          this.pendingPin = null;
          this.snapPin = null;
          this.selection.clear();
          this.selectedWire = -1;
          this.changed(false);
        }
      }, { signal });

      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);

      this.setCircuit(circuit, false);
      this.resize();
      this.fit();
      this.animate();
    }

    destroy() {
      this.running = false;
      this.abort.abort();
      if (this.toolbarAbort) this.toolbarAbort.abort();
      this.resizeObserver.disconnect();
      cancelAnimationFrame(this.frame);
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.width = r.width;
      this.height = r.height;
      this.dpr = Math.min(root.devicePixelRatio || 1, 2);
      this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
      this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    }

    setCircuit(circuit, remember = true) {
      S.validate(circuit);
      if (remember) this.remember();
      this.circuit = S.clone(circuit);
      this.selection.clear();
      this.selectedWire = -1;
      this.pendingPin = null;
      this.snapPin = null;
      this.rebuild();
      this.changed();
    }

    runSettle(event) {
      if (typeof this.options.onSettle === 'function') {
        return this.options.onSettle(this.sim, event);
      }
      return this.sim.settle();
    }

    rebuild() {
      this.sim = new S.Simulator(this.circuit);
      if (typeof this.options.onRebuild === 'function') {
        this.options.onRebuild(this);
      }
      this.runSettle({ type: 'init', label: '初始化' });
      this.signal();
    }

    snapshot() {
      return JSON.stringify(this.circuit);
    }

    remember(snapshot) {
      this.history.push(snapshot || this.snapshot());
      if (this.history.length > 80) this.history.shift();
      this.future = [];
    }

    undo() {
      if (!this.history.length) return false;
      this.future.push(this.snapshot());
      this.circuit = JSON.parse(this.history.pop());
      this.selection.clear();
      this.pendingPin = null;
      this.snapPin = null;
      this.selectedWire = -1;
      this.rebuild();
      this.changed();
      return true;
    }

    redo() {
      if (!this.future.length) return false;
      this.history.push(this.snapshot());
      this.circuit = JSON.parse(this.future.pop());
      this.selection.clear();
      this.pendingPin = null;
      this.snapPin = null;
      this.selectedWire = -1;
      this.rebuild();
      this.changed();
      return true;
    }

    changed(save = true) {
      if (this.options.onChange) this.options.onChange(this, save);
    }

    signal() {
      if (this.options.onSignal) this.options.onSignal(this);
    }

    status(text) {
      if (this.options.onStatus) this.options.onStatus(text);
    }

    feedback() {
      if (this.options.onFeedback) this.options.onFeedback();
    }

    // 尺寸与引脚坐标公式严格遵循契约第 5.4 节，不可更改。
    bounds(p) {
      const sp = S.spec(p);
      if (p.type === 'led') return { w: 52, h: 52 };
      if (S.SOURCE.has(p.type)) return { w: 78, h: 48 };
      if (p.type === 'sevenseg') return { w: 91, h: 154 };
      return {
        w: p.type === 'custom' ? 108 : 88,
        h: Math.max(66, Math.max(sp.inputs, sp.outputs) * 24 + 18)
      };
    }

    pins(p) {
      const sp = S.spec(p);
      const { w, h } = this.bounds(p);
      const pins = [];
      for (const [kind, count] of [['in', sp.inputs], ['out', sp.outputs]]) {
        for (let pin = 0; pin < count; pin++) {
          pins.push({
            part: p.id,
            pin,
            kind,
            x: p.x + (kind === 'in' ? -8 : w + 8),
            y: p.y + h * (pin + 1) / (count + 1)
          });
        }
      }
      return pins;
    }

    endpoint(end, kind) {
      const p = this.circuit.parts.find(item => item.id === end.part);
      return p && this.pins(p).find(q => q.kind === kind && q.pin === end.pin);
    }

    local(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    world(pos) {
      return {
        x: (pos.x - this.view.x) / this.view.scale,
        y: (pos.y - this.view.y) / this.view.scale
      };
    }

    // 引脚命中：屏幕像素保底 24px；非连线状态若点击在元件中心远离引脚处，优先选中/切换元件。
    hitPin(pos, opts = {}) {
      const scale = Math.max(0.05, this.view.scale);
      const screenRadius = opts.screenRadius || PIN_HIT_SCREEN_RADIUS;
      const worldRadius = Math.max(14, screenRadius / scale);
      const oppositeOf = opts.oppositeOf || null;

      let hit = null;
      let best = worldRadius;

      for (const p of this.circuit.parts) {
        for (const q of this.pins(p)) {
          if (oppositeOf && q.kind === oppositeOf.kind) continue;
          const d = Math.hypot(q.x - pos.x, q.y - pos.y);
          if (d < best) {
            hit = q;
            best = d;
          }
        }
      }

      if (hit && !oppositeOf) {
        const part = this.hitPart(pos);
        if (part && best * scale > BODY_PRIORITY_PIN_SCREEN_RADIUS) {
          return null;
        }
      }
      return hit;
    }

    hitPart(pos) {
      return [...this.circuit.parts].reverse().find(p => {
        const b = this.bounds(p);
        return pos.x >= p.x && pos.x <= p.x + b.w && pos.y >= p.y && pos.y <= p.y + b.h;
      });
    }

    wirePoints(w) {
      const a = this.endpoint(w.from, 'out');
      const b = this.endpoint(w.to, 'in');
      if (!a || !b) return [];
      if (b.x >= a.x + 25) {
        const mid = (a.x + b.x) / 2;
        return [a, { x: mid, y: a.y }, { x: mid, y: b.y }, b];
      }
      const midY = Math.max(a.y, b.y) + 35 + (w.to.pin || 0) * 8;
      return [
        a,
        { x: a.x + 22, y: a.y },
        { x: a.x + 22, y: midY },
        { x: b.x - 22, y: midY },
        { x: b.x - 22, y: b.y },
        b
      ];
    }

    hitWire(pos) {
      let best = Math.max(8, 12 / Math.max(0.1, this.view.scale));
      let index = -1;
      this.circuit.wires.forEach((w, i) => {
        const pts = this.wirePoints(w);
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1];
          const b = pts[k];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const t = clamp(((pos.x - a.x) * dx + (pos.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
          const d = Math.hypot(pos.x - (a.x + t * dx), pos.y - (a.y + t * dy));
          if (d < best) {
            best = d;
            index = i;
          }
        }
      });
      return index;
    }

    placePart(type, x, y, extra = {}) {
      const pos = this.world({ x: this.width / 2, y: this.height / 2 });
      let id;
      do {
        id = '元件' + ++this.serial;
      } while (this.circuit.parts.some(p => p.id === id));

      const p = {
        id,
        type,
        x: Number.isFinite(x) ? x : pos.x - 40 + (this.serial % 3) * 18,
        y: Number.isFinite(y) ? y : pos.y - 30 + (this.serial % 4) * 18,
        ...S.clone(extra)
      };
      S.validate({ parts: [...this.circuit.parts, p], wires: this.circuit.wires });
      this.remember();
      this.circuit.parts.push(p);
      this.selection = new Set([p.id]);
      this.selectedWire = -1;
      this.rebuild();
      this.changed();
      this.feedback();
      return S.clone(p);
    }

    wire(from, to) {
      if (from.kind === 'in' || to.kind === 'out') [from, to] = [to, from];
      const a = { part: from.part, pin: Number(from.pin || 0) };
      const b = { part: to.part, pin: Number(to.pin || 0) };
      const next = S.clone(this.circuit);
      next.wires = next.wires.filter(w => !(w.to.part === b.part && w.to.pin === b.pin));
      next.wires.push({ from: a, to: b });
      S.validate(next);
      this.remember();
      this.circuit = next;
      this.pendingPin = null;
      this.snapPin = null;
      this.rebuild();
      this.changed();
      this.feedback();
      return true;
    }

    deleteSelection() {
      const fixed = new Set(this.options.fixed || []);
      const remove = new Set([...this.selection].filter(id => !fixed.has(id)));
      if (!remove.size && this.selectedWire < 0) {
        if (this.selection.size) {
          this.status(root.LuojiUI.COPY.editor.fixedPartWarning);
        }
        return false;
      }
      this.remember();
      this.circuit.parts = this.circuit.parts.filter(p => !remove.has(p.id));
      this.circuit.wires = this.circuit.wires.filter((w, i) =>
        i !== this.selectedWire && !remove.has(w.from.part) && !remove.has(w.to.part)
      );
      this.selection.clear();
      this.selectedWire = -1;
      this.pendingPin = null;
      this.snapPin = null;
      this.rebuild();
      this.changed();
      return true;
    }

    deleteWire(index) {
      this.selectedWire = index;
      this.selection.clear();
      return this.deleteSelection();
    }

    toggle(id, value) {
      const p = this.circuit.parts.find(item => item.id === id);
      if (!p || !S.SOURCE.has(p.type)) return false;
      p.value = value === undefined ? 1 - this.sim.read(id) : Number(!!value);
      this.sim.setInput(id, p.value);
      this.runSettle({ type: 'input', label: (p.label || id) + '=' + p.value });
      this.signal();
      this.changed();
      this.feedback();
      return true;
    }

    // 批量设置电路输入（如点击真值表行），只触发一次传播记录。
    setInputs(values, eventLabel = '真值表切换') {
      if (!values || typeof values !== 'object') return false;
      let changedAny = false;
      for (const [id, val] of Object.entries(values)) {
        const p = this.circuit.parts.find(item => item.id === id);
        if (!p || !S.SOURCE.has(p.type)) continue;
        p.value = val ? 1 : 0;
        this.sim.setInput(id, p.value);
        changedAny = true;
      }
      if (!changedAny) return false;
      this.runSettle({ type: 'input', label: eventLabel });
      this.signal();
      this.changed();
      this.feedback();
      return true;
    }

    tickClocks() {
      const clocks = this.circuit.parts.filter(p => p.type === 'clock');
      if (!clocks.length) return;
      for (const p of clocks) {
        p.value = 1 - this.sim.read(p.id);
        this.sim.setInput(p.id, p.value);
      }
      this.runSettle({ type: 'clock', label: '时钟' });
      this.signal();
    }

    step() {
      this.sim.step();
      if (typeof this.options.onStep === 'function') {
        this.options.onStep(this.sim);
      }
      this.signal();
      return this.sim.getState();
    }

    updatePart(id, changes) {
      const p = this.circuit.parts.find(item => item.id === id);
      if (!p) return;
      const allowed = {};
      if ('label' in changes) allowed.label = String(changes.label).slice(0, 30);
      if ('delay' in changes) allowed.delay = Number(changes.delay);
      const next = S.clone(this.circuit);
      Object.assign(next.parts.find(item => item.id === id), allowed);
      S.validate(next);
      this.remember();
      this.circuit = next;
      this.rebuild();
      this.changed();
    }

    zoom(factor, anchor = { x: this.width / 2, y: this.height / 2 }) {
      const world = this.world(anchor);
      this.view.scale = clamp(this.view.scale * factor, 0.15, 3);
      this.view.x = anchor.x - world.x * this.view.scale;
      this.view.y = anchor.y - world.y * this.view.scale;
    }

    fit() {
      if (!this.width || !this.height) return;
      const parts = this.circuit.parts;
      const minX = parts.length ? Math.min(...parts.map(p => p.x)) - 35 : 0;
      const minY = parts.length ? Math.min(...parts.map(p => p.y)) - 50 : 0;
      const maxX = parts.length ? Math.max(650, ...parts.map(p => p.x + this.bounds(p).w)) + 35 : 700;
      const maxY = parts.length ? Math.max(400, ...parts.map(p => p.y + this.bounds(p).h)) + 65 : 500;
      const scale = clamp(Math.min(this.width / (maxX - minX), this.height / (maxY - minY)), 0.15, 1.25);
      this.view = {
        scale,
        x: (this.width - (maxX - minX) * scale) / 2 - minX * scale,
        y: (this.height - (maxY - minY) * scale) / 2 - minY * scale
      };
    }

    down(e) {
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      if (typeof this.canvas.focus === 'function') this.canvas.focus({ preventScroll: true });
      if (typeof this.canvas.setPointerCapture === 'function') {
        try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }

      const pos = this.local(e);
      this.pointers.set(e.pointerId, pos);

      if (this.pointers.size === 2) {
        if (this.heldButton) {
          this.toggle(this.heldButton, 0);
          this.heldButton = null;
        }
        if (this.mode === 'move' && this.dragSnapshot !== this.snapshot()) {
          this.remember(this.dragSnapshot);
        }
        const [a, b] = [...this.pointers.values()];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.pinch = {
          distance: Math.hypot(a.x - b.x, a.y - b.y),
          scale: this.view.scale,
          anchor: this.world(mid)
        };
        this.mode = 'pinch';
        this.pendingPin = null;
        this.snapPin = null;
        return;
      }

      const point = this.world(pos);
      this.pointer = point;
      this.start = pos;
      this.moved = false;

      const pin = this.pendingPin
        ? this.hitPin(point, { oppositeOf: this.pendingPin, screenRadius: PIN_SNAP_SCREEN_RADIUS }) ||
          this.hitPin(point, { screenRadius: PIN_HIT_SCREEN_RADIUS })
        : this.hitPin(point, { screenRadius: PIN_HIT_SCREEN_RADIUS });

      if (pin && e.button === 0) {
        if (this.pendingPin && pin.kind !== this.pendingPin.kind) {
          try {
            this.wire(this.pendingPin, pin);
          } catch (error) {
            this.status(error.message);
          }
          this.mode = null;
          return;
        }
        this.pendingPin = pin;
        this.snapPin = null;
        this.mode = 'wire';
        return;
      }

      this.pendingPin = null;
      this.snapPin = null;

      const part = e.button === 0 && this.hitPart(point);
      if (part) {
        this.selectedWire = -1;
        if (this.multiSelect || e.shiftKey) {
          if (this.selection.has(part.id)) this.selection.delete(part.id);
          else this.selection.add(part.id);
          this.mode = 'select';
          this.changed(false);
          return;
        }
        if (!this.selection.has(part.id)) this.selection = new Set([part.id]);
        this.mode = 'move';
        this.dragPart = part.id;
        this.dragSnapshot = this.snapshot();
        this.origins = this.circuit.parts
          .filter(p => this.selection.has(p.id))
          .map(p => ({ id: p.id, x: p.x, y: p.y }));
        if (part.type === 'button') {
          this.heldButton = part.id;
          this.toggle(part.id, 1);
        }
        this.changed(false);
        return;
      }

      const wire = this.hitWire(point);
      this.selection.clear();
      this.selectedWire = wire;
      this.mode = 'pan';
      this.startView = { ...this.view };
      this.changed(false);
    }

    move(e) {
      const pos = this.local(e);
      this.pointer = this.world(pos);

      if (this.pendingPin && this.mode === 'wire') {
        this.snapPin = this.hitPin(this.pointer, {
          oppositeOf: this.pendingPin,
          screenRadius: PIN_SNAP_SCREEN_RADIUS
        });
      }

      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, pos);

      if (this.mode === 'pinch' && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.view.scale = clamp(
          this.pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, this.pinch.distance),
          0.15,
          3
        );
        this.view.x = mid.x - this.pinch.anchor.x * this.view.scale;
        this.view.y = mid.y - this.pinch.anchor.y * this.view.scale;
        return;
      }

      if (!this.start) return;
      const dx = pos.x - this.start.x;
      const dy = pos.y - this.start.y;
      if (Math.hypot(dx, dy) > 5) this.moved = true;

      if (this.mode === 'move' && this.moved) {
        for (const origin of this.origins) {
          const p = this.circuit.parts.find(item => item.id === origin.id);
          if (p) {
            p.x = origin.x + dx / this.view.scale;
            p.y = origin.y + dy / this.view.scale;
          }
        }
      }
      if (this.mode === 'pan') {
        this.view.x = this.startView.x + dx;
        this.view.y = this.startView.y + dy;
      }
    }

    up(e, cancelled = false) {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);

      if (this.heldButton) {
        this.toggle(this.heldButton, 0);
        this.heldButton = null;
      }
      if (this.mode === 'pinch') {
        if (!this.pointers.size) {
          this.mode = null;
          this.changed();
        }
        return;
      }
      if (cancelled) {
        if (this.mode === 'move') {
          this.circuit = JSON.parse(this.dragSnapshot);
          this.rebuild();
        }
        this.pendingPin = null;
        this.snapPin = null;
        this.mode = null;
        this.changed();
        return;
      }
      if (this.mode === 'wire' && this.pendingPin) {
        const dropPos = this.world(this.local(e));
        const pin = this.snapPin || this.hitPin(dropPos, {
          oppositeOf: this.pendingPin,
          screenRadius: PIN_SNAP_SCREEN_RADIUS
        });
        if (pin && pin.kind !== this.pendingPin.kind) {
          try {
            this.wire(this.pendingPin, pin);
          } catch (error) {
            this.status(error.message);
          }
        } else if (this.moved) {
          this.pendingPin = null;
          this.status(root.LuojiUI.COPY.editor.wireDropError);
        } else {
          this.status(root.LuojiUI.COPY.editor.wireSelectedHint);
        }
        this.snapPin = null;
      }
      if (this.mode === 'move') {
        if (this.moved) {
          this.remember(this.dragSnapshot);
          this.changed();
        } else {
          const p = this.circuit.parts.find(item => item.id === this.dragPart);
          if (p && (p.type === 'switch' || p.type === 'clock')) {
            this.toggle(p.id);
          }
        }
      }
      this.mode = null;
    }

    path(points) {
      const c = this.ctx;
      if (!points.length) return;
      c.beginPath();
      c.moveTo(points[0].x, points[0].y);
      points.slice(1).forEach(p => c.lineTo(p.x, p.y));
    }

    rect(x, y, w, h, r = 6) {
      const c = this.ctx;
      c.beginPath();
      if (typeof c.roundRect === 'function') {
        c.roundRect(x, y, w, h, r);
      } else {
        c.rect(x, y, w, h);
      }
    }

    drawPart(p) {
      const c = this.ctx;
      const b = this.bounds(p);
      const selected = this.selection.has(p.id);
      const v = this.sim.read(p.id);
      const label = p.label || S.spec(p).name;

      c.save();
      if (selected) {
        this.rect(p.x - 7, p.y - 7, b.w + 14, b.h + 14, 11);
        c.fillStyle = '#d8a05216';
        c.fill();
        c.strokeStyle = '#bb8844';
        c.lineWidth = 1.5 / this.view.scale;
        c.setLineDash([4, 3]);
        c.stroke();
        c.setLineDash([]);
      }

      for (const pin of this.pins(p)) {
        const isPending = this.pendingPin &&
          this.pendingPin.part === p.id &&
          this.pendingPin.kind === pin.kind &&
          this.pendingPin.pin === pin.pin;
        const isCandidate = this.pendingPin && pin.kind !== this.pendingPin.kind;
        const isSnapped = this.snapPin &&
          this.snapPin.part === p.id &&
          this.snapPin.kind === pin.kind &&
          this.snapPin.pin === pin.pin;

        c.fillStyle = '#bbaa8c';
        c.strokeStyle = '#928567';
        c.lineWidth = 0.7;
        this.rect(pin.kind === 'in' ? pin.x : pin.x - 8, pin.y - 3.5, 8, 7, 1);
        c.fill();
        c.stroke();

        c.beginPath();
        c.arc(pin.x, pin.y, isSnapped ? 5.5 : 4, 0, Math.PI * 2);
        c.fillStyle = isSnapped ? '#f5b35c' : '#e8dcc6';
        c.fill();
        c.stroke();

        if (isCandidate && !isSnapped) {
          c.beginPath();
          c.arc(pin.x, pin.y, 8 / Math.max(0.5, this.view.scale), 0, Math.PI * 2);
          c.strokeStyle = '#647c5560';
          c.lineWidth = 1.5 / Math.max(0.5, this.view.scale);
          c.stroke();
        }
        if (isSnapped) {
          c.beginPath();
          c.arc(pin.x, pin.y, 12 / Math.max(0.5, this.view.scale), 0, Math.PI * 2);
          c.fillStyle = '#e89b4b2a';
          c.fill();
          c.strokeStyle = '#c78132';
          c.lineWidth = 2.2 / Math.max(0.5, this.view.scale);
          c.stroke();
        }
        if (isPending) {
          c.beginPath();
          c.arc(pin.x, pin.y, 9, 0, Math.PI * 2);
          c.strokeStyle = '#c78132';
          c.lineWidth = 2;
          c.stroke();
        }
      }

      c.shadowColor = '#38332638';
      c.shadowBlur = 7;
      c.shadowOffsetY = 3;

      if (S.SOURCE.has(p.type)) {
        this.rect(p.x, p.y, b.w, b.h, 9);
        c.fillStyle = '#fffdf7';
        c.fill();
        c.shadowColor = 'transparent';
        c.strokeStyle = '#cec3ae';
        c.lineWidth = 1;
        c.stroke();

        this.rect(p.x + 10, p.y + 15, 31, 18, 9);
        c.fillStyle = v ? '#df974a' : '#d4cdbf';
        c.fill();

        c.beginPath();
        c.arc(p.x + (v ? 32 : 19), p.y + 24, 6.5, 0, Math.PI * 2);
        c.fillStyle = '#fffdf9';
        c.fill();

        c.font = '600 11px sans-serif';
        c.fillStyle = '#8c7c64';
        c.textAlign = 'center';
        c.fillText(p.type === 'clock' ? '时钟' : p.type === 'button' ? '按' : String(v), p.x + 59, p.y + 28);
        c.fillStyle = '#7b806b';
        c.font = '11px sans-serif';
        c.fillText(label, p.x + b.w / 2, p.y - 10);
      } else if (p.type === 'led') {
        c.beginPath();
        c.arc(p.x + 26, p.y + 25, 20, 0, Math.PI * 2);
        const g = c.createRadialGradient(p.x + 20, p.y + 18, 2, p.x + 26, p.y + 25, 22);
        g.addColorStop(0, v ? '#fff4d9' : '#eeeae0');
        g.addColorStop(0.48, v ? '#ffc67d' : '#d5cec1');
        g.addColorStop(1, v ? '#ce8136' : '#b3b09e');
        c.fillStyle = g;
        if (v) {
          c.shadowColor = '#ef9a4160';
          c.shadowBlur = 19;
        }
        c.fill();
        c.shadowColor = 'transparent';
        c.strokeStyle = v ? '#d49b55' : '#b8baa7';
        c.lineWidth = 1;
        c.stroke();

        c.fillStyle = '#77816b';
        c.font = '11px sans-serif';
        c.textAlign = 'center';
        c.fillText(label, p.x + 26, p.y + 65);
      } else {
        const g = c.createLinearGradient(p.x, p.y, p.x + b.w, p.y + b.h);
        g.addColorStop(0, '#363735');
        g.addColorStop(1, '#1e201e');
        this.rect(p.x, p.y, b.w, b.h, 6);
        c.fillStyle = g;
        c.fill();
        c.shadowColor = 'transparent';
        c.strokeStyle = '#45473f';
        c.lineWidth = 1;
        c.stroke();

        c.beginPath();
        c.moveTo(p.x + 7, p.y + 1.5);
        c.lineTo(p.x + b.w - 7, p.y + 1.5);
        c.strokeStyle = '#ffffff12';
        c.stroke();

        c.beginPath();
        c.arc(p.x + 8, p.y + 8, 3, 0, Math.PI * 2);
        c.fillStyle = '#171916';
        c.fill();

        if (p.type === 'sevenseg') {
          this.drawSeven(p, b);
        } else {
          c.textAlign = 'center';
          c.fillStyle = p.type === 'custom' ? '#e0b678' : '#dfd7c8';
          c.font = '600 12px sans-serif';
          const title = label.length > 8 ? label.slice(0, 7) + '…' : label;
          c.fillText(title, p.x + b.w / 2, p.y + b.h / 2 + 1);
          c.font = '8px sans-serif';
          c.fillStyle = '#9a9586';
          c.fillText(p.type === 'custom' ? '封装电路' : '延迟 ' + (p.delay || 1), p.x + b.w / 2, p.y + b.h / 2 + 17);

          if (p.type === 'custom') {
            c.font = '7px sans-serif';
            c.fillStyle = '#b8af9c';
            for (const pin of this.pins(p)) {
              const id = (pin.kind === 'in' ? p.chip.inputs : p.chip.outputs)[pin.pin];
              const part = p.chip.circuit.parts.find(q => q.id === id);
              c.textAlign = pin.kind === 'in' ? 'left' : 'right';
              c.fillText((part && (part.label || id) || id).slice(0, 4), p.x + (pin.kind === 'in' ? 4 : b.w - 4), pin.y + 2);
            }
          }
        }
      }
      c.restore();
    }

    drawSeven(p, b) {
      const c = this.ctx;
      const segs = this.sim.readInputs(p.id);
      const x = p.x + 27;
      const y = p.y + 30;
      const positions = [
        [x, y, 34, 5],
        [x + 32, y + 5, 5, 35],
        [x + 32, y + 45, 5, 35],
        [x, y + 80, 34, 5],
        [x - 3, y + 45, 5, 35],
        [x - 3, y + 5, 5, 35],
        [x, y + 40, 34, 5]
      ];
      positions.forEach(([sx, sy, w, h], i) => {
        c.fillStyle = segs[i] ? '#f3b064' : '#484334';
        this.rect(sx, sy, w, h, 2);
        c.fill();
      });
      c.fillStyle = '#a89c84';
      c.textAlign = 'center';
      c.font = '9px sans-serif';
      c.fillText(p.label || '数码管', p.x + b.w / 2, p.y + b.h - 12);
      c.textAlign = 'left';
      c.font = '7px sans-serif';
      ['上', '右上', '右下', '下', '左下', '左上', '中'].forEach((s, i) => {
        c.fillText(s, p.x + 4, p.y + b.h * (i + 1) / 8 + 2);
      });
    }

    draw(now) {
      const c = this.ctx;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.width, this.height);
      c.fillStyle = '#e3ebdc';
      c.fillRect(0, 0, this.width, this.height);

      const spacing = Math.max(10, 20 * this.view.scale);
      c.fillStyle = '#8c9e7d48';
      for (let x = this.view.x % spacing; x < this.width; x += spacing) {
        for (let y = this.view.y % spacing; y < this.height; y += spacing) {
          c.beginPath();
          c.arc(x, y, 0.7, 0, Math.PI * 2);
          c.fill();
        }
      }
      for (const x of [10, this.width - 10]) {
        for (const y of [10, this.height - 10]) {
          c.beginPath();
          c.arc(x, y, 3, 0, Math.PI * 2);
          c.strokeStyle = '#b1c1a5';
          c.lineWidth = 1;
          c.stroke();
        }
      }

      c.save();
      c.translate(this.view.x, this.view.y);
      c.scale(this.view.scale, this.view.scale);
      c.lineJoin = 'round';
      c.lineCap = 'round';

      const reducedMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.circuit.wires.forEach((w, index) => {
        const on = this.sim.read(w.from.part, w.from.pin);
        const pts = this.wirePoints(w);
        this.path(pts);
        c.strokeStyle = index === this.selectedWire ? '#ac7440' : on ? '#e79b49' : '#a7ac9a';
        c.lineWidth = index === this.selectedWire ? 5 : 2.5;
        if (on) {
          c.shadowColor = '#e39b4c50';
          c.shadowBlur = 7;
        }
        c.stroke();
        c.shadowColor = 'transparent';
        if (on && !reducedMotion) {
          this.path(pts);
          c.strokeStyle = '#ffdaa08a';
          c.lineWidth = 1.2;
          c.setLineDash([3, 17]);
          c.lineDashOffset = -now / 65;
          c.stroke();
          c.setLineDash([]);
        }
      });

      for (const p of this.circuit.parts) this.drawPart(p);

      if (this.pendingPin && this.pointer) {
        const target = this.snapPin || this.pointer;
        const midX = (this.pendingPin.x + target.x) / 2;
        this.path([this.pendingPin, { x: midX, y: this.pendingPin.y }, { x: midX, y: target.y }, target]);
        c.strokeStyle = this.snapPin ? '#d47f2a' : '#c68a43';
        c.lineWidth = this.snapPin ? 2.6 : 2;
        c.setLineDash([5, 4]);
        c.stroke();
        c.setLineDash([]);
      }

      c.restore();
    }

    animate(now = 0) {
      if (!this.running) return;
      if (!this.lastDraw || now - this.lastDraw > 30) {
        this.draw(now);
        this.lastDraw = now;
      }
      this.frame = requestAnimationFrame(t => this.animate(t));
    }
  }

  root.LuojiUI.CircuitEditor = CircuitEditor;
})(window);
