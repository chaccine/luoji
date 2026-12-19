(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;
  const L = root.LogicLevels;

  function renderEditorShell(level, store) {
    const U = root.LuojiUI.utils;
    const C = root.LuojiUI.COPY.editor;
    const subText = level
      ? C.levelSub(level.chapter, (level.number - 1) % 6 + 1)
      : C.sandboxSub;
    const titleText = level ? U.escapeHTML(level.title) : C.sandboxTitle;
    const tagText = level
      ? (level.sequential ? C.tagSequential : C.tagCombinational)
      : C.tagSandbox;

    return `<div class="editor-page">
      <header class="editor-head row">
        ${U.iconButton('back', 'back', '返回')}
        <div class="editor-title grow">
          <div class="sub">${subText}</div>
          <h1>${titleText}<span class="tag">${tagText}</span></h1>
        </div>
        <div class="head-actions">
          ${U.iconButton('undo', 'undo', '撤销', 'id="undo-btn"')}
          ${U.iconButton('redo', 'redo', '重做', 'id="redo-btn"')}
          ${U.iconButton('mute', store.settings.muted ? 'mute' : 'sound', '切换声音', 'id="mute-btn"')}
          ${U.iconButton(level ? 'help' : 'sandbox-help', 'help', '帮助与提示')}
        </div>
      </header>
      <div class="goal">
        <span>${level ? C.goalLabel : C.noteLabel}</span>
        <span class="grow">${level ? U.escapeHTML(level.goal) : C.sandboxGoal}</span>
        ${level ? `<button class="text-btn" data-action="principle">${C.principleBtn}</button>` : ''}
      </div>
      <div class="editor-workspace">
        <div class="board-wrap">
          <canvas id="board" tabindex="0" aria-label="${C.boardAria}">${C.boardFallback}</canvas>
          <div class="board-top">
            <span class="tag" id="board-mode">${level?.sequential ? C.boardModeSequential : C.boardModeNormal}</span>
            <span class="board-hint">${C.boardHint}</span>
          </div>
          <div class="board-warning" id="board-warning" role="status"></div>
          <div class="board-bottom">
            <span class="board-metric" id="board-metric">已用 0 门 · 等待连接</span>
            <div class="zoom">
              <button data-action="zoom-out" aria-label="缩小">−</button>
              <button data-action="fit" class="fit" aria-label="适应画布">适应</button>
              <button data-action="zoom-in" aria-label="放大">＋</button>
            </div>
          </div>
        </div>
        <aside class="side-panel">
          <section class="panel-section card">
            <div class="row spread"><h3>${C.observeTitle}</h3><span class="sub">${C.observeLive}</span></div>
            <div id="signal-lights" class="signal-lights"></div>
            <p style="margin-top:8px">${C.observeTip}</p>
          </section>
          <section class="panel-section card" id="selection-panel">
            <h3>${C.tipsTitle}</h3>
            <p>${C.tipsBody}</p>
          </section>
          <section class="panel-section card panel-section-analysis">
            <div class="row spread">
              <h3>${C.analysisTitle}</h3>
              <button class="text-btn" data-action="analysis">${C.analysisExpand}</button>
            </div>
            <div id="side-analysis" class="analysis-body"></div>
          </section>
        </aside>
      </div>
      <div class="editor-controls">
        <button class="soft" data-action="select" id="select-btn">${C.multiSelect}</button>
        <button class="soft" data-action="delete">删除</button>
        <button class="soft" data-action="wire-dialog">接线</button>
        <button class="soft mobile-info" data-action="parts">元件</button>
        <span class="separator"></span>
        <button class="soft" data-action="clock" id="clock-btn">${C.clockStart}</button>
        <button class="soft optional" data-action="step-clock">${C.clockStep}</button>
        <button class="soft mobile-info mobile-analysis-btn" data-action="analysis">${level ? '真值表' : '分析'}</button>
        ${level
          ? '<button class="soft optional" data-action="reset">重新搭建</button>'
          : '<button class="soft" data-action="save-dialog">保存</button><button class="soft" data-action="sandbox-menu">更多</button>'}
        <span class="grow"></span>
        <span id="test-status" class="test-status optional">${level ? C.statusWaiting : C.statusAutosave}</span>
      </div>
      <footer class="toolbar-shell">
        <span class="toolbar-label">${level ? C.toolbarLabelLevel : C.toolbarLabelSandbox}</span>
        <div class="toolbar" id="toolbar" aria-label="元件工具栏"></div>
        <button class="primary test-btn" data-action="test" id="test-btn">${level ? C.testBtn : C.packageBtn}</button>
      </footer>
    </div>`;
  }

  function availableParts(level, store) {
    const types = level ? level.allowed : Object.keys(S.TYPES).filter(t => t !== 'buffer');
    const parts = types.map(type => ({ type, name: S.spec({ type }).name }));
    for (const chip of store.chips) {
      if (!level || (chip.level && L.getLevel(chip.level)?.number < level.number)) {
        parts.push({ type: 'custom', name: chip.name, chip });
      }
    }
    return parts;
  }

  function renderToolbar(editor, level, store, onAddPart) {
    const U = root.LuojiUI.utils;
    const toolbar = U.$('toolbar');
    if (!editor || !toolbar) return;

    if (editor.toolbarAbort) editor.toolbarAbort.abort();
    editor.toolbarAbort = new AbortController();
    const signal = editor.toolbarAbort.signal;

    const parts = availableParts(level, store);
    toolbar.innerHTML = parts.map((p, i) => `
      <button class="part-tile ${p.type === 'custom' ? 'custom' : ''}" data-part="${i}" aria-label="添加${U.escapeHTML(p.name)}" title="拖入${U.escapeHTML(p.name)}">
        <span class="chip-art">${U.escapeHTML(p.name.length > 5 ? p.name.slice(0, 4) + '…' : p.name)}</span>
        <small>${p.type === 'custom' ? '已封装' : S.SOURCE.has(p.type) ? '输入' : (p.type === 'led' || p.type === 'sevenseg') ? '输出' : '逻辑门'}</small>
      </button>
    `).join('');

    let drag = null;
    let suppressClick = false;

    toolbar.addEventListener('pointerdown', e => {
      const tile = U.getClosest(e.target, '[data-part]');
      if (!tile || e.button !== 0) return;
      suppressClick = false;
      drag = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        tile,
        part: parts[Number(tile.dataset.part)],
        moved: false
      };
    }, { signal });

    root.addEventListener('pointermove', e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      if (Math.abs(e.clientY - drag.y) > 10) {
        drag.moved = true;
        if (typeof drag.tile.setPointerCapture === 'function') {
          try { drag.tile.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const ghost = U.$('drag-ghost');
        if (ghost) {
          ghost.style.display = 'block';
          ghost.style.left = e.clientX + 'px';
          ghost.style.top = e.clientY + 'px';
          ghost.textContent = drag.part.name;
        }
      }
    }, { signal });

    root.addEventListener('pointerup', e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      const data = drag;
      drag = null;
      const ghost = U.$('drag-ghost');
      if (ghost) ghost.style.display = 'none';
      if (!editor) return;
      suppressClick = data.moved || Math.abs(e.clientX - data.x) > 10;
      const rect = editor.canvas.getBoundingClientRect();
      if (data.moved && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const point = editor.world(editor.local(e));
        onAddPart(data.part, point.x - 40, point.y - 25);
      }
    }, { signal });

    root.addEventListener('pointercancel', () => {
      drag = null;
      suppressClick = true;
      const ghost = U.$('drag-ghost');
      if (ghost) ghost.style.display = 'none';
    }, { signal });

    toolbar.addEventListener('click', e => {
      const tile = U.getClosest(e.target, '[data-part]');
      if (!tile) return;
      if (suppressClick && e.detail !== 0) {
        suppressClick = false;
        return;
      }
      onAddPart(parts[Number(tile.dataset.part)]);
    }, { signal });
  }

  function updateSelectionPanel(editor, level) {
    const U = root.LuojiUI.utils;
    const C = root.LuojiUI.COPY.editor;
    const panel = U.$('selection-panel');
    if (!panel || !editor) return;

    const selected = editor.circuit.parts.filter(p => editor.selection.has(p.id));
    if (selected.length) {
      const p = selected[0];
      panel.innerHTML = `<h3>${selected.length > 1 ? '已选 ' + selected.length + ' 个元件' : U.escapeHTML(p.label || S.spec(p).name)}</h3>
        <p>${selected.length > 1 ? '可拖动整组，或在沙盒中封装。' : '点击“编辑”可调整名称与门延迟。'}</p>
        <div class="panel-actions" style="margin-top:10px">
          ${selected.length === 1 ? '<button class="soft" data-action="edit-part">编辑</button>' : ''}
          <button class="soft" data-action="delete">删除</button>
          ${!level ? '<button class="soft" data-action="package-dialog">封装选区</button>' : ''}
        </div>`;
    } else if (editor.selectedWire >= 0) {
      panel.innerHTML = `<h3>已选中导线</h3>
        <p>删除后可以重新连接。输入引脚只能接收一个信号，输出可以分叉。</p>
        <button class="soft" data-action="delete" style="margin-top:10px">删除导线</button>`;
    } else {
      panel.innerHTML = `<h3>${C.tipsTitle}</h3><p>${C.tipsBody}</p>`;
    }
  }

  function updateSignalLights(editor, level) {
    const U = root.LuojiUI.utils;
    const C = root.LuojiUI.COPY.editor;
    const lights = U.$('signal-lights');
    if (!lights || !editor) return;

    const state = editor.sim.getState();
    const indicators = editor.circuit.parts.filter(p => S.SOURCE.has(p.type) || p.type === 'led');
    lights.innerHTML = indicators.map(p => {
      const on = Boolean(state.values[p.id]?.[0]);
      return `<span class="signal-light ${on ? 'on' : ''}"><i></i>${U.escapeHTML(p.label || p.id)} <b>${on ? 1 : 0}</b></span>`;
    }).join('') || `<span class="sub">${C.observeEmpty}</span>`;

    let count = 0;
    try { count = S.gateCount(editor.circuit); } catch (_) {}
    const metric = U.$('board-metric');
    if (metric) {
      metric.textContent = `已用 ${count} 门 · ${state.oscillating ? '反馈振荡' : '信号已稳定'}${level ? ' · 目标 ≤' + level.budget.gates + ' 门' : ''}`;
    }
    const warning = U.$('board-warning');
    if (warning) {
      warning.style.display = state.oscillating ? 'block' : 'none';
      warning.textContent = C.oscWarning;
    }
  }

  root.LuojiUI.editorView = {
    renderEditorShell,
    renderToolbar,
    updateSelectionPanel,
    updateSignalLights
  };
})(window);
