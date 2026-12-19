(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;

  function createDialogs(getCtx) {
    function modalBody(title, body, extra = '') {
      const U = root.LuojiUI.utils;
      const modal = U.$('modal');
      U.$('modal-content').innerHTML = `<div class="modal-body ${extra}">
        <div class="modal-head">
          <h2 id="modal-title" class="grow">${U.escapeHTML(title)}</h2>
          ${U.iconButton('close', 'close', '关闭')}
        </div>
        ${body}
      </div>`;
      if (!modal.open) modal.showModal();
    }

    function showPrinciple() {
      const { level, analysisPanel } = getCtx();
      if (!level) return;
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const note = level.sequential
        ? '以上为前四步时序，测试会连续执行并保留状态。'
        : level.tests.length > 4
          ? '这里展示前四组输入，完整真值表可在分析中查看。'
          : '0 表示低电平，1 表示高电平。';

      modalBody('原理卡 · ' + level.title, `
        <div class="eyebrow">第 ${level.chapter + 1} 章 · 从理解开始</div>
        <p>${level.principle}</p>
        <div class="truth-mini">${analysisPanel.truthPanel.renderMiniTable(level.inputs, level.outputs, level.tests, false, 4)}</div>
        <p class="sub">${note}<br>三星目标：门数 ≤ ${level.budget.gates}，传播延迟 ≤ ${level.budget.delay}。门数按芯片内部实际逻辑门计算。</p>
        <div class="modal-actions">
          <button class="primary" data-action="close">${C.principleBtnStart} ${U.icon('arrow')}</button>
        </div>
        <p class="sub" style="text-align:center;margin-top:10px">${C.principleFootnote}</p>
      `);
    }

    function showHints() {
      const { level, store, analysisPanel } = getCtx();
      if (!level) return;
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const hintsHTML = level.hints.map((h, i) => `
        <details class="hint" data-hint="${i}">
          <summary>${C.hintTitles[i]}</summary>
          <p>${U.escapeHTML(h)}</p>
        </details>
        ${i === 2 ? `<p class="sub" style="margin:7px 4px">${C.hintSpoilerNote}</p>` : ''}
      `).join('');

      modalBody('提示 · ' + level.title, `
        <p>${C.hintIntro}</p>
        ${hintsHTML}
        <div class="modal-actions">
          <button class="soft" data-action="principle">${C.principleBtnReopen}</button>
          <button class="primary" data-action="close">${C.continueBtn}</button>
        </div>
      `);

      const modal = U.$('modal');
      if (typeof modal.querySelectorAll === 'function') {
        modal.querySelectorAll('[data-hint]').forEach(el => {
          el.addEventListener('toggle', () => {
            if (!el.open) return;
            store.recordHint(level.id, Number(el.dataset.hint));
          });
        });
      }
    }

    function showTestResult(result, level) {
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      const CB = root.LuojiUI.coreBridge;
      const { audio, analysisPanel } = getCtx();
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const report = CB.summarize(result, level);
      const statusEl = U.$('test-status');
      if (statusEl) {
        statusEl.textContent = result.pass ? '全部通过 · ' + result.stars + ' 星' : (report.headline || result.error);
      }

      const starHintsHTML = report.starHints && report.starHints.length
        ? `<div class="star-hints">冲刺三星：${report.starHints.map(U.escapeHTML).join('；')}</div>`
        : '';

      if (result.pass) {
        audio.feedback(true);
        const confetti = Array.from({ length: 18 }, (_, i) =>
          `<i class="confetti" style="--left:${i * 5.5}%;--delay:${(i % 5) * 0.08}s;background:${i % 2 ? '#a6b98c' : '#dca45e'}"></i>`
        ).join('');

        modalBody(C.passTitle, `
          ${confetti}
          <div class="eyebrow">${U.escapeHTML(report.headline)} · ${report.total} 组全部正确</div>
          <h2>${U.escapeHTML(level.title)} 完成</h2>
          <div class="success-stars">${U.starsHTML(result.stars)}</div>
          <div class="success-metrics">
            <span>门数 ${result.gates} / 目标 ${level.budget.gates}</span>
            <span>延迟 ${result.delay} / 目标 ${level.budget.delay}</span>
          </div>
          ${starHintsHTML}
          <div class="reward">已解锁芯片「${U.escapeHTML(level.title)}」<br><span class="sub">你的电路，现在也是一块新的积木。</span></div>
          <div class="modal-actions">
            <button class="soft" data-action="close">${C.optimizeBtn}</button>
            <button class="primary" data-action="next">${level.number === 24 ? C.backHomeBtn : C.nextLevelBtn} ${U.icon('arrow')}</button>
          </div>
          <button class="text-btn" data-action="test-details" style="margin-top:12px">${C.detailsBtn}</button>
        `, 'success');
      } else {
        const failed = (result.rows || []).filter(r => !r.pass);
        const detailsHTML = report.details && report.details.length
          ? `<div class="verify-summary"><b>${U.escapeHTML(report.headline)}</b><ul class="verify-details">${report.details.map(d => `<li>${U.escapeHTML(d)}</li>`).join('')}</ul></div>`
          : '';
        const failTable = failed.length
          ? `<div class="truth-mini">${analysisPanel.truthPanel.renderMiniTable(level.inputs, level.outputs, failed, true, 1)}</div>
             <p class="sub">目标：${level.outputs.map(id => U.escapeHTML(id) + ' = ' + failed[0].expected[id]).join('，')}</p>`
          : '<p class="sub" style="margin-top:8px">输入引脚需要完整接线。</p>';

        modalBody(C.failTitle, `
          <p>${U.escapeHTML(result.error || '检查一下接线，输出还没有全部符合目标。')}</p>
          ${detailsHTML}
          ${failTable}
          <div class="modal-actions">
            <button class="soft" data-action="help">${C.seeHintsBtn}</button>
            <button class="primary" data-action="close">${C.continueBuildBtn}</button>
          </div>
          <button class="text-btn" data-action="test-details" style="margin-top:12px">${C.allResultsBtn}</button>
        `);
      }
    }

    function showTestDetails(page = 0) {
      const { level, lastResult, analysisPanel } = getCtx();
      if (!lastResult || !level) return;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();
      const start = page * 32;
      modalBody(root.LuojiUI.COPY.dialogs.testDetailsTitle,
        analysisPanel.truthPanel.renderMiniTable(level.inputs, level.outputs, lastResult.rows.slice(start), true) +
        `<div class="row spread" style="margin-top:12px">
          <button class="soft" data-action="result-page" data-page="${page - 1}" ${page === 0 ? 'disabled' : ''}>上一页</button>
          <span class="sub">${start + 1}—${Math.min(start + 32, lastResult.rows.length)} / ${lastResult.rows.length}</span>
          <button class="soft" data-action="result-page" data-page="${page + 1}" ${start + 32 >= lastResult.rows.length ? 'disabled' : ''}>下一页</button>
        </div>`
      );
    }

    function wireDialog() {
      const { editor, toast, analysisPanel } = getCtx();
      if (!editor) return;
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const sources = [];
      const targets = [];
      for (const p of editor.circuit.parts) {
        const sp = S.spec(p);
        for (let pin = 0; pin < sp.outputs; pin++) sources.push({ p, pin });
        for (let pin = 0; pin < sp.inputs; pin++) targets.push({ p, pin });
      }
      const option = ({ p, pin }) =>
        `<option value="${U.escapeHTML(JSON.stringify({ part: p.id, pin }))}">${U.escapeHTML(p.label || S.spec(p).name)} · ${U.escapeHTML(p.id)} · 引脚${pin + 1}</option>`;

      const wiresHTML = editor.circuit.wires.map((w, i) =>
        `<div class="wire-item">
          <span>${U.escapeHTML(w.from.part)}·${w.from.pin + 1} → ${U.escapeHTML(w.to.part)}·${w.to.pin + 1}</span>
          <button data-action="delete-wire" data-index="${i}" aria-label="删除第${i + 1}根导线">删除</button>
        </div>`
      ).join('') || `<div class="empty-note">${C.wireEmpty}</div>`;

      modalBody(C.wireTitle, `
        <p>${C.wireIntro}</p>
        <form id="wire-form">
          <label class="form-field">从输出<select name="from" required>${sources.map(option).join('')}</select></label>
          <label class="form-field">到输入<select name="to" required>${targets.map(option).join('')}</select></label>
          <button class="primary full" ${!sources.length || !targets.length ? 'disabled' : ''}>连接</button>
        </form>
        <h3 style="font-size:13px;margin-top:18px">已有导线（${editor.circuit.wires.length}）</h3>
        <div style="max-height:180px;overflow:auto">${wiresHTML}</div>
      `);

      const form = U.$('wire-form');
      if (form) {
        form.addEventListener('submit', e => {
          e.preventDefault();
          const data = new FormData(e.target);
          try {
            editor.wire(JSON.parse(data.get('from')), JSON.parse(data.get('to')));
            toast('已连接');
            wireDialog();
          } catch (error) {
            toast(error.message);
          }
        });
      }
    }

    function showParts() {
      const { editor, analysisPanel } = getCtx();
      if (!editor) return;
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const rowsHTML = editor.circuit.parts.map(p => `
        <div class="saved-design">
          <div class="grow">
            <b>${U.escapeHTML(p.label || S.spec(p).name)}</b>
            <div class="sub">${U.escapeHTML(p.id)} · ${U.escapeHTML(S.spec(p).name)}</div>
          </div>
          ${S.SOURCE.has(p.type) ? `<button class="soft" data-action="toggle-input" data-id="${U.escapeHTML(p.id)}">${editor.sim.read(p.id) ? '关' : '开'}</button>` : ''}
          <button class="soft" data-action="edit-part" data-id="${U.escapeHTML(p.id)}">编辑</button>
        </div>
      `).join('') || `<div class="empty-note">${C.partsEmpty}</div>`;

      modalBody(C.partsTitle, `<p>${C.partsIntro}</p><div style="margin-top:12px">${rowsHTML}</div>`);
    }

    function editPart(id) {
      const { editor, toast, analysisPanel } = getCtx();
      if (!editor) return;
      const U = root.LuojiUI.utils;
      id = id || [...editor.selection][0];
      const p = editor.circuit.parts.find(item => item.id === id);
      if (!p) return;
      editor.selection = new Set([id]);
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const hasDelay = !S.SOURCE.has(p.type) && !['led', 'sevenseg', 'custom'].includes(p.type);
      modalBody(root.LuojiUI.COPY.dialogs.editPartTitle, `
        <form id="part-form">
          <label class="form-field">显示名称<input name="label" maxlength="30" value="${U.escapeHTML(p.label || S.spec(p).name)}" required></label>
          ${hasDelay ? `<label class="form-field">门延迟（逻辑时间单位）<input name="delay" type="number" min="1" max="100" step="1" value="${p.delay || 1}" required></label>` : ''}
          <p class="sub">${U.escapeHTML(p.id)} · ${U.escapeHTML(S.spec(p).name)}</p>
          <div class="modal-actions">
            <button class="soft" type="button" data-action="delete-part-modal">删除元件</button>
            <button class="primary">保存修改</button>
          </div>
        </form>
      `);

      const form = U.$('part-form');
      if (form) {
        form.addEventListener('submit', e => {
          e.preventDefault();
          const data = new FormData(e.target);
          try {
            editor.updatePart(id, {
              label: data.get('label'),
              ...(hasDelay ? { delay: Number(data.get('delay')) } : {})
            });
            U.$('modal').close();
          } catch (error) {
            toast(error.message);
          }
        });
      }
    }

    function saveDialog() {
      const { store, saveDesign, toast, analysisPanel } = getCtx();
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      modalBody(C.saveTitle, `
        <p>${C.saveIntro}</p>
        <form id="save-form">
          <label class="form-field">设计名称<input name="name" required maxlength="40" placeholder="例如：我的小计数器" value="新电路 ${store.designs.length + 1}"></label>
          <button class="primary full">保存新设计</button>
        </form>
        <button class="text-btn" data-action="load-dialog" style="margin-top:15px">查看已保存的 ${store.designs.length} 个设计</button>
      `);

      const form = U.$('save-form');
      if (form) {
        form.addEventListener('submit', e => {
          e.preventDefault();
          saveDesign(new FormData(e.target).get('name'));
          U.$('modal').close();
          toast(C.saveSuccess);
        });
      }
    }

    function loadDialog() {
      const { store, analysisPanel } = getCtx();
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const body = store.designs.length
        ? store.designs.map(d => `
          <div class="saved-design">
            <div class="grow">
              <b>${U.escapeHTML(d.name)}</b>
              <div class="sub">${U.escapeHTML(new Date(d.updatedAt).toLocaleDateString('zh-CN'))} · ${d.circuit?.parts?.length || 0} 个元件</div>
            </div>
            <button class="soft" data-action="load-design" data-id="${U.escapeHTML(d.id)}">打开</button>
            <button class="soft" data-action="remove-design" data-id="${U.escapeHTML(d.id)}">删除</button>
          </div>
        `).join('')
        : `<div class="empty-note">${C.loadEmpty}</div>`;

      modalBody(C.loadTitle, body);
    }

    function packageDialog() {
      const { level, editor, packageChip, toast, audio, analysisPanel } = getCtx();
      if (level || !editor) return;
      const U = root.LuojiUI.utils;
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      const selected = [...editor.selection];
      const infoText = selected.length
        ? '当前选中 ' + selected.length + ' 个元件。选区必须包含完整电路及输入、输出元件。'
        : '没有选区，将封装整张电路板。也可以关闭窗口，用“多选”挑选要封装的电路。';

      modalBody(C.packageTitle, `
        <p>${C.packageIntro}</p>
        <div class="selection-instructions">${infoText}</div>
        <form id="package-form">
          <label class="form-field">芯片名称<input name="name" maxlength="30" required placeholder="给这个小发明起个名字"></label>
          <button class="primary full">封装${selected.length ? '选区' : '整个电路'}</button>
        </form>
      `);

      const form = U.$('package-form');
      if (form) {
        form.addEventListener('submit', e => {
          e.preventDefault();
          try {
            const chip = packageChip(new FormData(e.target).get('name'), selected);
            U.$('modal').close();
            toast('「' + chip.name + '」已加入元件盒');
            audio.feedback(true);
          } catch (error) {
            toast(error.message);
          }
        });
      }
    }

    function sandboxMenu() {
      const C = root.LuojiUI.COPY.dialogs;
      const { analysisPanel } = getCtx();
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      modalBody(C.sandboxMenuTitle, `
        <div class="panel-actions">
          <button class="soft" data-action="save-dialog">保存设计</button>
          <button class="soft" data-action="load-dialog">打开设计</button>
          <button class="soft" data-action="export">导出文件</button>
          <button class="soft" data-action="import">导入文件</button>
          <button class="soft" data-action="package-dialog">封装芯片</button>
          <button class="soft" data-action="parts">管理元件</button>
          <button class="soft" data-action="step-clock">时钟单步</button>
          <button class="soft" data-action="reset">清空电路板</button>
        </div>
        <p style="margin-top:20px">${C.sandboxMenuHint}</p>
      `);
    }

    function settingsDialog() {
      const { store, analysisPanel } = getCtx();
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      modalBody(C.settingsTitle, `
        <div class="settings-row"><span>轻触音效</span><button class="soft" data-action="settings-mute">${store.settings.muted ? '已关闭' : '已开启'}</button></div>
        <div class="settings-row"><span>触觉反馈</span><button class="soft" data-action="settings-vibrate">${store.settings.vibrate ? '已开启' : '已关闭'}</button></div>
        <p style="margin-top:17px">${C.settingsNote}</p>
        <div class="selection-instructions">${C.settingsTip}</div>
      `);
    }

    function sandboxHelp() {
      const C = root.LuojiUI.COPY.dialogs;
      const { analysisPanel } = getCtx();
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      modalBody(C.sandboxHelpTitle, `
        ${C.sandboxHelpBody}
        <div class="modal-actions"><button class="primary" data-action="close">${C.sandboxHelpStart}</button></div>
      `);
    }

    function resetDialog() {
      const { level, analysisPanel } = getCtx();
      const C = root.LuojiUI.COPY.dialogs;
      analysisPanel.setModalClasses(false);
      analysisPanel.onModalClosed();

      modalBody(level ? C.resetLevelTitle : C.resetSandboxTitle, `
        <p>${C.resetBody}</p>
        <div class="modal-actions">
          <button class="soft" data-action="close">${C.resetKeep}</button>
          <button class="primary" data-action="confirm-reset">${C.resetConfirm}</button>
        </div>
      `);
    }

    return {
      modalBody,
      showPrinciple,
      showHints,
      showTestResult,
      showTestDetails,
      wireDialog,
      showParts,
      editPart,
      saveDialog,
      loadDialog,
      packageDialog,
      sandboxMenu,
      settingsDialog,
      sandboxHelp,
      resetDialog
    };
  }

  root.LuojiUI.createDialogs = createDialogs;
})(window);
