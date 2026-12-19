/* 兼容入口：关卡数据已迁至 js/core/levels.js（行为与导出不变）。
 * - Node require：直接转发 js/core/levels.js。
 * - 浏览器：index.html 先加载 js/core/sim.js 与 js/core/levels.js；旧页面只加载本文件时同步补载。
 * - 无 DOM 的脚本环境（测试 vm）：由加载方按 index.html 顺序先执行 js/core/levels.js。 */
(function (root) {
  'use strict';
  if (typeof module === 'object' && module.exports && typeof require === 'function') {
    module.exports = require('./core/levels.js');
    return;
  }
  if (root.LogicLevels) return;
  if (typeof document !== 'undefined' && document.write && document.readyState === 'loading') {
    if (!root.LogicSim) document.write('<script src="js/core/sim.js"><\/script>');
    document.write('<script src="js/core/levels.js"><\/script>');
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
