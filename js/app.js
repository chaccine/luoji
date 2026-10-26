(function () {
  'use strict';
  const S = window.LogicSim, L = window.LogicLevels, $ = id => document.getElementById(id);
  const app = $('app'), modal = $('modal');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  const icons = {
    back: '<path d="m13 5-7 7 7 7"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    undo: '<path d="m8 5-5 5 5 5M3 10h10a7 7 0 0 1 7 7"/>', redo: '<path d="m16 5 5 5-5 5m5-5H11a7 7 0 0 0-7 7"/>',
    sound: '<path d="M11 5 6 9H3v6h3l5 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    mute: '<path d="M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6"/>',
    settings: '<path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3Z"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.5 1.5L12 12v1m0 3v.1"/>',
    book: '<path d="M12 5v15M3 4c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1V4Z"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>', play: '<path d="m8 5 11 7-11 7V5Z"/>', trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    save: '<path d="M4 3h13l4 4v14H3V3h1Zm3 0v6h10V3M7 21v-8h10v8"/>'
  };
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  const iconButton = (action, name, title, extra = '') => `<button class="icon" data-action="${action}" aria-label="${title}" title="${title}" ${extra}>${icon(name)}</button>`;
  let storageWarning = false;
  function read(key, fallback) { try { const value = localStorage.getItem('luoji-' + key); return value ? JSON.parse(value) : fallback; } catch (_) { return fallback; } }
  function write(key, value) { try { localStorage.setItem('luoji-' + key, JSON.stringify(value)); return true; } catch (_) { if (!storageWarning) { storageWarning = true; toast('浏览器存储已满或不可用，请导出电路以免丢失'); } return false; } }
  let progress = read('progress', {}), chips = read('chips', []), designs = read('designs', []), settings = read('settings', { muted: false, vibrate: true });
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) progress = {};
  if (!Array.isArray(chips)) chips = []; if (!Array.isArray(designs)) designs = [];
  if (!settings || typeof settings !== 'object') settings = { muted: false, vibrate: true };
  chips = chips.filter(chip => { try { S.validate({ parts: [{ id: '芯片', type: 'custom', chip }], wires: [] }); return true; } catch (_) { return false; } });
  let editor = null, currentLevel = null, screen = 'home', currentChapter = 0;
  let clockRunning = false, wave = [], saveTimer, truthTimer, toastTimer, audioContext, testToken = 0, testing = false;
  let lastResult = null, truthPage = 0, analysisMode = 'truth';
  const solved = l => progress[l.id] && Number(progress[l.id].stars) > 0;
  const chapterUnlocked = ch => ch === 0 || L.levels.filter(l => l.chapter === ch - 1).every(solved);
  const stars = n => [1,2,3].map(i => `<span class="star ${i <= n ? 'on' : ''}">★</span>`).join('');
  const allStars = () => L.levels.reduce((n,l) => n + (Number(progress[l.id]?.stars) || 0), 0);
  function toast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.add('show'); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600); }
  function feedback(success = false) {
    if (settings.vibrate && navigator.vibrate) navigator.vibrate(success ? [20, 40, 35] : 8);
    if (settings.muted) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
      if (!audioContext) audioContext = new Audio();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const notes = success ? [523.25, 659.25, 783.99] : [420];
      notes.forEach((frequency, i) => {
        const osc = audioContext.createOscillator(), gain = audioContext.createGain(), start = audioContext.currentTime + i * .09;
        osc.type = 'sine'; osc.frequency.value = frequency; gain.gain.setValueAtTime(.0001, start); gain.gain.exponentialRampToValueAtTime(.035, start + .008); gain.gain.exponentialRampToValueAtTime(.0001, start + .12);
        osc.connect(gain); gain.connect(audioContext.destination); osc.start(start); osc.stop(start + .14);
      });
    } catch (_) { /* 声音不可用时仍可正常搭建。 */ }
  }
  function draftKey() { return currentLevel ? 'draft-' + currentLevel.id : 'sandbox-draft'; }
  function saveDraft() { clearTimeout(saveTimer); if (editor) write(draftKey(), editor.circuit); }
  function teardown() {
    testToken++; testing = false; clearTimeout(truthTimer); saveDraft();
    if (editor) editor.destroy(); editor = null; clockRunning = false; wave = []; modal.close();
  }
  function demoBoard() {
    return `<div class="demo-board pcb" aria-label="两路输入通过与非门点亮一颗灯">
      <svg viewBox="0 0 400 176" role="img" aria-label="与非门电路示意图"><defs><linearGradient id="chip-grad" x2="0" y2="1"><stop stop-color="#363735"/><stop offset="1" stop-color="#20211e"/></linearGradient><radialGradient id="lamp"><stop stop-color="#fff2cf"/><stop offset=".55" stop-color="#ffc179"/><stop offset="1" stop-color="#cf8e46"/></radialGradient></defs>
      <g fill="none" stroke-linecap="round" stroke-width="2.5"><path d="M96 59H142V68H176" stroke="#df9d51"/><path d="M96 111H131V96H176" stroke="#a9b29e"/><path d="M258 82H308" stroke="#e3a053"/></g>
      <g fill="#fffdf7" stroke="#c9c9b8"><rect x="43" y="42" width="53" height="34" rx="7"/><rect x="43" y="94" width="53" height="34" rx="7"/></g>
      <rect x="53" y="53" width="27" height="12" rx="6" fill="#df9d51"/><circle cx="73" cy="59" r="5" fill="#fffdf8"/><rect x="53" y="105" width="27" height="12" rx="6" fill="#cccbbb"/><circle cx="60" cy="111" r="5" fill="#fffdf8"/>
      <g fill="#b5a587"><rect x="169" y="64" width="8" height="7" rx="1"/><rect x="169" y="92" width="8" height="7" rx="1"/><rect x="255" y="79" width="8" height="7" rx="1"/></g>
      <rect x="177" y="52" width="78" height="64" rx="5" fill="#6c745e" opacity=".18" transform="translate(0 4)"/><rect x="177" y="50" width="78" height="64" rx="5" fill="url(#chip-grad)" stroke="#41433a"/><circle cx="185" cy="58" r="2.5" fill="#151813"/>
      <text x="216" y="80" fill="#e5d9c4" font-size="13" text-anchor="middle" font-family="sans-serif">与非门</text><text x="216" y="98" fill="#9b9887" font-size="8" text-anchor="middle" font-family="sans-serif">一切逻辑的起点</text>
      <circle cx="325" cy="82" r="25" fill="#e8af5a" opacity=".12"/><circle cx="325" cy="82" r="18" fill="url(#lamp)" stroke="#cf9f62"/><text x="325" y="119" fill="#7f8b70" font-size="9" text-anchor="middle">亮了！</text></svg>
      <div class="board-caption"><span>连接 · 思考 · 点亮</span><span><i class="live-dot"></i>你的第一块电路板</span></div></div>`;
  }
  function home() {
    teardown(); screen = 'home'; currentLevel = null;
    const completed = L.levels.filter(solved).length;
    app.innerHTML = `<div class="home"><header class="home-head row"><div class="chip-art brand-mark" aria-hidden="true">门<i></i></div><div class="grow"><div class="head-note">从一颗与非门开始</div><h1>门电路工坊</h1></div>${iconButton('settings','settings','设置')}</header>
    <div class="home-grid"><section class="intro"><div class="hero-copy"><h2>一颗门，<br><span>无限可能。</span></h2><p>让抽象的逻辑，<br>变成指尖亮起的电路。<br>慢慢想，亲手搭。</p></div>${demoBoard()}
    <div class="stats"><div class="stat card"><div class="sub">已获星星</div><div class="value">${allStars()} <small>/ 72</small> <span class="star on">★</span></div></div><div class="stat card"><div class="sub">完成关卡</div><div class="value">${completed} <small>/ 24</small></div></div><div class="stat card"><div class="sub">自制芯片</div><div class="value">${chips.length} <small>个</small></div></div></div>
    </section>
    <section><div class="home-section-title row spread"><span>探索逻辑世界</span><span class="sub">四个章节 · 二十四次灵光一现</span></div><div class="chapters">${L.chapters.map((ch, index) => {
      const ls = L.levels.filter(l => l.chapter === index), unlocked = chapterUnlocked(index), total = ls.reduce((s,l) => s + (progress[l.id]?.stars || 0), 0);
      return `<button class="chapter card ${unlocked ? total < 18 ? 'current' : '' : 'locked'}" data-action="chapter" data-index="${index}" ${unlocked ? '' : 'aria-disabled="true"'}><span class="chip-art"><i></i>${String(index + 1).padStart(2,'0')}</span><span class="grow"><h3>${ch.title}</h3><span class="sub">${ch.description}</span><span class="progress-bars">${ls.map(l => `<span class="${solved(l) ? 'filled' : ''}" style="${solved(l) ? 'opacity:' + (.4 + progress[l.id].stars * .2) : ''}"></span>`).join('')}</span></span><span class="score">${unlocked ? `<span class="star on">★</span> ${total}<span class="sub"> / 18</span>` : '完成上一章<br>解锁'}</span></button>`;
    }).join('')}</div></section></div><button class="sandbox-entry card" data-action="sandbox"><span class="sandbox-icon">⊞</span><span class="grow"><b>自由沙盒</b><span class="sub" style="display:block;margin-top:3px">没有标准答案，搭点自己的东西</span></span>${icon('arrow')}</button><footer class="home-foot">把复杂拆成简单<span>·</span>每一次点亮，都是理解</footer></div>`;
  }
  function showChapter(index) {
    if (!chapterUnlocked(index)) { toast('完成上一章的全部关卡，即可解锁'); return; }
    teardown(); screen = 'chapter'; currentChapter = index; currentLevel = null; const ch = L.chapters[index];
    app.innerHTML = `<div class="home"><header class="chapter-header row">${iconButton('home','back','返回工坊')}<div class="grow"><div class="eyebrow">第 ${index + 1} 章 · 六个小挑战</div><h1>${ch.title}</h1></div><div class="chip-art brand-mark">${String(index + 1).padStart(2,'0')}</div></header><p class="chapter-description">${ch.subtitle}。每个电路都从一个问题开始。<br>完成关卡后，你的解法会成为一颗可复用的芯片。</p><div class="chapter-list">${L.levels.filter(l => l.chapter === index).map((l,i) => `<button class="level-card card" data-action="level" data-id="${l.id}"><span class="level-number">${String(i+1).padStart(2,'0')}</span><span class="grow"><h3>${l.title}</h3><span class="sub">${l.sequential ? '时序挑战' : '真值表挑战'} · ${l.tests.length} 组验证${progress[l.id]?.hints?.length ? ' · 已看提示' : ''}</span></span><span class="stars">${stars(progress[l.id]?.stars || 0)}</span></button>`).join('')}</div><button class="soft chapter-back" data-action="sandbox">去沙盒试试想法 ${icon('arrow')}</button></div>`;
  }
  function safeCircuit(value, fallback) { try { validateImportCircuit(value); return S.clone(value); } catch (_) { return S.clone(fallback); } }
  function sandboxStarter() {
    return { parts: [{ id: '开关甲', type: 'switch', label: '甲', x: 40, y: 105 }, { id: '开关乙', type: 'switch', label: '乙', x: 40, y: 235 }, { id: '指示灯', type: 'led', label: '结果', x: 580, y: 170 }], wires: [] };
  }
  function loadLevel(id, options = {}) {
    const level = L.getLevel(id); if (!level) throw new Error('没有找到这个关卡');
    openEditor(level, options.circuit || safeCircuit(read('draft-' + level.id, null), L.starter(level)));
    if (options.principle !== false) showPrinciple(); return getState();
  }
  function sandbox(circuit) { openEditor(null, circuit || safeCircuit(read('sandbox-draft', null), sandboxStarter())); return getState(); }
  function openEditor(level, circuit) {
    teardown(); currentLevel = level; screen = level ? 'level' : 'sandbox'; lastResult = null; truthPage = 0;
    app.innerHTML = `<div class="editor-page"><header class="editor-head row">${iconButton('back','back','返回')}<div class="editor-title grow"><div class="sub">${level ? '第 ' + (level.chapter + 1) + ' 章 · 第 ' + ((level.number - 1) % 6 + 1) + ' 关' : '随时保存 · 自由创造'}</div><h1>${level ? level.title : '自由沙盒'}<span class="tag">${level ? level.sequential ? '时序电路' : '组合逻辑' : '所有元件已就绪'}</span></h1></div><div class="head-actions">${iconButton('undo','undo','撤销','id="undo-btn"')}${iconButton('redo','redo','重做','id="redo-btn"')}${iconButton('mute',settings.muted ? 'mute' : 'sound','切换声音','id="mute-btn"')}${iconButton(level ? 'help' : 'sandbox-help','help','帮助与提示')}</div></header>
    <div class="goal"><span>${level ? '目标' : '工坊手记'}</span><span class="grow">${level ? level.goal : '拖入元件，连接引脚。把你的奇思妙想接成电路。'}</span>${level ? `<button class="text-btn" data-action="principle">原理卡</button>` : ''}</div>
    <div class="editor-workspace"><div class="board-wrap"><canvas id="board" tabindex="0" aria-label="电路编辑区：拖动元件，连接输入输出引脚；也可用下方接线按钮操作">电路编辑器需要支持画布的浏览器。</canvas><div class="board-top"><span class="tag" id="board-mode">${level?.sequential ? '先设置复位，再运行时钟' : '拖动元件 · 滑动连线'}</span><span class="board-hint">空白处拖动平移 · 滚轮 / 双指缩放</span></div><div class="board-warning" id="board-warning" role="status"></div><div class="board-bottom"><span class="board-metric" id="board-metric">已用 0 门 · 等待连接</span><div class="zoom"><button data-action="zoom-out" aria-label="缩小">−</button><button data-action="fit" class="fit" aria-label="适应画布">适应</button><button data-action="zoom-in" aria-label="放大">＋</button></div></div></div>
    <aside class="side-panel"><section class="panel-section card"><div class="row spread"><h3>电路观察</h3><span class="sub">实时</span></div><div id="signal-lights" class="signal-lights"></div><p style="margin-top:12px">橙色导线正在传递高电平。<br>轻点开关，观察信号如何流动。</p></section><section class="panel-section card" id="selection-panel"><h3>搭建小贴士</h3><p>从底部拖入元件，或轻点添加。<br>从一个引脚滑向另一个引脚连线。<br>点选元件或导线后，可以删除。<br>多选模式可以批量移动或封装。</p></section><section class="panel-section card"><div class="row spread"><h3>${level ? '验证目标' : '逻辑分析'}</h3><button class="text-btn" data-action="analysis">展开</button></div><div id="analysis-preview"></div></section></aside></div>
    <div class="editor-controls"><button class="soft" data-action="select" id="select-btn">多选</button><button class="soft" data-action="delete">删除</button><button class="soft" data-action="wire-dialog">接线</button><button class="soft mobile-info" data-action="parts">元件</button><span class="separator"></span><button class="soft" data-action="clock" id="clock-btn">▷ 时钟</button><button class="soft optional" data-action="step-clock">单步</button><button class="soft mobile-info" data-action="analysis">${level ? '真值表' : '分析'}</button>${level ? '<button class="soft optional" data-action="reset">重新搭建</button>' : '<button class="soft" data-action="save-dialog">保存</button><button class="soft" data-action="sandbox-menu">更多</button>'}<span class="grow"></span><span id="test-status" class="test-status optional">${level ? '连接好后，试着测试一下' : '草稿自动保存'}</span></div>
    <footer class="toolbar-shell"><span class="toolbar-label">${level ? '可用元件 · 完成关卡解锁芯片' : '元件盒 · 点击或拖入电路板'}</span><div class="toolbar" id="toolbar" aria-label="元件工具栏"></div><button class="primary test-btn" data-action="test" id="test-btn">${level ? '▷ 测试' : '⊞ 封装'}</button></footer></div>`;
    editor = new window.CircuitEditor($('board'), circuit, { fixed: level ? [...level.inputs, ...level.outputs] : [], onChange: onEditorChange, onSignal: onSignal, onStatus: toast, onFeedback: feedback });
    renderToolbar(); onEditorChange(editor, false); onSignal(editor); updateAnalysis();
  }
  function availableParts() {
    const types = currentLevel ? currentLevel.allowed : Object.keys(S.TYPES).filter(t => t !== 'buffer');
    const parts = types.map(type => ({ type, name: S.spec({ type }).name }));
    for (const chip of chips) if (!currentLevel || (chip.level && L.getLevel(chip.level)?.number < currentLevel.number)) parts.push({ type: 'custom', name: chip.name, chip });
    return parts;
  }
  function renderToolbar() {
    if (editor.toolbarAbort) editor.toolbarAbort.abort();
    editor.toolbarAbort = new AbortController();
    const toolbarSignal = editor.toolbarAbort.signal;
    const parts = availableParts();
    $('toolbar').innerHTML = parts.map((p,i) => `<button class="part-tile ${p.type === 'custom' ? 'custom' : ''}" data-part="${i}" aria-label="添加${escape(p.name)}" title="拖入${escape(p.name)}"><span class="chip-art">${escape(p.name.length > 5 ? p.name.slice(0,4) + '…' : p.name)}</span><small>${p.type === 'custom' ? '已封装' : S.SOURCE.has(p.type) ? '输入' : p.type === 'led' || p.type === 'sevenseg' ? '输出' : '逻辑门'}</small></button>`).join('');
    let drag = null, suppressClick = false;
    $('toolbar').addEventListener('pointerdown', e => {
      const tile = e.target.closest('[data-part]'); if (!tile || e.button !== 0) return;
      suppressClick = false;
      drag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, tile, part: parts[Number(tile.dataset.part)], moved: false };
    }, { signal: toolbarSignal });
    window.addEventListener('pointermove', e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      if (Math.abs(e.clientY - drag.y) > 10) {
        drag.moved = true; try { drag.tile.setPointerCapture(e.pointerId); } catch (_) {}
        const ghost = $('drag-ghost'); ghost.style.display = 'block'; ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; ghost.textContent = drag.part.name;
      }
    }, { signal: toolbarSignal });
    window.addEventListener('pointerup', e => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      const data = drag; drag = null; $('drag-ghost').style.display = 'none'; if (!editor) return;
      suppressClick = data.moved || Math.abs(e.clientX - data.x) > 10;
      const rect = editor.canvas.getBoundingClientRect();
      if (data.moved && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const point = editor.world(editor.local(e)); addPart(data.part, point.x - 40, point.y - 25);
      }
    }, { signal: toolbarSignal });
    window.addEventListener('pointercancel', () => { drag = null; suppressClick = true; $('drag-ghost').style.display = 'none'; }, { signal: toolbarSignal });
    $('toolbar').addEventListener('click', e => {
      const tile = e.target.closest('[data-part]'); if (!tile) return;
      if (suppressClick && e.detail !== 0) { suppressClick = false; return; }
      addPart(parts[Number(tile.dataset.part)]);
    }, { signal: toolbarSignal });
  }
  function addPart(part, x, y) { if (testing) return; const result = editor.placePart(part.type, x, y, part.chip ? { chip: part.chip } : {}); return result; }
  function onEditorChange(ed, save = true) {
    if (!$('undo-btn')) return;
    $('undo-btn').disabled = !ed.history.length; $('redo-btn').disabled = !ed.future.length;
    if (save) { clearTimeout(saveTimer); saveTimer = setTimeout(saveDraft, 350); }
    const selected = ed.circuit.parts.filter(p => ed.selection.has(p.id));
    if (selected.length) {
      const p = selected[0]; $('selection-panel').innerHTML = `<h3>${selected.length > 1 ? '已选 ' + selected.length + ' 个元件' : escape(p.label || S.spec(p).name)}</h3><p>${selected.length > 1 ? '可拖动整组，或在沙盒中封装。' : '点击“编辑”可调整名称与门延迟。'}</p><div class="panel-actions" style="margin-top:10px">${selected.length === 1 ? '<button class="soft" data-action="edit-part">编辑</button>' : ''}<button class="soft" data-action="delete">删除</button>${!currentLevel ? '<button class="soft" data-action="package-dialog">封装选区</button>' : ''}</div>`;
    } else if (ed.selectedWire >= 0) $('selection-panel').innerHTML = '<h3>已选中导线</h3><p>删除后可以重新连接。输入引脚只能接收一个信号，输出可以分叉。</p><button class="soft" data-action="delete" style="margin-top:10px">删除导线</button>';
    else $('selection-panel').innerHTML = '<h3>搭建小贴士</h3><p>从底部拖入元件，或轻点添加。<br>从输出引脚滑向输入引脚连线。<br>也可以使用“接线”按钮精准连接。<br>空白处拖动平移，双指缩放。</p>';
    clearTimeout(truthTimer); truthTimer = setTimeout(updateAnalysis, 100);
  }
  function onSignal(ed) {
    if (!$('signal-lights')) return;
    const state = ed.sim.getState();
    const indicators = ed.circuit.parts.filter(p => S.SOURCE.has(p.type) || p.type === 'led');
    $('signal-lights').innerHTML = indicators.map(p => `<span class="signal-light ${state.values[p.id]?.[0] ? 'on' : ''}"><i></i>${escape(p.label || p.id)} <b>${state.values[p.id]?.[0] || 0}</b></span>`).join('') || '<span class="sub">添加开关和指示灯开始观察</span>';
    let count = 0; try { count = S.gateCount(ed.circuit); } catch (_) {}
    $('board-metric').textContent = `已用 ${count} 门 · ${state.oscillating ? '反馈振荡' : '信号已稳定'}${currentLevel ? ' · 目标 ≤' + currentLevel.budget.gates + ' 门' : ''}`;
    $('board-warning').style.display = state.oscillating ? 'block' : 'none';
    $('board-warning').textContent = '检测到振荡：反馈信号无法稳定。锁存器请先置位或复位，或检查回路接线。';
    wave.push({ time: ed.sim.time, values: S.clone(state.values) }); if (wave.length > 64) wave.shift();
    if (modal.open && $('waveform')) drawWave();
  }
  function modalBody(title, body, extra = '') {
    $('modal-content').innerHTML = `<div class="modal-body ${extra}"><div class="modal-head"><h2 id="modal-title" class="grow">${escape(title)}</h2>${iconButton('close','close','关闭')}</div>${body}</div>`;
    if (!modal.open) modal.showModal();
  }
  function tableHTML(inputs, outputs, rows, actual = false, limit = 32) {
    const keys = [...inputs, ...outputs];
    return `<div class="table-scroll"><table><thead><tr>${keys.map(k => `<th>${escape(k)}</th>`).join('')}${actual ? '<th>验证</th>' : ''}</tr></thead><tbody>${rows.slice(0, limit).map(row => `<tr>${keys.map((k,i) => { const v = i < inputs.length ? row.inputs[k] : (actual ? row.actual : row.expected)[k]; return `<td class="${v ? 'one' : 'zero'}">${v ?? '—'}</td>`; }).join('')}${actual ? `<td class="${row.pass ? 'pass-cell' : 'fail-cell'}">${row.pass ? '✓' : '×'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  function showPrinciple() {
    if (!currentLevel) return; const l = currentLevel;
    modalBody('原理卡 · ' + l.title, `<div class="eyebrow">第 ${l.chapter+1} 章 · 从理解开始</div><p>${l.principle}</p><div class="truth-mini">${tableHTML(l.inputs, l.outputs, l.tests, false, 4)}</div><p class="sub">${l.sequential ? '以上为前四步时序，测试会连续执行并保留状态。' : l.tests.length > 4 ? '这里展示前四组输入，完整真值表可在分析中查看。' : '0 表示低电平，1 表示高电平。'}<br>三星目标：门数 ≤ ${l.budget.gates}，传播延迟 ≤ ${l.budget.delay}。门数按芯片内部实际逻辑门计算。</p><div class="modal-actions"><button class="primary" data-action="close">开始搭建 ${icon('arrow')}</button></div><p class="sub" style="text-align:center;margin-top:10px">随时点击原理卡，回来看看</p>`);
  }
  function showHints() {
    const l = currentLevel; if (!l) return;
    modalBody('提示 · ' + l.title, `<p>看提示不影响星级，只会在记录里标注。</p>${l.hints.map((h,i) => `<details class="hint" data-hint="${i}"><summary>${['① 思路','② 详细原理','③ 关键步骤'][i]}</summary><p>${escape(h)}</p></details>${i === 2 ? '<p class="sub" style="margin:7px 4px">会直接说明参考接法，建议先自己试试。</p>' : ''}`).join('')}<div class="modal-actions"><button class="soft" data-action="principle">重看原理卡</button><button class="primary" data-action="close">继续试试</button></div>`);
    modal.querySelectorAll('[data-hint]').forEach(el => el.addEventListener('toggle', () => {
      if (!el.open) return; const p = progress[l.id] || { stars: 0, hints: [] };
      p.hints = [...new Set([...(p.hints || []), Number(el.dataset.hint)])]; progress[l.id] = p; write('progress', progress);
    }));
  }
  function runTest(options = {}) {
    if (!currentLevel || !editor) throw new Error('请先进入关卡');
    const circuit = S.clone(editor.circuit), level = currentLevel;
    const result = S.verify(circuit, level); lastResult = result;
    if (result.pass) {
      const prev = progress[level.id] || { hints: [] };
      progress[level.id] = { ...prev, stars: Math.max(prev.stars || 0, result.stars), gates: result.gates, delay: result.delay, completedAt: new Date().toISOString() };
      write('progress', progress);
      const chip = { ...S.packageCircuit(circuit, level.title), level: level.id, id: '奖励-' + level.id };
      const i = chips.findIndex(c => c.id === chip.id); if (i >= 0) chips[i] = chip; else chips.push(chip); write('chips', chips);
      renderToolbar();
    }
    if (options.show !== false) showTestResult(result, level);
    return result;
  }
  async function animateTest() {
    if (testing || !currentLevel) return; clockRunning = false; updateClockButton(); testing = true;
    const token = ++testToken, level = currentLevel, circuit = S.clone(editor.circuit), sim = new S.Simulator(circuit);
    $('test-btn').disabled = true; $('test-btn').textContent = '测试中';
    modalBody('逐行验证 · ' + level.title, '<p id="test-progress">准备输入信号…</p><div class="truth-mini" id="test-live"></div><button class="soft full" data-action="cancel-test">取消测试</button>');
    const rows = []; let batch = Math.max(1, Math.ceil(level.tests.length / 16));
    for (let i = 0; i < level.tests.length; i++) {
      if (token !== testToken || !editor) return;
      const row = level.tests[i]; sim.setInputs(row.inputs); const settled = sim.settle();
      const actual = Object.fromEntries(level.outputs.map(id => [id, sim.read(id)]));
      rows.push({ ...row, actual, pass: !settled.oscillating && level.outputs.every(id => actual[id] === row.expected[id]) });
      if (i % batch === 0 || i === level.tests.length - 1) {
        if ($('test-progress')) $('test-progress').textContent = `正在检查 ${i + 1} / ${level.tests.length} 组${row.label ? ' · ' + row.label : ''}`;
        if ($('test-live')) $('test-live').innerHTML = tableHTML(level.inputs, level.outputs, rows.slice(-5), true, 5);
        await new Promise(resolve => setTimeout(resolve, 85));
      }
    }
    if (token !== testToken || !editor) return;
    testing = false; $('test-btn').disabled = false; $('test-btn').textContent = '▷ 测试';
    runTest();
  }
  function cancelTest() { testToken++; testing = false; modal.close(); if ($('test-btn')) { $('test-btn').disabled = false; $('test-btn').textContent = currentLevel ? '▷ 测试' : '⊞ 封装'; } }
  function showTestResult(result, level) {
    $('test-status').textContent = result.pass ? '全部通过 · ' + result.stars + ' 星' : result.error;
    if (result.pass) {
      feedback(true);
      modalBody('每一条连接，都有了答案', `${Array.from({length:18},(_,i)=>`<i class="confetti" style="--left:${i*5.5}%;--delay:${(i%5)*.08}s;background:${i%2?'#a6b98c':'#dca45e'}"></i>`).join('')}<div class="eyebrow">测试通过 · ${result.rows.length} 组全部正确</div><h2>${level.title} 完成</h2><div class="success-stars">${stars(result.stars)}</div><div class="success-metrics"><span>门数 ${result.gates} / 目标 ${level.budget.gates}</span><span>延迟 ${result.delay} / 目标 ${level.budget.delay}</span></div><div class="reward">已解锁芯片「${level.title}」<br><span class="sub">你的电路，现在也是一块新的积木。</span></div><div class="modal-actions"><button class="soft" data-action="close">再优化</button><button class="primary" data-action="next">${level.number === 24 ? '回到工坊' : '下一关'} ${icon('arrow')}</button></div><button class="text-btn" data-action="test-details" style="margin-top:12px">查看完整测试结果</button>`, 'success');
    } else {
      const failed = result.rows.filter(r => !r.pass);
      modalBody('还差一点，再试试', `<p>${escape(result.error || '检查一下接线，输出还没有全部符合目标。')}</p><p class="sub" style="margin-top:8px">${failed.length ? '下面是首个错误。橙色是你的输出，目标值见下方。' : '输入引脚需要完整接线。'}</p>${failed.length ? '<div class="truth-mini">' + tableHTML(level.inputs, level.outputs, failed, true, 1) + '</div><p class="sub">目标：' + level.outputs.map(id => escape(id) + ' = ' + failed[0].expected[id]).join('，') + '</p>' : ''}<div class="modal-actions"><button class="soft" data-action="help">看看提示</button><button class="primary" data-action="close">继续搭建</button></div><button class="text-btn" data-action="test-details" style="margin-top:12px">查看全部结果</button>`);
    }
  }
  function showTestDetails(page = 0) {
    if (!lastResult) return; const start = page * 32;
    modalBody('测试记录', tableHTML(currentLevel.inputs, currentLevel.outputs, lastResult.rows.slice(start), true) + `<div class="row spread" style="margin-top:12px"><button class="soft" data-action="result-page" data-page="${page-1}" ${page===0?'disabled':''}>上一页</button><span class="sub">${start + 1}—${Math.min(start+32,lastResult.rows.length)} / ${lastResult.rows.length}</span><button class="soft" data-action="result-page" data-page="${page+1}" ${start+32>=lastResult.rows.length?'disabled':''}>下一页</button></div>`);
  }
  function hasFeedback(circuit) {
    const { nodes, wires } = S.flatten(circuit), indegree = new Map(nodes.map(n=>[n.id,0])), next = new Map(nodes.map(n=>[n.id,[]]));
    wires.forEach(w => { indegree.set(w.to.part, indegree.get(w.to.part)+1); next.get(w.from.part).push(w.to.part); });
    const queue = nodes.filter(n => !indegree.get(n.id)).map(n=>n.id); let visited=0;
    while(queue.length){const id=queue.pop();visited++;for(const to of next.get(id)){indegree.set(to,indegree.get(to)-1);if(!indegree.get(to))queue.push(to);}}
    return visited !== nodes.length;
  }
  function truthTable(circuit = editor.circuit) {
    const inputs = circuit.parts.filter(p=>S.SOURCE.has(p.type)).map(p=>p.id);
    const outputParts = circuit.parts.filter(p=>p.type==='led'||p.type==='sevenseg');
    const ports = outputParts.flatMap(p=>p.type==='led'?[{id:p.id,part:p.id,pin:0}]:Array.from({length:7},(_,i)=>({id:p.id+'·'+['上','右上','右下','下','左下','左上','中'][i],part:p.id,pin:i})));
    if (hasFeedback(circuit) || circuit.parts.some(p=>p.type==='clock')) return { sequential:true,inputs,outputs:ports.map(p=>p.id),rows:[] };
    if(inputs.length>8) return {error:'超过 8 个输入时，请用开关逐组观察，避免展开过大的真值表。',inputs,outputs:[],rows:[]};
    const rows=[];
    for(let n=0;n<2**inputs.length;n++){
      const sim=new S.Simulator(circuit),values=Object.fromEntries(inputs.map((id,i)=>[id,(n>>(inputs.length-1-i))&1]));
      sim.setInputs(values);const result=sim.settle(); rows.push({inputs:values,expected:Object.fromEntries(ports.map(p=>[p.id,sim.read(p.part,p.pin)])),stable:result.stable});
    }
    return { inputs,outputs:ports.map(p=>p.id),rows,sequential:false };
  }
  function updateAnalysis() {
    if(!editor || !$('analysis-preview')) return;
    if(currentLevel){$('analysis-preview').innerHTML=`<p>${currentLevel.tests.length} 组${currentLevel.sequential?'时序':'输入'}验证<br>三星目标：≤ ${currentLevel.budget.gates} 门<br>传播延迟：≤ ${currentLevel.budget.delay}</p><div class="stars" style="margin-top:10px">${stars(progress[currentLevel.id]?.stars||0)}</div>`;return;}
    const table=truthTable();
    $('analysis-preview').innerHTML=table.sequential?'<p>检测到时钟或反馈回路。<br>运行时钟，查看状态随时间的变化。</p><button class="soft" data-action="analysis" style="margin-top:10px">查看波形</button>':table.error?`<p>${table.error}</p>`:table.outputs.length?tableHTML(table.inputs,table.outputs,table.rows,false,4):'<p>添加指示灯或数码管后，真值表会在这里实时出现。</p>';
    if(modal.open&&$('analysis-content')&&analysisMode==='truth')renderAnalysisContent();
  }
  function showAnalysis(mode) {
    if(!editor)return; const sequential=currentLevel?.sequential||hasFeedback(editor.circuit)||editor.circuit.parts.some(p=>p.type==='clock');
    analysisMode=mode||(sequential?'wave':'truth');
    modalBody('电路分析', `<div class="row" style="margin-bottom:14px"><button class="soft" data-action="analysis-truth">${currentLevel?'目标真值表':'实时真值表'}</button><button class="soft" data-action="analysis-wave">信号波形</button></div><div id="analysis-content"></div>`);
    renderAnalysisContent();
  }
  function renderAnalysisContent(){
    const el=$('analysis-content');if(!el||!editor)return;
    if(analysisMode==='wave'){el.innerHTML='<p class="sub">横轴为采样次序，纵轴为信号高低电平；保留最近 64 次交互。时钟每半周期约 650 毫秒，门传播使用独立逻辑时间。</p><canvas id="waveform" class="wave-canvas" style="margin-top:12px" aria-label="电路信号波形"></canvas><div class="modal-actions"><button class="soft" data-action="step-clock">时钟单步</button><button class="primary" data-action="clock">启动 / 暂停时钟</button></div>';drawWave();return;}
    const table=currentLevel?{inputs:currentLevel.inputs,outputs:currentLevel.outputs,rows:currentLevel.tests}:truthTable();
    if(table.sequential){el.innerHTML='<p class="sub">反馈电路的输出取决于历史状态，不能用单一真值表描述。请切换到信号波形查看。</p>';return;}
    if(table.error){el.innerHTML=`<p class="sub">${table.error}</p>`;return;}
    if(!table.outputs.length){el.innerHTML='<p class="sub">先添加指示灯或数码管作为电路输出。</p>';return;}
    truthPage=Math.min(truthPage,Math.max(0,Math.ceil(table.rows.length/32)-1));const start=truthPage*32;
    el.innerHTML=tableHTML(table.inputs,table.outputs,table.rows.slice(start))+`<div class="row spread" style="margin-top:12px"><button class="soft" data-action="truth-prev" ${truthPage===0?'disabled':''}>上一页</button><span class="sub">${start+1}—${Math.min(start+32,table.rows.length)} / ${table.rows.length}</span><button class="soft" data-action="truth-next" ${start+32>=table.rows.length?'disabled':''}>下一页</button></div>`;
  }
  function drawWave(){
    const canvas=$('waveform');if(!canvas||!editor)return; const ctx=canvas.getContext('2d'),parts=editor.circuit.parts.filter(p=>S.SOURCE.has(p.type)||p.type==='led').slice(0,12);
    const w=canvas.getBoundingClientRect().width||380,h=Math.max(120,parts.length*33+25),dpr=window.devicePixelRatio||1;canvas.style.height=h+'px';canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);ctx.fillStyle='#f5f1e8';ctx.fillRect(0,0,w,h);
    const samples=wave.slice(-32),left=65,right=w-12,step=(right-left)/Math.max(1,samples.length-1);
    ctx.font='10px sans-serif';
    parts.forEach((p,i)=>{const y=17+i*33;ctx.fillStyle='#8b7b63';ctx.fillText((p.label||p.id).slice(0,6),5,y+11);ctx.strokeStyle='#e3d9c6';ctx.beginPath();ctx.moveTo(left,y+20);ctx.lineTo(right,y+20);ctx.stroke();ctx.strokeStyle=p.type==='clock'?'#8a9c70':'#cc8a3e';ctx.lineWidth=1.8;ctx.beginPath();samples.forEach((s,k)=>{const val=s.values[p.id]?.[0]||0,py=y+(val?1:20),x=left+k*step;if(k===0)ctx.moveTo(x,py);else{const prev=samples[k-1].values[p.id]?.[0]||0;ctx.lineTo(x,y+(prev?1:20));ctx.lineTo(x,py);}});ctx.stroke();});
    if(!parts.length){ctx.fillStyle='#8b7b63';ctx.fillText('添加输入与指示灯，观察信号变化。',15,35);}
  }
  function updateClockButton(){if($('clock-btn')){$('clock-btn').textContent=clockRunning?'Ⅱ 暂停':'▷ 时钟';$('clock-btn').classList.toggle('active',clockRunning);}}
  function clockToggle(){if(!editor)return;if(!editor.circuit.parts.some(p=>p.type==='clock')){toast('请先添加一个时钟元件');return;}clockRunning=!clockRunning;updateClockButton();}
  function wireDialog(){
    if(!editor)return;
    const sources=[],targets=[];
    for(const p of editor.circuit.parts){const sp=S.spec(p);for(let pin=0;pin<sp.outputs;pin++)sources.push({p,pin});for(let pin=0;pin<sp.inputs;pin++)targets.push({p,pin});}
    const option=({p,pin})=>`<option value="${escape(JSON.stringify({part:p.id,pin}))}">${escape(p.label||S.spec(p).name)} · ${escape(p.id)} · 引脚${pin+1}</option>`;
    modalBody('精准接线',`<p>一个输出可以分叉到多个输入。重新连接已有输入时，会替换原来的导线。</p><form id="wire-form"><label class="form-field">从输出<select name="from" required>${sources.map(option).join('')}</select></label><label class="form-field">到输入<select name="to" required>${targets.map(option).join('')}</select></label><button class="primary full" ${!sources.length||!targets.length?'disabled':''}>连接</button></form><h3 style="font-size:13px;margin-top:20px">已有导线（${editor.circuit.wires.length}）</h3><div style="max-height:180px;overflow:auto">${editor.circuit.wires.map((w,i)=>`<div class="wire-item"><span>${escape(w.from.part)}·${w.from.pin+1} → ${escape(w.to.part)}·${w.to.pin+1}</span><button data-action="delete-wire" data-index="${i}" aria-label="删除第${i+1}根导线">删除</button></div>`).join('')||'<div class="empty-note">还没有导线</div>'}</div>`);
    $('wire-form').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.target);try{editor.wire(JSON.parse(data.get('from')),JSON.parse(data.get('to')));toast('已连接');wireDialog();}catch(error){toast(error.message);}});
  }
  function showParts(){
    modalBody('元件与输入',`<p>选择元件后可修改名称、调整延迟或删除。开关和按钮也可以在这里切换。</p><div style="margin-top:12px">${editor.circuit.parts.map(p=>`<div class="saved-design"><div class="grow"><b>${escape(p.label||S.spec(p).name)}</b><div class="sub">${escape(p.id)} · ${escape(S.spec(p).name)}</div></div>${S.SOURCE.has(p.type)?`<button class="soft" data-action="toggle-input" data-id="${escape(p.id)}">${editor.sim.read(p.id)?'关':'开'}</button>`:''}<button class="soft" data-action="edit-part" data-id="${escape(p.id)}">编辑</button></div>`).join('')||'<div class="empty-note">点击底部元件按钮开始添加</div>'}</div>`);
  }
  function editPart(id){
    id=id||[...editor.selection][0];const p=editor.circuit.parts.find(p=>p.id===id);if(!p)return;editor.selection=new Set([id]);
    const hasDelay=!S.SOURCE.has(p.type)&&!['led','sevenseg','custom'].includes(p.type);
    modalBody('编辑元件',`<form id="part-form"><label class="form-field">显示名称<input name="label" maxlength="30" value="${escape(p.label||S.spec(p).name)}" required></label>${hasDelay?`<label class="form-field">门延迟（逻辑时间单位）<input name="delay" type="number" min="1" max="100" step="1" value="${p.delay||1}" required></label>`:''}<p class="sub">${escape(p.id)} · ${escape(S.spec(p).name)}</p><div class="modal-actions"><button class="soft" type="button" data-action="delete-part-modal">删除元件</button><button class="primary">保存修改</button></div></form>`);
    $('part-form').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.target);try{editor.updatePart(id,{label:data.get('label'),...(hasDelay?{delay:Number(data.get('delay'))}:{})});modal.close();}catch(error){toast(error.message);}});
  }
  function saveDesign(name='未命名电路',id){
    if(!editor)throw new Error('请先打开沙盒');const design={id:id||'设计-'+Date.now()+'-'+Math.random().toString(36).slice(2,6),name:String(name).slice(0,40)||'未命名电路',updatedAt:new Date().toISOString(),circuit:S.clone(editor.circuit)};
    const index=designs.findIndex(d=>d.id===design.id);if(index>=0)designs[index]=design;else designs.push(design);
    write('designs',designs);return S.clone(design);
  }
  function loadDesign(id){const design=designs.find(d=>d.id===id);if(!design)throw new Error('没有找到设计');validateImportCircuit(design.circuit);sandbox(design.circuit);return getState();}
  function saveDialog(){modalBody('保存到我的工坊',`<p>草稿会自动保存。命名保存可以保留多个不同的设计。</p><form id="save-form"><label class="form-field">设计名称<input name="name" required maxlength="40" placeholder="例如：我的小计数器" value="新电路 ${designs.length+1}"></label><button class="primary full">保存新设计</button></form><button class="text-btn" data-action="load-dialog" style="margin-top:15px">查看已保存的 ${designs.length} 个设计</button>`);$('save-form').addEventListener('submit',e=>{e.preventDefault();saveDesign(new FormData(e.target).get('name'));modal.close();toast('设计已保存到这台设备');});}
  function loadDialog(){modalBody('我的设计',designs.length?designs.map(d=>`<div class="saved-design"><div class="grow"><b>${escape(d.name)}</b><div class="sub">${escape(new Date(d.updatedAt).toLocaleDateString('zh-CN'))} · ${d.circuit?.parts?.length||0} 个元件</div></div><button class="soft" data-action="load-design" data-id="${escape(d.id)}">打开</button><button class="soft" data-action="remove-design" data-id="${escape(d.id)}">删除</button></div>`).join(''):'<div class="empty-note">这里还没有设计。<br><br>搭好电路后，给它起个名字吧。</div>');}
  function exportJSON(){if(!editor)throw new Error('请先打开电路');return JSON.stringify({format:'luoji-circuit',version:1,name:currentLevel?.title||'我的电路',circuit:editor.circuit},null,2);}
  function download(){const data=exportJSON(),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='门电路工坊-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('电路已导出');}
  function validateImportCircuit(circuit){
    S.validate(circuit);
    function visit(c){for(const p of c.parts){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>100000||Math.abs(p.y)>100000)throw new Error('元件坐标无效');if(p.label!==undefined&&typeof p.label!=='string')throw new Error('元件名称无效');if(p.type==='custom')visit(p.chip.circuit);}}
    visit(circuit);return true;
  }
  function importJSON(text){if(typeof text==='string'&&text.length>2000000)throw new Error('文件过大，请导入 2 MB 以内的电路');const data=typeof text==='string'?JSON.parse(text):S.clone(text);if(data.format&&(data.format!=='luoji-circuit'||data.version!==1))throw new Error('不支持的电路文件版本');const c=data.circuit||data;validateImportCircuit(c);sandbox(c);saveDraft();toast('电路已导入');return getState();}
  function packageChip(name,selected){
    if(!editor)throw new Error('请先打开电路');const chip={...S.packageCircuit(editor.circuit,name,selected),id:'自制-'+Date.now()+'-'+Math.random().toString(36).slice(2,6)};chips.push(chip);write('chips',chips);renderToolbar();return S.clone(chip);
  }
  function packageDialog(){
    if(currentLevel)return;const selected=[...editor.selection];
    modalBody('把电路封装成芯片',`<p>开关、按钮和时钟成为输入引脚，指示灯成为输出引脚。芯片保留内部门延迟与反馈，也可以继续嵌套封装。</p><div class="selection-instructions">${selected.length?'当前选中 '+selected.length+' 个元件。选区必须包含完整电路及输入、输出元件。':'没有选区，将封装整张电路板。也可以关闭窗口，用“多选”挑选要封装的电路。'}</div><form id="package-form"><label class="form-field">芯片名称<input name="name" maxlength="30" required placeholder="给这个小发明起个名字"></label><button class="primary full">封装${selected.length?'选区':'整个电路'}</button></form>`);
    $('package-form').addEventListener('submit',e=>{e.preventDefault();try{const chip=packageChip(new FormData(e.target).get('name'),selected);modal.close();toast('「'+chip.name+'」已加入元件盒');feedback(true);}catch(error){toast(error.message);}});
  }
  function sandboxMenu(){modalBody('沙盒工具箱','<div class="panel-actions"><button class="soft" data-action="save-dialog">保存设计</button><button class="soft" data-action="load-dialog">打开设计</button><button class="soft" data-action="export">导出文件</button><button class="soft" data-action="import">导入文件</button><button class="soft" data-action="package-dialog">封装芯片</button><button class="soft" data-action="parts">管理元件</button><button class="soft" data-action="step-clock">时钟单步</button><button class="soft" data-action="reset">清空电路板</button></div><p style="margin-top:20px">设计保存在当前浏览器中，导出文件可以备份或分享。封装芯片需要完整的输入、输出接口。</p>');}
  function settingsDialog(){modalBody('工坊设置',`<div class="settings-row"><span>轻触音效</span><button class="soft" data-action="settings-mute">${settings.muted?'已关闭':'已开启'}</button></div><div class="settings-row"><span>触觉反馈</span><button class="soft" data-action="settings-vibrate">${settings.vibrate?'已开启':'已关闭'}</button></div><p style="margin-top:17px">所有进度与设计保存在这台设备的浏览器中。没有账号，也不需要网络。</p><div class="selection-instructions">在电路板上：拖动元件移动，拖动空白处平移，双指或滚轮缩放。<br><span class="kbd">撤销</span> 支持组合键，接线面板支持键盘操作。</div>`);}
  function sandboxHelp(){modalBody('欢迎来到自由沙盒','<p>从底部拖入元件，也可以点击添加。将输出引脚连接到输入引脚；同一个输出可以分叉，多路信号不能同时驱动一个输入。</p><div class="hint"><p>轻点开关改变电平，按住按钮产生脉冲。添加时钟后点击“时钟”开始运行，或用单步观察每一次边沿。</p></div><div class="hint"><p>“分析”可以查看组合电路真值表与信号波形。“更多”可以保存、打开、导入或导出设计。封装完整电路，让它成为你自己的芯片。</p></div><div class="modal-actions"><button class="primary" data-action="close">开始创造</button></div>');}
  function getState(){return {screen,level:currentLevel?.id||null,circuit:editor?S.clone(editor.circuit):null,simulation:editor?editor.sim.getState():null,view:editor?{...editor.view}:null,selection:editor?[...editor.selection]:[],progress:S.clone(progress),chips:S.clone(chips),designs:S.clone(designs),clockRunning,undo:editor?.history.length||0,redo:editor?.future.length||0,lastResult:S.clone(lastResult)};}
  function hookAddPart(type, x, y, extra = {}) {
    if (!editor) throw new Error('请先打开电路');
    if (typeof type === 'object' && type) { const part = type; const { type: kind, x: px, y: py, ...options } = part; return editor.placePart(kind, px, py, options); }
    if (typeof x === 'object' && x) { const { x: px, y: py, ...options } = x; return editor.placePart(type, px, py, options); }
    return editor.placePart(type, x, y, extra);
  }
  function hookAddWire(from, to, fromPin = 0, toPin = 0) {
    if (!editor) throw new Error('请先打开电路');
    if (from && from.from && from.to && to === undefined) return editor.wire(from.from, from.to);
    if (typeof to === 'number' && typeof fromPin === 'string') return editor.wire({ part: from, pin: to }, { part: fromPin, pin: toPin });
    return editor.wire(typeof from === 'string' ? { part: from, pin: fromPin } : from, typeof to === 'string' ? { part: to, pin: toPin } : to);
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-action]');if(!target||target.disabled)return;const action=target.dataset.action;
    try{
      switch(action){
        case 'home':home();break;
        case 'chapter':showChapter(Number(target.dataset.index));break;
        case 'level':loadLevel(target.dataset.id);break;
        case 'sandbox':sandbox();break;
        case 'back':currentLevel?showChapter(currentLevel.chapter):home();break;
        case 'close':if(testing)cancelTest();else modal.close();break;
        case 'settings':settingsDialog();break;
        case 'mute':settings.muted=!settings.muted;write('settings',settings);$('mute-btn').innerHTML=icon(settings.muted?'mute':'sound');toast(settings.muted?'声音已关闭':'声音已开启');break;
        case 'settings-mute':settings.muted=!settings.muted;write('settings',settings);settingsDialog();break;
        case 'settings-vibrate':settings.vibrate=!settings.vibrate;write('settings',settings);settingsDialog();break;
        case 'undo':editor.undo();break;
        case 'redo':editor.redo();break;
        case 'select':editor.multiSelect=!editor.multiSelect;target.classList.toggle('active',editor.multiSelect);target.textContent=editor.multiSelect?'多选中':'多选';toast(editor.multiSelect?'点击元件加入选区，再关闭多选以移动整组':'已退出多选');break;
        case 'delete':editor.deleteSelection();break;
        case 'delete-part-modal':if(editor.deleteSelection())modal.close();break;
        case 'fit':editor.fit();break;
        case 'zoom-in':editor.zoom(1.25);break;
        case 'zoom-out':editor.zoom(.8);break;
        case 'principle':showPrinciple();break;
        case 'help':showHints();break;
        case 'sandbox-help':sandboxHelp();break;
        case 'wire-dialog':wireDialog();break;
        case 'delete-wire':editor.deleteWire(Number(target.dataset.index));wireDialog();break;
        case 'parts':showParts();break;
        case 'edit-part':editPart(target.dataset.id);break;
        case 'toggle-input':editor.toggle(target.dataset.id);showParts();break;
        case 'test':currentLevel?animateTest():packageDialog();break;
        case 'cancel-test':cancelTest();break;
        case 'test-details':showTestDetails();break;
        case 'result-page':showTestDetails(Number(target.dataset.page));break;
        case 'next':{const next=L.getLevel(currentLevel.number+1);if(next&&chapterUnlocked(next.chapter))loadLevel(next.id);else home();break;}
        case 'clock':clockToggle();break;
        case 'step-clock':if(editor.circuit.parts.some(p=>p.type==='clock'))editor.tickClocks();else toast('请先添加一个时钟元件');break;
        case 'analysis':showAnalysis();break;
        case 'analysis-truth':showAnalysis('truth');break;
        case 'analysis-wave':showAnalysis('wave');break;
        case 'truth-prev':truthPage--;renderAnalysisContent();break;
        case 'truth-next':truthPage++;renderAnalysisContent();break;
        case 'save-dialog':saveDialog();break;
        case 'load-dialog':loadDialog();break;
        case 'load-design':loadDesign(target.dataset.id);break;
        case 'remove-design':designs=designs.filter(d=>d.id!==target.dataset.id);write('designs',designs);loadDialog();break;
        case 'sandbox-menu':sandboxMenu();break;
        case 'export':download();break;
        case 'import':$('import-file').click();break;
        case 'package-dialog':packageDialog();break;
        case 'reset':modalBody(currentLevel?'重新搭建':'清空电路板','<p>当前电路将被清空。你仍然可以用撤销恢复本次操作。</p><div class="modal-actions"><button class="soft" data-action="close">继续保留</button><button class="primary" data-action="confirm-reset">清空</button></div>');break;
        case 'confirm-reset':clockRunning=false;updateClockButton();editor.setCircuit(currentLevel?L.starter(currentLevel):{parts:[],wires:[]});editor.fit();modal.close();break;
      }
    }catch(error){toast(error.message);}
  });
  modal.addEventListener('cancel',()=>{if(testing)cancelTest();});
  modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(testing)cancelTest();else modal.close();}}});
  $('import-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2000000)throw new Error('文件过大，请导入 2 MB 以内的电路');importJSON(await file.text());}catch(error){toast('导入失败：'+error.message);}e.target.value='';});
  window.addEventListener('pagehide',saveDraft);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){saveDraft();clockRunning=false;updateClockButton();}});
  setInterval(()=>{if(editor&&clockRunning&&!testing&&!document.hidden)editor.tickClocks();},650);
  window.__game={
    version:1,levels:L.levels,getLevels(){return S.clone(L.levels);},loadLevel,loadReference(id=currentLevel?.id){const l=L.getLevel(id);return loadLevel(id,{circuit:l.reference,principle:false});},
    openSandbox:sandbox,home,getState,
    addPart:hookAddPart,placePart:hookAddPart,addWire:hookAddWire,
    placeChip(id,x,y){const chip=chips.find(c=>c.id===id);if(!chip)throw new Error('没有找到芯片');return editor.placePart('custom',x,y,{chip});},
    wire:hookAddWire,
    toggle(id,value){return editor.toggle(id,value);},setInput(id,value){return editor.toggle(id,value);},
    select(ids){editor.selection=new Set(Array.isArray(ids)?ids:[ids]);editor.changed(false);},deleteSelection(){return editor.deleteSelection();},
    undo(){return editor.undo();},redo(){return editor.redo();},runTest(options={show:false}){return runTest(options);},
    getCircuit(){return S.clone(editor.circuit);},setCircuit(circuit){validateImportCircuit(circuit);editor.setCircuit(circuit);editor.fit();return getState();},
    tick(){editor.tickClocks();return editor.sim.getState();},step(){editor.sim.step();editor.signal();return editor.sim.getState();},
    save:saveDesign,load:loadDesign,listDesigns(){return S.clone(designs);},exportJSON,importJSON,packageChip,
    saveSandbox:saveDesign,loadSandbox:loadDesign,exportSandbox:exportJSON,importSandbox:importJSON,
    sandbox:{save:saveDesign,load:loadDesign,exportJSON,importJSON,packageChip,listDesigns(){return S.clone(designs);}},
    getTruthTable:truthTable,getWaveform(){return S.clone(wave);},getChips(){return S.clone(chips);},
    setMuted(value){settings.muted=!!value;write('settings',settings);},getProgress(){return S.clone(progress);},showPrinciple,showHints,openHelp(){currentLevel?showHints():sandboxHelp();}
  };
  home();
})();
