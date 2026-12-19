(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const L = root.LogicLevels;

  function renderChapter(store, index) {
    const U = root.LuojiUI.utils;
    const C = root.LuojiUI.COPY.chapter;
    const ch = L.chapters[index];
    const levelsHTML = L.levels.filter(l => l.chapter === index).map((l, i) => {
      const info = store.progress[l.id];
      const hintsNote = info && info.hints && info.hints.length ? ' · ' + C.hintsSeen : '';
      return `<button class="level-card card" data-action="level" data-id="${l.id}">
        <span class="level-number">${String(i + 1).padStart(2, '0')}</span>
        <span class="grow">
          <h3>${U.escapeHTML(l.title)}</h3>
          <span class="sub">${l.sequential ? C.sequentialTag : C.combinationalTag} · ${l.tests.length} 组验证${hintsNote}</span>
        </span>
        <span class="stars">${U.starsHTML(info?.stars || 0)}</span>
      </button>`;
    }).join('');

    return `<div class="home">
      <header class="chapter-header row">
        ${U.iconButton('home', 'back', '返回工坊')}
        <div class="grow">
          <div class="eyebrow">${C.eyebrow(index)}</div>
          <h1>${U.escapeHTML(ch.title)}</h1>
        </div>
        <div class="chip-art brand-mark">${String(index + 1).padStart(2, '0')}</div>
      </header>
      <p class="chapter-description">${C.description(U.escapeHTML(ch.subtitle))}</p>
      <div class="chapter-list">${levelsHTML}</div>
      <button class="soft chapter-back" data-action="sandbox">${C.goSandbox} ${U.icon('arrow')}</button>
    </div>`;
  }

  root.LuojiUI.renderChapter = renderChapter;
})(window);
