(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};
  const S = root.LogicSim;
  const L = root.LogicLevels;

  // 本地存档键严格保持 luoji-* 约定不变。
  function createStore(onWarn) {
    let storageWarning = false;

    function read(key, fallback) {
      try {
        const value = root.localStorage.getItem('luoji-' + key);
        return value ? JSON.parse(value) : fallback;
      } catch (_) {
        return fallback;
      }
    }

    function write(key, value) {
      try {
        root.localStorage.setItem('luoji-' + key, JSON.stringify(value));
        return true;
      } catch (_) {
        if (!storageWarning && onWarn) {
          storageWarning = true;
          onWarn(root.LuojiUI.COPY.dialogs.storageWarning);
        }
        return false;
      }
    }

    let progress = read('progress', {});
    let chips = read('chips', []);
    let designs = read('designs', []);
    let settings = read('settings', { muted: false, vibrate: true });

    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) progress = {};
    if (!Array.isArray(chips)) chips = [];
    if (!Array.isArray(designs)) designs = [];
    if (!settings || typeof settings !== 'object') settings = { muted: false, vibrate: true };

    // 过滤损坏的自制芯片，避免启动失败。
    chips = chips.filter(chip => {
      try {
        S.validate({ parts: [{ id: '芯片', type: 'custom', chip }], wires: [] });
        return true;
      } catch (_) {
        return false;
      }
    });

    function validateImportCircuit(circuit) {
      S.validate(circuit);
      function visit(c) {
        for (const p of c.parts) {
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 100000 || Math.abs(p.y) > 100000) {
            throw new Error('元件坐标无效');
          }
          if (p.label !== undefined && typeof p.label !== 'string') {
            throw new Error('元件名称无效');
          }
          if (p.type === 'custom') {
            visit(p.chip.circuit);
          }
        }
      }
      visit(circuit);
      return true;
    }

    function safeCircuit(value, fallback) {
      try {
        validateImportCircuit(value);
        return S.clone(value);
      } catch (_) {
        return S.clone(fallback);
      }
    }

    function sandboxStarter() {
      return {
        parts: [
          { id: '开关甲', type: 'switch', label: '甲', x: 40, y: 105 },
          { id: '开关乙', type: 'switch', label: '乙', x: 40, y: 235 },
          { id: '指示灯', type: 'led', label: '结果', x: 580, y: 170 }
        ],
        wires: []
      };
    }

    function draftKey(level) {
      return level ? 'draft-' + level.id : 'sandbox-draft';
    }

    function loadDraft(level, fallback) {
      return safeCircuit(read(draftKey(level), null), fallback);
    }

    function saveDraft(level, circuit) {
      if (circuit) write(draftKey(level), circuit);
    }

    function isSolved(level) {
      return Boolean(progress[level.id] && Number(progress[level.id].stars) > 0);
    }

    function isChapterUnlocked(ch) {
      return ch === 0 || L.levels.filter(l => l.chapter === ch - 1).every(isSolved);
    }

    function totalStars() {
      return L.levels.reduce((n, l) => n + (Number(progress[l.id]?.stars) || 0), 0);
    }

    function recordPass(level, result, circuit) {
      const prev = progress[level.id] || { hints: [] };
      progress[level.id] = {
        ...prev,
        stars: Math.max(prev.stars || 0, result.stars),
        gates: result.gates,
        delay: result.delay,
        completedAt: new Date().toISOString()
      };
      write('progress', progress);

      const chip = {
        ...S.packageCircuit(circuit, level.title),
        level: level.id,
        id: '奖励-' + level.id
      };
      const idx = chips.findIndex(c => c.id === chip.id);
      if (idx >= 0) chips[idx] = chip;
      else chips.push(chip);
      write('chips', chips);
    }

    function recordHint(levelId, hintIndex) {
      const prev = progress[levelId] || { stars: 0, hints: [] };
      prev.hints = [...new Set([...(prev.hints || []), Number(hintIndex)])];
      progress[levelId] = prev;
      write('progress', progress);
    }

    function saveDesign(circuit, name = '未命名电路', id) {
      const design = {
        id: id || '设计-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        name: String(name).slice(0, 40) || '未命名电路',
        updatedAt: new Date().toISOString(),
        circuit: S.clone(circuit)
      };
      const index = designs.findIndex(d => d.id === design.id);
      if (index >= 0) designs[index] = design;
      else designs.push(design);
      write('designs', designs);
      return S.clone(design);
    }

    function removeDesign(id) {
      designs = designs.filter(d => d.id !== id);
      write('designs', designs);
    }

    function addChip(circuit, name, selected) {
      const chip = {
        ...S.packageCircuit(circuit, name, selected),
        id: '自制-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
      };
      chips.push(chip);
      write('chips', chips);
      return S.clone(chip);
    }

    function setMuted(value) {
      settings.muted = !!value;
      write('settings', settings);
    }

    function toggleVibrate() {
      settings.vibrate = !settings.vibrate;
      write('settings', settings);
    }

    return {
      read,
      write,
      get progress() { return progress; },
      get chips() { return chips; },
      get designs() { return designs; },
      get settings() { return settings; },
      validateImportCircuit,
      safeCircuit,
      sandboxStarter,
      loadDraft,
      saveDraft,
      isSolved,
      isChapterUnlocked,
      totalStars,
      recordPass,
      recordHint,
      saveDesign,
      removeDesign,
      addChip,
      setMuted,
      toggleVibrate
    };
  }

  root.LuojiUI.createStore = createStore;
})(window);
