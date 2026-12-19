/* 兼容入口：仿真内核已迁至 js/core/sim.js（行为与导出不变）。
 * - Node require：直接转发 js/core/sim.js。
 * - 浏览器：index.html 先加载 js/core/sim.js；若旧页面只加载本文件，则同步补载内核。
 * - 无 DOM 的脚本环境（测试 vm）：由加载方按 index.html 顺序先执行 js/core/sim.js。 */
(function (root) {
  'use strict';
  if (typeof module === 'object' && module.exports && typeof require === 'function') {
    module.exports = require('./core/sim.js');
    return;
  }
  if (root.LogicSim) return;
  if (typeof document !== 'undefined' && document.write && document.readyState === 'loading') {
    document.write('<script src="js/core/sim.js"><\/script>');
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
