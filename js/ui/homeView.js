(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const L = root.LogicLevels;

  function demoBoardSVG() {
    const C = root.LuojiUI.COPY.brand;
    return `<div class="demo-board pcb" aria-label="${C.demoLabel}">
      <svg viewBox="0 0 400 176" role="img" aria-label="${C.demoSvgLabel}">
        <defs>
          <linearGradient id="chip-grad" x2="0" y2="1">
            <stop stop-color="#363735"/>
            <stop offset="1" stop-color="#20211e"/>
          </linearGradient>
          <radialGradient id="lamp">
            <stop stop-color="#fff2cf"/>
            <stop offset=".55" stop-color="#ffc179"/>
            <stop offset="1" stop-color="#cf8e46"/>
          </radialGradient>
        </defs>
        <g fill="none" stroke-linecap="round" stroke-width="2.5">
          <path d="M96 59H142V68H176" stroke="#df9d51"/>
          <path d="M96 111H131V96H176" stroke="#a9b29e"/>
          <path d="M258 82H308" stroke="#e3a053"/>
        </g>
        <g fill="#fffdf7" stroke="#c9c9b8">
          <rect x="43" y="42" width="53" height="34" rx="7"/>
          <rect x="43" y="94" width="53" height="34" rx="7"/>
        </g>
        <rect x="53" y="53" width="27" height="12" rx="6" fill="#df9d51"/>
        <circle cx="73" cy="59" r="5" fill="#fffdf8"/>
        <rect x="53" y="105" width="27" height="12" rx="6" fill="#cccbbb"/>
        <circle cx="60" cy="111" r="5" fill="#fffdf8"/>
        <g fill="#b5a587">
          <rect x="169" y="64" width="8" height="7" rx="1"/>
          <rect x="169" y="92" width="8" height="7" rx="1"/>
          <rect x="255" y="79" width="8" height="7" rx="1"/>
        </g>
        <rect x="177" y="52" width="78" height="64" rx="5" fill="#6c745e" opacity=".18" transform="translate(0 4)"/>
        <rect x="177" y="50" width="78" height="64" rx="5" fill="url(#chip-grad)" stroke="#41433a"/>
        <circle cx="185" cy="58" r="2.5" fill="#151813"/>
        <text x="216" y="80" fill="#e5d9c4" font-size="13" text-anchor="middle" font-family="sans-serif">${C.demoChipTitle}</text>
        <text x="216" y="98" fill="#9b9887" font-size="8" text-anchor="middle" font-family="sans-serif">${C.demoChipSub}</text>
        <circle cx="325" cy="82" r="25" fill="#e8af5a" opacity=".12"/>
        <circle cx="325" cy="82" r="18" fill="url(#lamp)" stroke="#cf9f62"/>
        <text x="325" y="119" fill="#7f8b70" font-size="9" text-anchor="middle">${C.demoLedLabel}</text>
      </svg>
      <div class="board-caption">
        <span>${C.demoCaptionLeft}</span>
        <span><i class="live-dot"></i>${C.demoCaptionRight}</span>
      </div>
    </div>`;
  }

  function renderHome(store) {
    const U = root.LuojiUI.utils;
    const C = root.LuojiUI.COPY;
    const completed = L.levels.filter(store.isSolved).length;

    const chaptersHTML = L.chapters.map((ch, index) => {
      const ls = L.levels.filter(l => l.chapter === index);
      const unlocked = store.isChapterUnlocked(index);
      const total = ls.reduce((s, l) => s + (store.progress[l.id]?.stars || 0), 0);
      const cls = unlocked ? (total < 18 ? 'current' : '') : 'locked';
      const bars = ls.map(l => {
        const solved = store.isSolved(l);
        const opacity = solved ? 'opacity:' + (0.4 + store.progress[l.id].stars * 0.2) : '';
        return `<span class="${solved ? 'filled' : ''}" style="${opacity}"></span>`;
      }).join('');

      return `<button class="chapter card ${cls}" data-action="chapter" data-index="${index}" ${unlocked ? '' : 'aria-disabled="true"'}>
        <span class="chip-art"><i></i>${String(index + 1).padStart(2, '0')}</span>
        <span class="grow">
          <h3>${U.escapeHTML(ch.title)}</h3>
          <span class="sub">${U.escapeHTML(ch.description)}</span>
          <span class="progress-bars">${bars}</span>
        </span>
        <span class="score">${unlocked ? `<span class="star on">★</span> ${total}<span class="sub"> / 18</span>` : C.chapter.lockedScore}</span>
      </button>`;
    }).join('');

    return `<div class="home">
      <header class="home-head row">
        <div class="chip-art brand-mark" aria-hidden="true">${C.brand.mark}<i></i></div>
        <div class="grow">
          <div class="head-note">${C.brand.note}</div>
          <h1>${C.brand.title}</h1>
        </div>
        ${U.iconButton('settings', 'settings', '设置')}
      </header>
      <div class="home-grid">
        <section class="intro">
          <div class="hero-copy">
            <h2>${C.brand.heroHeading}</h2>
            <p>${C.brand.heroDesc}</p>
          </div>
          ${demoBoardSVG()}
          <div class="stats">
            <div class="stat card">
              <div class="sub">${C.stats.stars}</div>
              <div class="value">${store.totalStars()} <small>/ 72</small> <span class="star on">★</span></div>
            </div>
            <div class="stat card">
              <div class="sub">${C.stats.completed}</div>
              <div class="value">${completed} <small>/ 24</small></div>
            </div>
            <div class="stat card">
              <div class="sub">${C.stats.chips}</div>
              <div class="value">${store.chips.length} <small>${C.stats.unitChips}</small></div>
            </div>
          </div>
        </section>
        <section>
          <div class="home-section-title row spread">
            <span>${C.brand.sectionTitle}</span>
            <span class="sub">${C.brand.sectionSubtitle}</span>
          </div>
          <div class="chapters">${chaptersHTML}</div>
        </section>
      </div>
      <button class="sandbox-entry card" data-action="sandbox">
        <span class="sandbox-icon">⊞</span>
        <span class="grow">
          <b>${C.brand.sandboxTitle}</b>
          <span class="sub" style="display:block;margin-top:3px">${C.brand.sandboxSubtitle}</span>
        </span>
        ${U.icon('arrow')}
      </button>
      <footer class="home-foot">${C.brand.footer}</footer>
    </div>`;
  }

  root.LuojiUI.renderHome = renderHome;
})(window);
