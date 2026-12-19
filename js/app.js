(function () {
  'use strict';
  const S = window.LogicSim;
  const L = window.LogicLevels;
  const UI = window.LuojiUI;
  const U = UI.utils;
  const C = UI.COPY;
  const CB = UI.coreBridge;

  const app = U.$('app');
  const modal = U.$('modal');

  let editor = null;
  let trace = null;
  let customSignalRefs = null;
  let currentLevel = null;
  let screen = 'home';
  let currentChapter = 0;
  let clockRunning = false;
  let legacyWave = [];
  let lastResult = null;
  let testing = false;
  let testToken = 0;
  let saveTimer = null;
  let analysisTimer = null;
  let toastTimer = null;

  function toast(message) {
    clearTimeout(toastTimer);
    const el = U.$('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  const store = UI.createStore(toast);
  const audio = UI.createAudio(store);

  const analysisPanel = UI.createAnalysisPanel(() => ({
    editor,
    trace,
    level: currentLevel,
    lastResult,
    toast,
    modalBody: dialogs.modalBody,
    onSignalsChanged(refs) {
      customSignalRefs = refs;
    }
  }));

  const dialogs = UI.createDialogs(() => ({
    editor,
    level: currentLevel,
    lastResult,
    store,
    audio,
    analysisPanel,
    toast,
    saveDesign,
    packageChip
  }));

  function saveDraft() {
    clearTimeout(saveTimer);
    if (editor) store.saveDraft(currentLevel, editor.circuit);
  }

  function closeModalAndSync() {
    if (testing) cancelTest();
    else modal.close();
    analysisPanel.onModalClosed();
  }

  function teardown() {
    testToken++;
    testing = false;
    clearTimeout(analysisTimer);
    saveDraft();
    if (editor) editor.destroy();
    editor = null;
    trace = null;
    customSignalRefs = null;
    clockRunning = false;
    legacyWave = [];
    analysisPanel.setModalClasses(false);
    analysisPanel.onModalClosed();
    modal.close();
  }

  function home() {
    teardown();
    screen = 'home';
    currentLevel = null;
    app.innerHTML = UI.renderHome(store);
  }

  function showChapter(index) {
    if (!store.isChapterUnlocked(index)) {
      toast(C.chapter.lockedToast);
      return;
    }
    teardown();
    screen = 'chapter';
    currentChapter = index;
    currentLevel = null;
    app.innerHTML = UI.renderChapter(store, index);
  }

  function loadLevel(id, options = {}) {
    const level = L.getLevel(id);
    if (!level) throw new Error('没有找到这个关卡');
    const circuit = options.circuit || store.loadDraft(level, L.starter(level));
    openEditor(level, circuit);
    if (options.principle !== false) dialogs.showPrinciple();
    return getState();
  }

  function openSandbox(circuit) {
    const next = circuit || store.loadDraft(null, store.sandboxStarter());
    openEditor(null, next);
    return getState();
  }

  function addPart(part, x, y) {
    if (testing || !editor) return;
    return editor.placePart(part.type, x, y, part.chip ? { chip: part.chip } : {});
  }

  function refreshToolbar() {
    UI.editorView.renderToolbar(editor, currentLevel, store, addPart);
  }

  function rebuildTrace(ed) {
    // 保留仍存在于新电路里的自定义信号勾选。
    let validRefs;
    if (Array.isArray(customSignalRefs) && customSignalRefs.length) {
      const partIds = new Set(ed.circuit.parts.map(p => p.id));
      validRefs = customSignalRefs.filter(ref => partIds.has(ref.part));
      if (!validRefs.length) {
        validRefs = undefined;
        customSignalRefs = null;
      }
    }
    trace = CB.createTrace(ed.circuit, validRefs ? { signals: validRefs } : undefined);
  }

  function onEditorSettle(sim, event) {
    if (trace) return trace.captureSettle(sim, event);
    return sim.settle();
  }

  function onEditorStep(sim) {
    if (trace) trace.record(sim, { type: 'step', label: '单步' });
  }

  function onEditorChange(ed, save = true) {
    const undoBtn = U.$('undo-btn');
    const redoBtn = U.$('redo-btn');
    if (!undoBtn) return;

    undoBtn.disabled = !ed.history.length;
    if (redoBtn) redoBtn.disabled = !ed.future.length;

    if (save) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveDraft, 350);
    }

    UI.editorView.updateSelectionPanel(ed, currentLevel);
    clearTimeout(analysisTimer);
    analysisTimer = setTimeout(() => {
      if (editor) analysisPanel.refresh();
    }, 90);
  }

  function onSignal(ed) {
    if (!U.$('signal-lights')) return;
    UI.editorView.updateSignalLights(ed, currentLevel);
    const state = ed.sim.getState();
    legacyWave.push({ time: ed.sim.time, values: S.clone(state.values) });
    if (legacyWave.length > 64) legacyWave.shift();
    analysisPanel.refreshWaveOnSignal();
  }

  function openEditor(level, circuit) {
    teardown();
    currentLevel = level;
    screen = level ? 'level' : 'sandbox';
    lastResult = null;
    app.innerHTML = UI.editorView.renderEditorShell(level, store);

    editor = new window.CircuitEditor(U.$('board'), circuit, {
      fixed: level ? [...level.inputs, ...level.outputs] : [],
      onRebuild: rebuildTrace,
      onSettle: onEditorSettle,
      onStep: onEditorStep,
      onChange: onEditorChange,
      onSignal,
      onStatus: toast,
      onFeedback: audio.feedback
    });

    analysisPanel.resetForEditor();
    refreshToolbar();
    onEditorChange(editor, false);
    onSignal(editor);
    analysisPanel.renderSide();
  }

  function updateClockButton() {
    const btn = U.$('clock-btn');
    if (!btn) return;
    btn.textContent = clockRunning ? C.editor.clockPause : C.editor.clockStart;
    U.setClass(btn, 'active', clockRunning);
  }

  function clockToggle() {
    if (!editor) return;
    if (!editor.circuit.parts.some(p => p.type === 'clock')) {
      toast(C.editor.needClockToast);
      return;
    }
    clockRunning = !clockRunning;
    updateClockButton();
  }

  function runTest(options = {}) {
    if (!currentLevel || !editor) throw new Error('请先进入关卡');
    const circuit = S.clone(editor.circuit);
    const level = currentLevel;
    const result = CB.runLevelCheck(circuit, level);
    lastResult = result;

    if (result.pass) {
      store.recordPass(level, result, circuit);
      refreshToolbar();
    }
    if (options.show !== false) {
      dialogs.showTestResult(result, level);
    } else {
      analysisPanel.refresh();
    }
    return result;
  }

  async function animateTest() {
    if (testing || !currentLevel || !editor) return;
    clockRunning = false;
    updateClockButton();
    testing = true;

    const token = ++testToken;
    const level = currentLevel;
    const circuit = S.clone(editor.circuit);
    const sim = new S.Simulator(circuit);
    const testBtn = U.$('test-btn');
    if (testBtn) {
      testBtn.disabled = true;
      testBtn.textContent = C.editor.testingBtn;
    }

    analysisPanel.setModalClasses(false);
    analysisPanel.onModalClosed();
    dialogs.modalBody(
      C.dialogs.testingTitle(level.title),
      `<p id="test-progress">${C.dialogs.testingInit}</p><div class="truth-mini" id="test-live"></div><button class="soft full" data-action="cancel-test">${C.dialogs.cancelTest}</button>`
    );

    const rows = [];
    const batch = Math.max(1, Math.ceil(level.tests.length / 16));
    for (let i = 0; i < level.tests.length; i++) {
      if (token !== testToken || !editor) return;
      const row = level.tests[i];
      sim.setInputs(row.inputs);
      const settled = sim.settle();
      const actual = Object.fromEntries(level.outputs.map(id => [id, sim.read(id)]));
      rows.push({
        ...row,
        actual,
        pass: !settled.oscillating && level.outputs.every(id => actual[id] === row.expected[id])
      });
      if (i % batch === 0 || i === level.tests.length - 1) {
        const prog = U.$('test-progress');
        const live = U.$('test-live');
        if (prog) prog.textContent = `正在检查 ${i + 1} / ${level.tests.length} 组${row.label ? ' · ' + row.label : ''}`;
        if (live) live.innerHTML = analysisPanel.truthPanel.renderMiniTable(level.inputs, level.outputs, rows.slice(-5), true, 5);
        await new Promise(resolve => setTimeout(resolve, 85));
      }
    }

    if (token !== testToken || !editor) return;
    testing = false;
    if (testBtn) {
      testBtn.disabled = false;
      testBtn.textContent = C.editor.testBtn;
    }
    runTest();
  }

  function cancelTest() {
    testToken++;
    testing = false;
    modal.close();
    const testBtn = U.$('test-btn');
    if (testBtn) {
      testBtn.disabled = false;
      testBtn.textContent = currentLevel ? C.editor.testBtn : C.editor.packageBtn;
    }
  }

  function saveDesign(name = '未命名电路', id) {
    if (!editor) throw new Error('请先打开沙盒');
    return store.saveDesign(editor.circuit, name, id);
  }

  function loadDesign(id) {
    const design = store.designs.find(d => d.id === id);
    if (!design) throw new Error('没有找到设计');
    store.validateImportCircuit(design.circuit);
    openSandbox(design.circuit);
    return getState();
  }

  function exportJSON() {
    if (!editor) throw new Error('请先打开电路');
    return JSON.stringify({
      format: 'luoji-circuit',
      version: 1,
      name: currentLevel?.title || '我的电路',
      circuit: editor.circuit
    }, null, 2);
  }

  function downloadJSON() {
    const data = exportJSON();
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '门电路工坊-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(C.dialogs.exportDone);
  }

  function importJSON(text) {
    if (typeof text === 'string' && text.length > 2000000) {
      throw new Error(C.dialogs.importTooLarge);
    }
    const data = typeof text === 'string' ? JSON.parse(text) : S.clone(text);
    if (data.format && (data.format !== 'luoji-circuit' || data.version !== 1)) {
      throw new Error('不支持的电路文件版本');
    }
    const circuit = data.circuit || data;
    store.validateImportCircuit(circuit);
    openSandbox(circuit);
    saveDraft();
    toast(C.dialogs.importDone);
    return getState();
  }

  function packageChip(name, selected) {
    if (!editor) throw new Error('请先打开电路');
    const chip = store.addChip(editor.circuit, name, selected);
    refreshToolbar();
    return chip;
  }

  function getState() {
    return {
      screen,
      level: currentLevel?.id || null,
      circuit: editor ? S.clone(editor.circuit) : null,
      simulation: editor ? editor.sim.getState() : null,
      view: editor ? { ...editor.view } : null,
      selection: editor ? [...editor.selection] : [],
      progress: S.clone(store.progress),
      chips: S.clone(store.chips),
      designs: S.clone(store.designs),
      clockRunning,
      undo: editor?.history.length || 0,
      redo: editor?.future.length || 0,
      lastResult: S.clone(lastResult)
    };
  }

  function handleAction(action, target) {
    switch (action) {
      case 'home': home(); break;
      case 'chapter': showChapter(Number(target.dataset.index)); break;
      case 'level': loadLevel(target.dataset.id); break;
      case 'sandbox': openSandbox(); break;
      case 'back': currentLevel ? showChapter(currentLevel.chapter) : home(); break;
      case 'close': closeModalAndSync(); break;
      case 'settings': dialogs.settingsDialog(); break;
      case 'mute': {
        store.setMuted(!store.settings.muted);
        const btn = U.$('mute-btn');
        if (btn) btn.innerHTML = U.icon(store.settings.muted ? 'mute' : 'sound');
        toast(store.settings.muted ? C.dialogs.soundOff : C.dialogs.soundOn);
        break;
      }
      case 'settings-mute': store.setMuted(!store.settings.muted); dialogs.settingsDialog(); break;
      case 'settings-vibrate': store.toggleVibrate(); dialogs.settingsDialog(); break;
      case 'undo': if (editor) editor.undo(); break;
      case 'redo': if (editor) editor.redo(); break;
      case 'select':
        if (!editor) break;
        editor.multiSelect = !editor.multiSelect;
        U.setClass(target, 'active', editor.multiSelect);
        target.textContent = editor.multiSelect ? C.editor.multiSelecting : C.editor.multiSelect;
        toast(editor.multiSelect ? C.editor.multiSelectOnToast : C.editor.multiSelectOffToast);
        break;
      case 'delete': if (editor) editor.deleteSelection(); break;
      case 'delete-part-modal': if (editor && editor.deleteSelection()) modal.close(); break;
      case 'fit': if (editor) editor.fit(); break;
      case 'zoom-in': if (editor) editor.zoom(1.25); break;
      case 'zoom-out': if (editor) editor.zoom(0.8); break;
      case 'principle': dialogs.showPrinciple(); break;
      case 'help': dialogs.showHints(); break;
      case 'sandbox-help': dialogs.sandboxHelp(); break;
      case 'wire-dialog': dialogs.wireDialog(); break;
      case 'delete-wire':
        if (editor) {
          editor.deleteWire(Number(target.dataset.index));
          dialogs.wireDialog();
        }
        break;
      case 'parts': dialogs.showParts(); break;
      case 'edit-part': dialogs.editPart(target.dataset.id); break;
      case 'toggle-input':
        if (editor) {
          editor.toggle(target.dataset.id);
          dialogs.showParts();
        }
        break;
      case 'test': currentLevel ? animateTest() : dialogs.packageDialog(); break;
      case 'cancel-test': cancelTest(); break;
      case 'test-details': dialogs.showTestDetails(); break;
      case 'result-page': dialogs.showTestDetails(Number(target.dataset.page)); break;
      case 'next': {
        const next = currentLevel && L.getLevel(currentLevel.number + 1);
        if (next && store.isChapterUnlocked(next.chapter)) loadLevel(next.id);
        else home();
        break;
      }
      case 'clock': clockToggle(); break;
      case 'step-clock':
        if (!editor) break;
        if (editor.circuit.parts.some(p => p.type === 'clock')) editor.tickClocks();
        else toast(C.editor.needClockToast);
        break;
      case 'analysis': analysisPanel.openModal(); break;
      case 'analysis-truth': analysisPanel.switchTab('truth'); break;
      case 'analysis-wave': analysisPanel.switchTab('wave'); break;
      case 'truth-prev': analysisPanel.truthPanel.changePage(-1); analysisPanel.refreshTruthFull(); break;
      case 'truth-next': analysisPanel.truthPanel.changePage(1); analysisPanel.refreshTruthFull(); break;
      case 'truth-step-prev': analysisPanel.truthPanel.setStep(analysisPanel.truthPanel.getActiveStep() - 1); break;
      case 'truth-step-next': analysisPanel.truthPanel.setStep(analysisPanel.truthPanel.getActiveStep() + 1); break;
      case 'truth-step-reset': analysisPanel.truthPanel.setStep(0); break;
      case 'wave-follow': analysisPanel.wavePanel.followLatest(); break;
      case 'wave-reset-signals':
        analysisPanel.wavePanel.resetSignals();
        if (editor) rebuildTrace(editor);
        if (editor && trace) trace.record(editor.sim, { type: 'init', label: '重置信号' });
        analysisPanel.refreshTruthFull();
        break;
      case 'wave-clear': analysisPanel.wavePanel.clearTrace(); break;
      case 'save-dialog': dialogs.saveDialog(); break;
      case 'load-dialog': dialogs.loadDialog(); break;
      case 'load-design': loadDesign(target.dataset.id); break;
      case 'remove-design': store.removeDesign(target.dataset.id); dialogs.loadDialog(); break;
      case 'sandbox-menu': dialogs.sandboxMenu(); break;
      case 'export': downloadJSON(); break;
      case 'import': {
        const input = U.$('import-file');
        if (input) input.click();
        break;
      }
      case 'package-dialog': dialogs.packageDialog(); break;
      case 'reset': dialogs.resetDialog(); break;
      case 'confirm-reset':
        clockRunning = false;
        updateClockButton();
        if (editor) {
          editor.setCircuit(currentLevel ? L.starter(currentLevel) : { parts: [], wires: [] });
          editor.fit();
        }
        modal.close();
        break;
    }
  }

  document.addEventListener('click', event => {
    // 优先处理真值表行 / 时序步骤点击切换输入
    const truthRow = U.getClosest(event.target, '[data-truth-row]');
    if (truthRow && editor && !U.getClosestAction(event.target)) {
      const idx = Number(truthRow.dataset.truthRow);
      if (Number.isInteger(idx)) analysisPanel.truthPanel.selectRow(idx);
      return;
    }
    const truthStep = U.getClosest(event.target, '[data-truth-step]');
    if (truthStep && editor && !U.getClosestAction(event.target)) {
      const idx = Number(truthStep.dataset.truthStep);
      if (Number.isInteger(idx)) analysisPanel.truthPanel.setStep(idx);
      return;
    }

    const target = U.getClosestAction(event.target);
    if (!target || target.disabled) return;
    try {
      handleAction(target.dataset.action, target);
    } catch (error) {
      toast(error.message);
    }
  });

  modal.addEventListener('cancel', () => {
    if (testing) cancelTest();
    analysisPanel.onModalClosed();
  });

  modal.addEventListener('close', () => {
    analysisPanel.onModalClosed();
  });

  modal.addEventListener('click', e => {
    if (e.target === modal) {
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        closeModalAndSync();
      }
    }
  });

  const importFile = U.$('import-file');
  if (importFile) {
    importFile.addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        if (file.size > 2000000) throw new Error(C.dialogs.importTooLarge);
        importJSON(await file.text());
      } catch (error) {
        toast('导入失败：' + error.message);
      }
      e.target.value = '';
    });
  }

  window.addEventListener('pagehide', saveDraft);
  window.addEventListener('resize', () => {
    if (editor && screen !== 'home' && screen !== 'chapter') {
      analysisPanel.setModalClasses(analysisPanel.getState().open);
      if (!analysisPanel.getState().open) analysisPanel.renderSide();
      else if (analysisPanel.getState().tab === 'wave') analysisPanel.wavePanel.draw();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveDraft();
      clockRunning = false;
      updateClockButton();
    }
  });

  setInterval(() => {
    if (editor && clockRunning && !testing && !document.hidden) {
      editor.tickClocks();
    }
  }, 650);

  window.__game = UI.createGameApi({
    store,
    dialogs,
    analysisPanel,
    getEditor: () => editor,
    getLevel: () => currentLevel,
    getTrace: () => trace,
    getLegacyWave: () => legacyWave,
    loadLevel,
    openSandbox,
    home,
    getState,
    runTest,
    saveDesign,
    loadDesign,
    exportJSON,
    importJSON,
    packageChip
  });

  home();
})();
