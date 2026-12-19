(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;

  const $ = id => document.getElementById(id);

  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, s => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[s]));

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  const ICONS = {
    back: '<path d="m13 5-7 7 7 7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    undo: '<path d="m8 5-5 5 5 5M3 10h10a7 7 0 0 1 7 7"/>',
    redo: '<path d="m16 5 5 5-5 5m5-5H11a7 7 0 0 0-7 7"/>',
    sound: '<path d="M11 5 6 9H3v6h3l5 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    mute: '<path d="M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6"/>',
    settings: '<path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3Z"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.5 1.5L12 12v1m0 3v.1"/>',
    book: '<path d="M12 5v15M3 4c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1V4Z"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    save: '<path d="M4 3h13l4 4v14H3V3h1Zm3 0v6h10V3M7 21v-8h10v8"/>'
  };

  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || '') +
      '</svg>';
  }

  function iconButton(action, name, title, extra = '') {
    return `<button class="icon" data-action="${action}" aria-label="${escapeHTML(title)}" title="${escapeHTML(title)}" ${extra}>${icon(name)}</button>`;
  }

  function starsHTML(n) {
    return [1, 2, 3].map(i => `<span class="star ${i <= n ? 'on' : ''}">★</span>`).join('');
  }

  // VM 测试环境里 window.innerWidth 为 undefined，默认按桌面宽度处理。
  function isMobileViewport() {
    const width = Number(root.innerWidth);
    return Number.isFinite(width) && width > 0 ? width <= 800 : false;
  }

  function readCurrentInputs(editor) {
    const out = {};
    if (!editor || !editor.circuit || !editor.sim) return out;
    for (const p of editor.circuit.parts) {
      if (S.SOURCE.has(p.type)) {
        out[p.id] = editor.sim.read(p.id) ? 1 : 0;
      }
    }
    return out;
  }

  function getClosestAction(target) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest('[data-action]');
  }

  function getClosest(target, selector) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest(selector);
  }

  function setClass(el, name, enabled) {
    if (!el || !el.classList) return;
    if (typeof el.classList.toggle === 'function') {
      el.classList.toggle(name, !!enabled);
    } else if (enabled && typeof el.classList.add === 'function') {
      el.classList.add(name);
    } else if (!enabled && typeof el.classList.remove === 'function') {
      el.classList.remove(name);
    }
  }

  root.LuojiUI.utils = {
    $,
    escapeHTML,
    clamp,
    icon,
    iconButton,
    starsHTML,
    isMobileViewport,
    readCurrentInputs,
    getClosestAction,
    getClosest,
    setClass
  };
})(window);
