(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};

  // 亮点 1：逻辑时间轴波形面板（基于 LogicCore.createTrace）。
  // 横轴为仿真逻辑时间 t，支持点击/拖动游标读数，以及勾选内部节点（最多 16 路）。
  function createWaveformPanel(getCtx) {
    let cursorTime = null;
    let draggingCursor = false;
    let canvasBound = null;
    let pickerAbort = null;
    let canvasAbort = null;

    function layoutMetrics(trace, canvasWidth) {
      const signals = trace.signals();
      const range = trace.range();
      const left = Math.min(92, Math.max(66, Math.round(canvasWidth * 0.2)));
      const right = canvasWidth - 14;
      const plotWidth = Math.max(60, right - left);
      const minT = range.start;
      const maxT = Math.max(minT + 1, range.end);
      const rowHeight = 32;
      const topPad = 24;
      const bottomPad = 14;
      const height = Math.max(140, topPad + Math.max(1, signals.length) * rowHeight + bottomPad);
      return { signals, range, left, right, plotWidth, minT, maxT, rowHeight, topPad, height };
    }

    function computeTicks(minT, maxT, plotWidth) {
      const span = Math.max(1, maxT - minT);
      const maxTicks = Math.max(2, Math.floor(plotWidth / 46));
      const rawStep = span / maxTicks;
      const step = Math.max(1, Math.ceil(rawStep));
      const ticks = [];
      for (let t = minT; t <= maxT; t += step) ticks.push(t);
      if (ticks[ticks.length - 1] !== maxT) ticks.push(maxT);
      return ticks;
    }

    function renderHTML() {
      const { editor, trace } = getCtx();
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.analysis;
      const CB = root.LuojiUI.coreBridge;
      if (!editor || !trace) return '';

      const available = CB.listSelectableSignals(editor.circuit);
      const activeKeys = new Set(trace.signals().map(s => s.key));
      const truncatedNote = trace.truncated
        ? `<div class="wave-signal-hint" style="color:#b2633e">${C.waveSignalTruncated}</div>`
        : '';

      const chipsHTML = available.map(sig => {
        const checked = activeKeys.has(sig.key);
        const kindTag = sig.kind === 'internal' ? '内' : sig.kind === 'clock' ? '时' : sig.kind === 'output' ? '出' : '入';
        const cls = [
          'wave-signal-chip',
          sig.kind === 'internal' ? 'is-internal' : '',
          checked ? 'is-selected' : ''
        ].filter(Boolean).join(' ');
        return `<label class="${cls}" title="${U.escapeHTML(sig.label)}">
          <input type="checkbox" data-wave-signal="${U.escapeHTML(sig.key)}" data-part="${U.escapeHTML(sig.part)}" data-pin="${sig.pin}" ${checked ? 'checked' : ''}>
          <span>${U.escapeHTML(sig.label.slice(0, 10))}</span>
          <small>${kindTag}</small>
        </label>`;
      }).join('');

      const oscNote = trace.oscillating()
        ? `<div class="wave-osc-note">${C.waveOscNote}</div>`
        : '';

      return `<div class="wave-panel">
        <p class="sub">${C.waveSubtitle}</p>
        <div class="wave-toolbar">
          <span class="wave-range-label" id="wave-range-label">t = 0 .. 0</span>
          <div class="row" style="gap:5px">
            <button class="soft" type="button" data-action="wave-follow">${C.waveFollowLatest}</button>
            <button class="soft" type="button" data-action="wave-reset-signals">${C.waveResetSignals}</button>
            <button class="soft" type="button" data-action="wave-clear">${C.waveClear}</button>
          </div>
        </div>
        ${oscNote}
        <div class="wave-canvas-wrap">
          <canvas id="waveform" class="wave-canvas" aria-label="逻辑时间轴波形"></canvas>
        </div>
        <div class="wave-cursor-readout" id="wave-cursor-readout">${C.waveCursorEmpty}</div>
        <div class="wave-signal-picker">
          <div class="wave-signal-head">
            <span>${C.waveSignalTitle}</span>
            <span class="wave-signal-count" id="wave-signal-count">${activeKeys.size} / ${CB.MAX_TRACE_SIGNALS}</span>
          </div>
          ${truncatedNote}
          <div class="wave-signal-list" id="wave-signal-list">${chipsHTML || '<span class="sub">暂无可选信号</span>'}</div>
        </div>
      </div>`;
    }

    function updateReadout(trace, targetT) {
      const el = root.LuojiUI.utils.$('wave-cursor-readout');
      const rangeEl = root.LuojiUI.utils.$('wave-range-label');
      const countEl = root.LuojiUI.utils.$('wave-signal-count');
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.analysis;
      const CB = root.LuojiUI.coreBridge;
      if (!trace) return;

      const signals = trace.signals();
      const frames = trace.frames();
      const range = trace.range();
      if (rangeEl) {
        rangeEl.textContent = `t = ${range.start} .. ${range.end}（${frames.length} 帧）`;
      }
      if (countEl) {
        countEl.textContent = `${signals.length} / ${CB.MAX_TRACE_SIGNALS}`;
      }
      if (!el) return;
      if (!frames.length || !signals.length) {
        el.innerHTML = `<span class="sub">${C.waveCursorEmpty}</span>`;
        return;
      }
      const values = trace.valueAt(targetT);
      const tLabel = Number.isInteger(targetT) ? String(targetT) : targetT.toFixed(1);
      const chips = signals.map((sig, i) => {
        const v = values[i] ? 1 : 0;
        const cls = [
          'wave-readout-chip',
          v ? 'is-one' : '',
          sig.kind === 'clock' ? 'is-clock' : ''
        ].filter(Boolean).join(' ');
        return `<span class="${cls}">${U.escapeHTML(sig.label.slice(0, 8))}=${v}</span>`;
      }).join('');
      el.innerHTML = `<span class="wave-cursor-time">t = ${tLabel}</span>${chips}`;
    }

    function draw() {
      const U = root.LuojiUI.utils;
      const canvas = U.$('waveform');
      const { trace } = getCtx();
      if (!canvas || !trace) return;

      const rect = canvas.getBoundingClientRect();
      const width = Math.max(240, rect.width || 380);
      const m = layoutMetrics(trace, width);
      const dpr = Math.min(root.devicePixelRatio || 1, 2);

      canvas.style.height = m.height + 'px';
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(m.height * dpr);

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#f5f1e8';
      ctx.fillRect(0, 0, width, m.height);

      const frames = trace.frames();
      const xOf = t => m.left + ((t - m.minT) / Math.max(1, m.maxT - m.minT)) * m.plotWidth;

      // 顶部时间轴刻度线与竖向网格
      const ticks = computeTicks(m.minT, m.maxT, m.plotWidth);
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      for (const tick of ticks) {
        const tx = xOf(tick);
        ctx.strokeStyle = '#e5dccb';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tx, m.topPad - 4);
        ctx.lineTo(tx, m.height - 6);
        ctx.stroke();

        ctx.fillStyle = '#8b7b63';
        ctx.fillText(String(tick), tx, 14);
      }

      if (!m.signals.length) {
        ctx.textAlign = 'left';
        ctx.font = '12px sans-serif';
        ctx.fillStyle = '#8b7b63';
        ctx.fillText(root.LuojiUI.COPY.analysis.waveEmpty, 14, m.topPad + 30);
        updateReadout(trace, 0);
        return;
      }

      // 标记振荡帧背景
      for (let k = 0; k < frames.length; k++) {
        if (!frames[k].oscillating) continue;
        const x1 = xOf(frames[k].t);
        const x2 = k + 1 < frames.length ? xOf(frames[k + 1].t) : m.right;
        ctx.fillStyle = '#b2633e1c';
        ctx.fillRect(x1, m.topPad, Math.max(3, x2 - x1), m.signals.length * m.rowHeight);
      }

      // 逐路绘制阶梯逻辑波形
      const activeCursorT = cursorTime === null
        ? m.range.end
        : U.clamp(cursorTime, m.minT, m.maxT);
      const cursorValues = frames.length ? trace.valueAt(activeCursorT) : [];

      m.signals.forEach((sig, i) => {
        const rowTop = m.topPad + i * m.rowHeight;
        const yHigh = rowTop + 5;
        const yLow = rowTop + m.rowHeight - 9;

        // 左侧信号名
        ctx.textAlign = 'left';
        ctx.font = sig.kind === 'internal' ? 'italic 10px sans-serif' : '10.5px sans-serif';
        ctx.fillStyle = sig.kind === 'clock' ? '#647c55' : sig.kind === 'internal' ? '#7a6f5e' : '#564b3e';
        ctx.fillText(sig.label.slice(0, 7), 8, rowTop + 17);

        // 0 电平基线
        ctx.strokeStyle = '#e0d6c5';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(m.left, yLow);
        ctx.lineTo(m.right, yLow);
        ctx.stroke();

        if (!frames.length) return;

        // 波形折线：水平保持到下一事件时刻，再垂直跳变（体现延迟与毛刺）。
        ctx.strokeStyle = sig.kind === 'clock' ? '#6f8b5d' : sig.kind === 'internal' ? '#8c7760' : '#cc8234';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        for (let k = 0; k < frames.length; k++) {
          const val = frames[k].values[i] ? 1 : 0;
          const x = xOf(frames[k].t);
          const y = val ? yHigh : yLow;
          if (k === 0) {
            ctx.moveTo(x, y);
          } else {
            const prevVal = frames[k - 1].values[i] ? 1 : 0;
            const prevY = prevVal ? yHigh : yLow;
            ctx.lineTo(x, prevY);
            if (prevY !== y) ctx.lineTo(x, y);
          }
        }
        const lastVal = frames[frames.length - 1].values[i] ? 1 : 0;
        const lastY = lastVal ? yHigh : yLow;
        ctx.lineTo(xOf(m.maxT), lastY);
        ctx.stroke();

        // 游标交点圆点
        const cx = xOf(activeCursorT);
        const cy = cursorValues[i] ? yHigh : yLow;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = cursorValues[i] ? '#e89b4b' : '#b2a692';
        ctx.fill();
        ctx.strokeStyle = '#fffdf8';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // 绘制游标竖线
      if (frames.length) {
        const cx = xOf(activeCursorT);
        ctx.strokeStyle = '#c2843d';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, m.topPad - 4);
        ctx.lineTo(cx, m.height - 6);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      updateReadout(trace, activeCursorT);
    }

    function moveCursorByEvent(canvas, e) {
      const { trace } = getCtx();
      if (!trace) return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(240, rect.width || 380);
      const m = layoutMetrics(trace, width);
      const localX = (e.clientX || 0) - rect.left;
      const ratio = root.LuojiUI.utils.clamp((localX - m.left) / m.plotWidth, 0, 1);
      const t = m.minT + ratio * (m.maxT - m.minT);
      // 如果存在靠近的帧事件时刻（容差 0.45 时间单位），自动吸附到该事件时刻。
      const frames = trace.frames();
      let snapped = Math.round(t * 2) / 2;
      for (const f of frames) {
        if (Math.abs(f.t - t) <= Math.max(0.45, (m.maxT - m.minT) * 0.02)) {
          snapped = f.t;
          break;
        }
      }
      cursorTime = snapped;
      draw();
    }

    function bindEvents() {
      const U = root.LuojiUI.utils;
      const canvas = U.$('waveform');
      const list = U.$('wave-signal-list');

      if (canvas && canvas !== canvasBound) {
        if (canvasAbort) canvasAbort.abort();
        canvasAbort = new AbortController();
        canvasBound = canvas;
        const sig = canvasAbort.signal;

        canvas.addEventListener('pointerdown', e => {
          draggingCursor = true;
          if (typeof canvas.setPointerCapture === 'function') {
            try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
          }
          moveCursorByEvent(canvas, e);
        }, { signal: sig });
        canvas.addEventListener('pointermove', e => {
          if (!draggingCursor) return;
          moveCursorByEvent(canvas, e);
        }, { signal: sig });
        canvas.addEventListener('pointerup', () => { draggingCursor = false; }, { signal: sig });
        canvas.addEventListener('pointercancel', () => { draggingCursor = false; }, { signal: sig });
      }

      if (list) {
        if (pickerAbort) pickerAbort.abort();
        pickerAbort = new AbortController();
        const sig = pickerAbort.signal;

        list.addEventListener('change', e => {
          const input = e.target;
          if (!input || !input.dataset || !input.dataset.waveSignal) return;
          const { trace, toast, onSignalsChanged } = getCtx();
          const CB = root.LuojiUI.coreBridge;
          if (!trace) return;

          const current = trace.signals().map(s => ({ key: s.key, part: s.part, pin: s.pin }));
          const key = input.dataset.waveSignal;
          const part = input.dataset.part;
          const pin = Number(input.dataset.pin || 0);

          let next;
          if (input.checked) {
            if (current.length >= CB.MAX_TRACE_SIGNALS && !current.some(s => s.key === key)) {
              input.checked = false;
              toast(root.LuojiUI.COPY.analysis.waveSignalLimitToast);
              return;
            }
            next = current.some(s => s.key === key) ? current : [...current, { key, part, pin }];
          } else {
            next = current.filter(s => s.key !== key);
          }

          const refs = next.map(s => ({ part: s.part, pin: s.pin }));
          trace.setSignals(refs);
          if (typeof onSignalsChanged === 'function') onSignalsChanged(refs);
          cursorTime = null;
          const label = input.parentElement;
          if (label && label.classList && typeof label.classList.toggle === 'function') {
            label.classList.toggle('is-selected', input.checked);
          }
          draw();
        }, { signal: sig });
      }
    }

    function followLatest() {
      cursorTime = null;
      draw();
    }

    function resetSignals() {
      const { editor, trace, onSignalsChanged } = getCtx();
      if (!editor || !trace) return;
      const refs = root.LuojiUI.coreBridge.defaultSignalRefs(editor.circuit);
      trace.setSignals(refs);
      if (typeof onSignalsChanged === 'function') onSignalsChanged(null);
      cursorTime = null;
      return refs;
    }

    function clearTrace() {
      const { editor, trace } = getCtx();
      if (!trace) return;
      trace.clear();
      if (editor && editor.sim) trace.record(editor.sim, { type: 'init', label: '清空后' });
      cursorTime = null;
      draw();
    }

    function destroy() {
      if (canvasAbort) canvasAbort.abort();
      if (pickerAbort) pickerAbort.abort();
      canvasAbort = null;
      pickerAbort = null;
      canvasBound = null;
    }

    return {
      renderHTML,
      bindEvents,
      draw,
      followLatest,
      resetSignals,
      clearTrace,
      destroy
    };
  }

  root.LuojiUI.createWaveformPanel = createWaveformPanel;
})(window);
