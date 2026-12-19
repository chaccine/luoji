(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;

  // 亮点 2：真值表实时高亮面板（基于 LogicCore.buildLevelTable / buildTruthTable / locateActiveRow）。
  // DOM 约定：[data-truth-row="i"]、[data-truth-step="i"]，当前高亮加 class "is-active"。
  function createTruthTablePanel(getCtx) {
    const PAGE_SIZE = 32;
    let page = 0;
    let activeStep = 0;
    let lastActiveRow = -1;
    let lastTableCache = null;

    function reset() {
      page = 0;
      activeStep = 0;
      lastActiveRow = -1;
      lastTableCache = null;
    }

    function getActiveRow() {
      return lastActiveRow;
    }

    function getActiveStep() {
      return activeStep;
    }

    function changePage(delta) {
      page = Math.max(0, page + delta);
    }

    function setStep(stepIndex) {
      const { level, editor } = getCtx();
      if (!level || !level.sequential || !editor) return;
      const clamped = Math.max(0, Math.min(level.tests.length - 1, Number(stepIndex) || 0));
      activeStep = clamped;
      const test = level.tests[clamped];
      if (test && test.inputs) {
        editor.setInputs(test.inputs, test.label || ('第 ' + (clamped + 1) + ' 步'));
      }
    }

    function selectRow(rowIndex) {
      const { editor } = getCtx();
      if (!editor || !lastTableCache) return false;
      const row = lastTableCache[rowIndex];
      if (!row || !row.inputs) return false;
      return editor.setInputs(row.inputs, '真值表行 ' + (rowIndex + 1));
    }

    function renderValCell(value) {
      if (value === null || value === undefined) return '<td class="zero">—</td>';
      return `<td class="${value ? 'one' : 'zero'}">${value ? 1 : 0}</td>`;
    }

    function renderLevelCombinational(level, editor, lastResult) {
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.analysis;
      const CB = root.LuojiUI.coreBridge;
      const currentInputs = U.readCurrentInputs(editor);

      // 小规模组合关自动执行实时校验，保证「实际」列始终反映最新接线。
      let verifyResult = lastResult;
      if (level.tests.length <= 64) {
        try {
          verifyResult = CB.runLevelCheck(editor.circuit, level);
        } catch (_) {
          verifyResult = lastResult;
        }
      }

      const table = CB.buildLevelTable(level, verifyResult, currentInputs);
      const rows = table.rows || [];
      lastTableCache = rows;
      lastActiveRow = Number.isInteger(table.activeRow) ? table.activeRow : -1;

      const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      if (lastActiveRow >= 0) {
        const activePage = Math.floor(lastActiveRow / PAGE_SIZE);
        if (activePage !== page && rows.length > PAGE_SIZE) page = activePage;
      }
      page = Math.min(page, totalPages - 1);

      const start = page * PAGE_SIZE;
      const slice = rows.slice(start, start + PAGE_SIZE);
      const inKeys = table.inputs || level.inputs;
      const outKeys = table.outputs || level.outputs;

      const groupRow = `<tr class="truth-col-group">
        <th class="group-input" colspan="${inKeys.length}">输入</th>
        <th class="group-expected" colspan="${outKeys.length}">目标</th>
        <th class="group-actual" colspan="${outKeys.length}">实际</th>
        <th>状态</th>
      </tr>`;

      const headRow = `<tr>
        ${inKeys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
        ${outKeys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
        ${outKeys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
        <th>✓</th>
      </tr>`;

      const bodyRows = slice.map(row => {
        const isActive = row.index === lastActiveRow || row.active;
        const passCell = row.pass === null
          ? '<td class="zero">—</td>'
          : `<td class="${row.pass ? 'pass-cell' : 'fail-cell'}">${row.pass ? '✓' : '×'}</td>`;
        return `<tr data-truth-row="${row.index}" class="${isActive ? 'is-active' : ''}" title="点击切换输入为该行">
          ${inKeys.map(k => renderValCell(row.inputs[k])).join('')}
          ${outKeys.map(k => renderValCell(row.expected[k])).join('')}
          ${outKeys.map(k => renderValCell(row.actual ? row.actual[k] : null)).join('')}
          ${passCell}
        </tr>`;
      }).join('');

      const badgeClass = table.failed > 0 ? 'is-fail' : table.passed === table.total && table.total > 0 ? 'is-pass' : '';
      const badgeText = verifyResult
        ? `通过 ${table.passed} / ${table.total}`
        : `共 ${table.total} 组`;

      const pagination = totalPages > 1
        ? `<div class="truth-pagination">
            <button class="soft" type="button" data-action="truth-prev" ${page === 0 ? 'disabled' : ''}>${C.prevPage}</button>
            <span class="sub">${start + 1}—${Math.min(start + PAGE_SIZE, rows.length)} / ${rows.length}</span>
            <button class="soft" type="button" data-action="truth-next" ${page >= totalPages - 1 ? 'disabled' : ''}>${C.nextPage}</button>
          </div>`
        : '';

      return `<div class="truth-panel">
        <div class="truth-toolbar">
          <span>${C.levelTruthHint}</span>
          <span class="truth-summary-badge ${badgeClass}">${badgeText}</span>
        </div>
        <div class="table-scroll">
          <table class="truth-table">
            <thead>${groupRow}${headRow}</thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </div>
        ${pagination}
      </div>`;
    }

    function renderLevelSequential(level, editor, lastResult) {
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.analysis;
      const CB = root.LuojiUI.coreBridge;
      const currentInputs = U.readCurrentInputs(editor);

      const table = CB.buildLevelTable(level, lastResult, currentInputs, { step: activeStep });
      const steps = table.steps || [];
      lastTableCache = steps;
      lastActiveRow = -1;
      activeStep = Number.isInteger(table.activeStep) && table.activeStep >= 0 ? table.activeStep : 0;

      const inKeys = table.inputs || level.inputs;
      const outKeys = table.outputs || level.outputs;

      const headRow = `<tr>
        <th>步骤</th>
        ${inKeys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
        ${outKeys.map(k => `<th>目标 ${U.escapeHTML(k)}</th>`).join('')}
        ${outKeys.map(k => `<th>实际 ${U.escapeHTML(k)}</th>`).join('')}
        <th>✓</th>
      </tr>`;

      const bodyRows = steps.map(step => {
        const isActive = step.index === activeStep || step.active;
        const passCell = step.pass === null
          ? '<td class="zero">—</td>'
          : `<td class="${step.pass ? 'pass-cell' : 'fail-cell'}">${step.pass ? '✓' : '×'}</td>`;
        return `<tr data-truth-step="${step.index}" class="${isActive ? 'is-active' : ''}" title="点击切换输入到该步">
          <td class="truth-step-label">${step.index + 1}. ${U.escapeHTML(step.label)}</td>
          ${inKeys.map(k => renderValCell(step.inputs[k])).join('')}
          ${outKeys.map(k => renderValCell(step.expected[k])).join('')}
          ${outKeys.map(k => renderValCell(step.actual ? step.actual[k] : null)).join('')}
          ${passCell}
        </tr>`;
      }).join('');

      return `<div class="truth-panel">
        <div class="truth-toolbar">
          <span>${C.seqTruthHint}</span>
          <span class="truth-summary-badge">第 ${activeStep + 1} / ${steps.length} 步</span>
        </div>
        <div class="truth-step-controls">
          <button class="soft" type="button" data-action="truth-step-prev" ${activeStep <= 0 ? 'disabled' : ''}>${C.prevStep}</button>
          <button class="soft" type="button" data-action="truth-step-next" ${activeStep >= steps.length - 1 ? 'disabled' : ''}>${C.nextStep}</button>
          <button class="soft" type="button" data-action="truth-step-reset">${C.resetStep}</button>
        </div>
        <div class="table-scroll">
          <table class="truth-table">
            <thead>${headRow}</thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </div>
      </div>`;
    }

    function renderSandbox(editor) {
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.analysis;
      const CB = root.LuojiUI.coreBridge;
      const currentInputs = U.readCurrentInputs(editor);

      const table = CB.buildTruthTable(editor.circuit, { maxInputs: 8, currentInputs });
      if (table.sequential) {
        lastTableCache = null;
        lastActiveRow = -1;
        return `<div class="truth-panel">
          <p class="sub">${C.seqUnsupported}</p>
          <button class="soft" type="button" data-action="analysis-wave">切换到信号波形</button>
        </div>`;
      }
      if (table.code === 'too-many-inputs') {
        lastTableCache = null;
        lastActiveRow = -1;
        return `<div class="truth-panel"><p class="sub">${U.escapeHTML(table.error || C.tooManyInputs)}</p></div>`;
      }
      if (table.code === 'invalid-circuit') {
        lastTableCache = null;
        lastActiveRow = -1;
        return `<div class="truth-panel"><p class="sub">${U.escapeHTML(table.error || C.invalidCircuit)}</p></div>`;
      }
      if (!table.outputs || !table.outputs.length) {
        lastTableCache = null;
        lastActiveRow = -1;
        return `<div class="truth-panel"><p class="sub">${C.noOutputs}</p></div>`;
      }

      const rows = table.rows || [];
      lastTableCache = rows;
      const located = CB.locateActiveRow(table, currentInputs);
      lastActiveRow = located >= 0 ? located : (Number.isInteger(table.activeRow) ? table.activeRow : -1);

      const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      if (lastActiveRow >= 0 && rows.length > PAGE_SIZE) {
        page = Math.floor(lastActiveRow / PAGE_SIZE);
      }
      page = Math.min(page, totalPages - 1);

      const start = page * PAGE_SIZE;
      const slice = rows.slice(start, start + PAGE_SIZE);
      const inKeys = table.inputs || [];
      const outItems = (table.outputs || []).map(o =>
        typeof o === 'string' ? { id: o, label: o } : { id: o.id, label: o.label || o.id }
      );

      const headRow = `<tr>
        ${inKeys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
        ${outItems.map(o => `<th>${U.escapeHTML(o.label)}</th>`).join('')}
      </tr>`;

      const bodyRows = slice.map((row, idx) => {
        const rowIndex = Number.isInteger(row.index) ? row.index : (start + idx);
        const isActive = rowIndex === lastActiveRow;
        return `<tr data-truth-row="${rowIndex}" class="${isActive ? 'is-active' : ''}" title="点击切换输入为该行">
          ${inKeys.map(k => renderValCell(row.inputs[k])).join('')}
          ${outItems.map(o => renderValCell(row.outputs[o.id])).join('')}
        </tr>`;
      }).join('');

      const pagination = totalPages > 1
        ? `<div class="truth-pagination">
            <button class="soft" type="button" data-action="truth-prev" ${page === 0 ? 'disabled' : ''}>${C.prevPage}</button>
            <span class="sub">${start + 1}—${Math.min(start + PAGE_SIZE, rows.length)} / ${rows.length}</span>
            <button class="soft" type="button" data-action="truth-next" ${page >= totalPages - 1 ? 'disabled' : ''}>${C.nextPage}</button>
          </div>`
        : '';

      return `<div class="truth-panel">
        <div class="truth-toolbar">
          <span>${C.sandboxTruthHint}</span>
          <span class="truth-summary-badge">${lastActiveRow >= 0 ? '当前行 #' + (lastActiveRow + 1) : '共 ' + rows.length + ' 行'}</span>
        </div>
        <div class="table-scroll">
          <table class="truth-table">
            <thead>${headRow}</thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </div>
        ${pagination}
      </div>`;
    }

    function renderHTML() {
      const { editor, level, lastResult } = getCtx();
      if (!editor) return '';
      if (level) {
        return level.sequential
          ? renderLevelSequential(level, editor, lastResult)
          : renderLevelCombinational(level, editor, lastResult);
      }
      return renderSandbox(editor);
    }

    // 简单结果表（用于原理卡、逐行验证进度与测试详情弹窗）。
    function renderMiniTable(inputs, outputs, rows, showActual = false, limit = 32) {
      const U = root.LuojiUI.utils;
      const keys = [...inputs, ...outputs];
      return `<div class="table-scroll">
        <table>
          <thead>
            <tr>
              ${keys.map(k => `<th>${U.escapeHTML(k)}</th>`).join('')}
              ${showActual ? '<th>验证</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${rows.slice(0, limit).map(row => `<tr>
              ${keys.map((k, i) => {
                const v = i < inputs.length ? row.inputs[k] : (showActual ? row.actual : row.expected)[k];
                return `<td class="${v ? 'one' : 'zero'}">${v ?? '—'}</td>`;
              }).join('')}
              ${showActual ? `<td class="${row.pass ? 'pass-cell' : 'fail-cell'}">${row.pass ? '✓' : '×'}</td>` : ''}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    }

    return {
      reset,
      getActiveRow,
      getActiveStep,
      changePage,
      setStep,
      selectRow,
      renderHTML,
      renderMiniTable
    };
  }

  root.LuojiUI.createTruthTablePanel = createTruthTablePanel;
})(window);
