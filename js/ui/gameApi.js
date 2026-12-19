(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;
  const L = root.LogicLevels;

  // 严格遵守契约第 5.1 节：保留 window.__game 全部现有方法、别名与旧返回格式，新增 V2 与分析钩子。
  function createGameApi(ctx) {
    function hookAddPart(type, x, y, extra = {}) {
      const editor = ctx.getEditor();
      if (!editor) throw new Error('请先打开电路');
      if (typeof type === 'object' && type) {
        const { type: kind, x: px, y: py, ...options } = type;
        return editor.placePart(kind, px, py, options);
      }
      if (typeof x === 'object' && x) {
        const { x: px, y: py, ...options } = x;
        return editor.placePart(type, px, py, options);
      }
      return editor.placePart(type, x, y, extra);
    }

    function hookAddWire(from, to, fromPin = 0, toPin = 0) {
      const editor = ctx.getEditor();
      if (!editor) throw new Error('请先打开电路');
      if (from && from.from && from.to && to === undefined) {
        return editor.wire(from.from, from.to);
      }
      if (typeof to === 'number' && typeof fromPin === 'string') {
        return editor.wire({ part: from, pin: to }, { part: fromPin, pin: toPin });
      }
      return editor.wire(
        typeof from === 'string' ? { part: from, pin: fromPin } : from,
        typeof to === 'string' ? { part: to, pin: toPin } : to
      );
    }

    const sandboxApi = {
      save: ctx.saveDesign,
      load: ctx.loadDesign,
      exportJSON: ctx.exportJSON,
      importJSON: ctx.importJSON,
      packageChip: ctx.packageChip,
      listDesigns: () => S.clone(ctx.store.designs)
    };

    return {
      version: 1,
      levels: L.levels,
      getLevels: () => S.clone(L.levels),
      loadLevel: ctx.loadLevel,
      loadReference(id) {
        const targetId = id === undefined ? ctx.getLevel()?.id : id;
        const level = L.getLevel(targetId);
        return ctx.loadLevel(targetId, { circuit: level.reference, principle: false });
      },
      openSandbox: ctx.openSandbox,
      home: ctx.home,
      getState: ctx.getState,
      addPart: hookAddPart,
      placePart: hookAddPart,
      addWire: hookAddWire,
      placeChip(id, x, y) {
        const editor = ctx.getEditor();
        const chip = ctx.store.chips.find(c => c.id === id);
        if (!chip) throw new Error('没有找到芯片');
        return editor.placePart('custom', x, y, { chip });
      },
      wire: hookAddWire,
      toggle: (id, value) => ctx.getEditor().toggle(id, value),
      setInput: (id, value) => ctx.getEditor().toggle(id, value),
      select(ids) {
        const editor = ctx.getEditor();
        editor.selection = new Set(Array.isArray(ids) ? ids : [ids]);
        editor.changed(false);
      },
      deleteSelection: () => ctx.getEditor().deleteSelection(),
      undo: () => ctx.getEditor().undo(),
      redo: () => ctx.getEditor().redo(),
      runTest: (options = { show: false }) => ctx.runTest(options),
      getCircuit: () => S.clone(ctx.getEditor().circuit),
      setCircuit(circuit) {
        const editor = ctx.getEditor();
        ctx.store.validateImportCircuit(circuit);
        editor.setCircuit(circuit);
        editor.fit();
        return ctx.getState();
      },
      tick() {
        const editor = ctx.getEditor();
        editor.tickClocks();
        return editor.sim.getState();
      },
      step() {
        const editor = ctx.getEditor();
        return editor.step();
      },
      save: ctx.saveDesign,
      load: ctx.loadDesign,
      listDesigns: () => S.clone(ctx.store.designs),
      exportJSON: ctx.exportJSON,
      importJSON: ctx.importJSON,
      packageChip: ctx.packageChip,
      saveSandbox: ctx.saveDesign,
      loadSandbox: ctx.loadDesign,
      exportSandbox: ctx.exportJSON,
      importSandbox: ctx.importJSON,
      sandbox: sandboxApi,
      // 旧格式保持兼容
      getTruthTable(circuit) {
        const editor = ctx.getEditor();
        return root.LuojiUI.coreBridge.legacyTruthTable(circuit || editor.circuit);
      },
      getWaveform() {
        return S.clone(ctx.getLegacyWave());
      },
      // 新增 V2 接口与分析面板调试钩子
      getTruthTableV2(circuit) {
        const editor = ctx.getEditor();
        const U = root.LuojiUI.utils;
        const CB = root.LuojiUI.coreBridge;
        const target = circuit || editor.circuit;
        const currentInputs = U.readCurrentInputs(editor);
        const table = CB.buildTruthTable(target, { maxInputs: 8, currentInputs });
        if (table.activeRow === undefined || table.activeRow === -1) {
          table.activeRow = CB.locateActiveRow(table, currentInputs);
        }
        return table;
      },
      getWaveformV2() {
        const trace = ctx.getTrace();
        return trace ? trace.toJSON() : { signals: [], frames: [], range: { start: 0, end: 0 }, oscillating: false };
      },
      getAnalysisState() {
        return ctx.analysisPanel.getState();
      },
      getChips: () => S.clone(ctx.store.chips),
      setMuted: (value) => ctx.store.setMuted(value),
      getProgress: () => S.clone(ctx.store.progress),
      showPrinciple: () => ctx.dialogs.showPrinciple(),
      showHints: () => ctx.dialogs.showHints(),
      openHelp() {
        if (ctx.getLevel()) ctx.dialogs.showHints();
        else ctx.dialogs.sandboxHelp();
      }
    };
  }

  root.LuojiUI.createGameApi = createGameApi;
})(window);
