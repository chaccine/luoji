(function (root) {
  'use strict';
  root.LuojiUI = root.LuojiUI || {};

  // 轻触音效与振动反馈，无 AudioContext 时静默降级。
  function createAudio(store) {
    let audioContext = null;

    function feedback(success = false) {
      const settings = store.settings;
      if (settings.vibrate && root.navigator && typeof root.navigator.vibrate === 'function') {
        root.navigator.vibrate(success ? [20, 40, 35] : 8);
      }
      if (settings.muted) return;
      try {
        const Audio = root.AudioContext || root.webkitAudioContext;
        if (!Audio) return;
        if (!audioContext) audioContext = new Audio();
        if (audioContext.state === 'suspended' && typeof audioContext.resume === 'function') {
          audioContext.resume().catch(() => {});
        }
        const notes = success ? [523.25, 659.25, 783.99] : [420];
        notes.forEach((frequency, i) => {
          const osc = audioContext.createOscillator();
          const gain = audioContext.createGain();
          const start = audioContext.currentTime + i * 0.09;
          osc.type = 'sine';
          osc.frequency.value = frequency;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.035, start + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
          osc.connect(gain);
          gain.connect(audioContext.destination);
          osc.start(start);
          osc.stop(start + 0.14);
        });
      } catch (_) {
        // 声音不可用时仍可正常搭建。
      }
    }

    return { feedback };
  }

  root.LuojiUI.createAudio = createAudio;
})(window);
