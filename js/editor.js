(function (root) {
  'use strict';
  // 薄壳入口：实际编辑器画布实现位于 js/ui/editorCanvas.js。
  if (root.LuojiUI && root.LuojiUI.CircuitEditor) {
    root.CircuitEditor = root.LuojiUI.CircuitEditor;
  }
})(window);
