(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};

  // 统一协调桌面侧栏分析区与弹窗/移动端底部抽屉，确保任意时刻 DOM 中只有一份分析实例。
  function createAnalysisPanel(getCtx) {
    let tab = 'truth';
    let modalOpen = false;

    const truthPanel = root.LuojiUI.createTruthTablePanel(getCtx);
    const wavePanel = root.LuojiUI.createWaveformPanel(getCtx);

    function defaultTab() {
      const { editor, level } = getCtx();
      if (!editor) return 'truth';
      const seq = (level && level.sequential) ||
        root.LuojiUI.coreBridge.hasFeedback(editor.circuit) ||
        editor.circuit.parts.some(p => p.type === 'clock');
      return seq ? 'wave' : 'truth';
    }

    function resetForEditor() {
      truthPanel.reset();
      wavePanel.destroy();
      modalOpen = false;
      tab = defaultTab();
    }

    function tabsHTML() {
      const C = root.LuojiUI.COPY.editor;
      return `<div class="analysis-tabs" role="tablist">
        <button type="button" role="tab" class="analysis-tab ${tab === 'truth' ? 'is-active' : ''}" data-action="analysis-truth" aria-selected="${tab === 'truth'}">${C.analysisTabTruth}</button>
        <button type="button" role="tab" class="analysis-tab ${tab === 'wave' ? 'is-active' : ''}" data-action="analysis-wave" aria-selected="${tab === 'wave'}">${C.analysisTabWave}</button>
      </div>`;
    }

    function renderInto(container, withTabs = true) {
      if (!container) return;
      const body = tab === 'wave' ? wavePanel.renderHTML() : truthPanel.renderHTML();
      container.innerHTML = (withTabs ? tabsHTML() : '') + `<div class="analysis-body">${body}</div>`;
      if (tab === 'wave') {
        wavePanel.bindEvents();
        wavePanel.draw();
      }
    }

    function renderSide() {
      const U = root.LuojiUI.utils;
      const side = U.$('side-analysis');
      if (!side) return;
      const { editor } = getCtx();
      if (!editor) return;

      if (modalOpen) {
        side.innerHTML = `<div class="analysis-placeholder">${root.LuojiUI.COPY.editor.analysisPlaceholder}</div>`;
        return;
      }
      // 移动端（≤800px）侧栏隐藏，不在隐藏区渲染重复 ID 或真值表行。
      if (U.isMobileViewport()) {
        side.innerHTML = '';
        return;
      }
      renderInto(side, true);
    }

    function renderModalContent() {
      const U = root.LuojiUI.utils;
      const container = U.$('analysis-modal-body');
      if (!container) return;
      renderInto(container, true);
    }

    function setModalClasses(isAnalysis) {
      const U = root.LuojiUI.utils;
      const modal = U.$('modal');
      if (!modal || !modal.classList) return;
      U.setClass(modal, 'analysis-modal', isAnalysis);
      U.setClass(modal, 'analysis-sheet', isAnalysis && U.isMobileViewport());
    }

    function openModal(mode) {
      const { editor, modalBody } = getCtx();
      if (!editor) return;
      tab = mode || tab || defaultTab();
      modalOpen = true;
      setModalClasses(true);
      modalBody(root.LuojiUI.COPY.analysis.modalTitle, '<div id="analysis-modal-body" class="analysis-body"></div>');
      renderModalContent();
      renderSide();
    }

    function onModalClosed() {
      if (!modalOpen) return;
      modalOpen = false;
      setModalClasses(false);
      wavePanel.destroy();
      renderSide();
    }

    function switchTab(nextTab) {
      tab = nextTab === 'wave' ? 'wave' : 'truth';
      if (modalOpen) renderModalContent();
      else renderSide();
    }

    function refresh() {
      const { editor } = getCtx();
      if (!editor) return;
      if (modalOpen) {
        if (tab === 'wave') wavePanel.draw();
        else renderModalContent();
      } else {
        if (tab === 'wave' && !root.LuojiUI.utils.isMobileViewport()) {
          wavePanel.draw();
        } else {
          renderSide();
        }
      }
    }

    function refreshWaveOnSignal() {
      if (tab !== 'wave') return;
      if (modalOpen || !root.LuojiUI.utils.isMobileViewport()) {
        wavePanel.draw();
      }
    }

    function refreshTruthFull() {
      if (modalOpen) {
        if (tab === 'truth') renderModalContent();
        else renderModalContent();
      } else {
        renderSide();
      }
    }

    function getState() {
      return {
        open: modalOpen,
        tab,
        activeRow: truthPanel.getActiveRow()
      };
    }

    return {
      truthPanel,
      wavePanel,
      resetForEditor,
      renderSide,
      openModal,
      onModalClosed,
      switchTab,
      refresh,
      refreshWaveOnSignal,
      refreshTruthFull,
      setModalClasses,
      getState
    };
  }

  root.LuojiUI.createAnalysisPanel = createAnalysisPanel;
})(window);
