'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { mkdirSync } = require('node:fs');
const { ensureServer } = require('./server.js');

const base = process.env.BASE_URL || 'http://127.0.0.1:18813';
const output = process.env.E2E_OUT || path.join(tmpdir(), 'luoji-e2e');
const results = [];

function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) {
    try { return require(process.env.PLAYWRIGHT_MODULE); }
    catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  // 依次尝试常见的本地安装位置（可用环境变量 PLAYWRIGHT_MODULE 指定）。
  const candidates = ['playwright', 'playwright-core'];
  const fs = require('node:fs');
  const venvRoot = path.resolve(__dirname, '../../../pwenv/lib');
  if (fs.existsSync(venvRoot)) {
    for (const dir of fs.readdirSync(venvRoot)) {
      candidates.push(path.join(venvRoot, dir, 'site-packages/playwright/driver/package'));
    }
  }
  for (const candidate of candidates) {
    try { return require(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('未找到 Playwright，请通过环境变量 PLAYWRIGHT_MODULE 指定模块路径');
}

function report(name, error, info) {
  const status = error ? 'FAIL' : 'PASS';
  results.push(status);
  console.log(status, name, error?.message || info || '');
}

// 只计算本用例使用的开关、NAND 和指示灯引脚，坐标以画布 CSS 像素为准。
async function dragWire(page, touch, from, to, pin = 0, offset = 0) {
  const [a, b] = await page.evaluate(({ from, to, pin }) => {
    const { circuit, view } = __game.getState();
    const rect = document.querySelector('#board').getBoundingClientRect();
    function point(id, input, index) {
      const part = circuit.parts.find(p => p.id === id);
      const [width, height] = { switch: [78, 48], led: [52, 52], NAND: [88, 66] }[part.type];
      const count = input && part.type === 'NAND' ? 2 : 1;
      return {
        x: rect.left + view.x + (part.x + (input ? -8 : width + 8)) * view.scale,
        y: rect.top + view.y + (part.y + height * (index + 1) / (count + 1)) * view.scale
      };
    }
    return [point(from, false, 0), point(to, true, pin)];
  }, { from, to, pin });
  a.y += offset;
  b.y += offset;
  if (touch) {
    const dispatch = (type, point) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
    await dispatch('touchStart', a);
    for (let i = 1; i <= 10; i++) {
      await dispatch('touchMove', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 });
    }
    await dispatch('touchEnd');
  } else {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
  }
  const wires = await page.evaluate(() => __game.getCircuit().wires);
  assert.ok(wires.some(w => w.from.part === from && w.from.pin === 0 && w.to.part === to && w.to.pin === pin),
    `拖线失败 ${from} → ${to}[${pin}]，实际接线 ${JSON.stringify(wires)}`);
}

async function runViewport(browser, name, viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const touch = mobile ? await context.newCDPSession(page) : null;
  const errors = [], overflow = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text() + ' ' + message.location().url);
  });
  page.setDefaultTimeout(3000);
  const click = locator => mobile ? locator.tap() : locator.click();
  const action = id => click(page.locator(`[data-action="${id}"]:visible`).first());
  const circuit = () => page.evaluate(() => __game.getCircuit());
  const scale = () => page.evaluate(() => __game.getState().view.scale);
  const shot = async key => {
    const [width, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    if (width > inner) overflow.push(`${key} ${width} > ${inner}`);
    await page.screenshot({ path: path.join(output, name + '-' + key + '.png') });
  };
  async function check(id, title, fn) {
    const label = name + ' ' + id + ' ' + title;
    try {
      const info = await fn();
      await shot(id);
      report(label, null, info);
    } catch (error) {
      report(label, error);
      await shot(id + '-fail').catch(() => {});
    }
  }
  async function analysis(tab) {
    await action('analysis');
    const control = page.locator(`[data-action="analysis-${tab}"]:visible`).first();
    if (await control.isVisible()) await click(control);
    else {
      const target = page.getByRole('tab', { name: tab === 'wave' ? /波形/ : /真值表/ }).first();
      const content = page.locator(tab === 'wave' ? '#waveform:visible, #waveform-timeline:visible' : '[data-truth-row]:visible');
      if (!await content.count() && await target.isVisible()) await click(target);
    }
    const state = await page.evaluate(() => __game.getAnalysisState?.());
    if (state) {
      assert.equal(state.open, true);
      assert.equal(state.tab, tab);
    }
  }
  try {
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__game);
    await check('a', '首页 → 章节 → 第 1 关，NAND 拖线过关', async () => {
      assert.equal(await page.evaluate(() => __game.getState().screen), 'home');
      await shot('home');
      await action('chapter');
      await shot('chapter');
      await action('level');
      await page.locator('#modal[open]').waitFor();
      assert.match(await page.locator('#modal-content').innerText(), /原理/);
      assert.equal(await page.evaluate(() => __game.getState().level), '关卡1');
      await shot('principle');
      await click(page.locator('#modal [data-action="close"]:visible').first());
      await page.locator('#modal').waitFor({ state: 'hidden' });
      await click(page.getByRole('button', { name: /与非门|NAND/ }).first());
      const gate = (await circuit()).parts.find(p => p.type === 'NAND');
      assert.ok(gate, '未放置 NAND');
      await dragWire(page, touch, '甲', gate.id, 0);
      await dragWire(page, touch, '甲', gate.id, 1);
      await dragWire(page, touch, gate.id, '结果');
      assert.equal((await circuit()).wires.length, 3);
      await shot('wires');
      await action('test');
      await page.waitForFunction(() => __game.getProgress()['关卡1']?.stars > 0, null, { timeout: 6000 });
      const stars = await page.evaluate(() => __game.getProgress()['关卡1'].stars);
      assert.equal(stars, 3);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('luoji-progress'))['关卡1'].stars), stars);
      return stars + ' 星';
    });

    await check('b', '撤销 / 重做', async () => {
      await page.evaluate(() => __game.openSandbox({ parts: [], wires: [] }));
      const before = await circuit();
      await page.evaluate(() => __game.addPart('NOT', 200, 80));
      const after = await circuit();
      assert.equal(after.parts.length, 1);
      await action('undo');
      assert.deepEqual(await circuit(), before);
      await action('redo');
      assert.deepEqual(await circuit(), after);
    });

    await check('c', '放大与适应画布', async () => {
      await page.evaluate(() => __game.loadReference(1));
      await action('fit');
      const fitted = await scale();
      await action('zoom-in');
      assert.ok(await scale() > fitted, '放大后比例未增加');
      await action('fit');
      assert.ok(Math.abs(await scale() - fitted) < 0.001, '适应画布未还原比例');
    });

    await check('d', '三级提示', async () => {
      await page.evaluate(() => __game.loadLevel(1, { principle: false }));
      await action('help');
      const help = page.locator('#modal[open] #modal-content');
      await help.waitFor();
      const text = await help.innerText();
      for (const phrase of ['思路', '详细原理', '建议先自己试试']) assert.ok(text.includes(phrase), '缺少' + phrase);
    });

    await check('e', '计数器逻辑时间轴', async () => {
      const states = await page.evaluate(() => {
        __game.loadReference(23);
        __game.openSandbox(__game.getCircuit());
        __game.setInput('复位', 1);
        __game.setInput('时钟', 0);
        __game.setInput('复位', 0);
        return Array.from({ length: 8 }, () => __game.tick().values);
      });
      assert.deepEqual(states.map(s => s.时钟[0]), [1,0,1,0,1,0,1,0]);
      assert.deepEqual(states.map(s => s.状态0[0] + 2 * s.状态1[0]), [1,1,2,2,3,3,0,0]);
      await analysis('wave');
      await page.locator('#waveform:visible, #waveform-timeline:visible').first().waitFor();
      const trace = await page.evaluate(() => __game.getWaveformV2());
      assert.ok(trace.frames.length > 1, '波形不足两帧');
      assert.ok(trace.frames.every(({ t }, i, frames) => Number.isFinite(t) && (!i || t > frames[i - 1].t)), '逻辑时间未严格递增');
      const clock = trace.signals.findIndex(s => s.kind === 'clock');
      assert.ok(clock >= 0 && new Set(trace.frames.map(f => f.values[clock])).size === 2, '波形缺少时钟翻转');
      assert.equal(trace.frames.at(-1).t, await page.evaluate(() => __game.getState().simulation.time));
      return trace.frames.length + ' 帧';
    });

    await check('f', '半加器实时高亮与点击换行', async () => {
      await page.evaluate(() => {
        __game.loadReference(7);
        __game.openSandbox(__game.getCircuit());
      });
      await analysis('truth');
      async function active(index) {
        const selector = `[data-truth-row="${index}"].is-active:visible`;
        await page.locator(selector).first().waitFor();
        assert.equal(await page.locator('[data-truth-row].is-active:visible').count(), 1);
        const { table, values } = await page.evaluate(() => ({
          table: __game.getTruthTableV2(), values: __game.getState().simulation.values
        }));
        assert.equal(table.activeRow, index);
        assert.deepEqual([values.甲[0], values.乙[0]], [index >> 1, index & 1]);
      }
      await active(0);
      await page.evaluate(() => __game.toggle('甲'));
      await active(2);
      await shot('toggle');
      await click(page.locator('[data-truth-row="1"]:visible').first());
      await active(1);
    });

    await check('g', '缩小画布后' + (mobile ? '触摸' : '鼠标') + '拖线并打开分析', async () => {
      await page.evaluate(() => __game.openSandbox({ parts: [
        { id: '输入', type: 'switch', x: 60, y: 165 },
        { id: '灯', type: 'led', x: 510, y: 165 }
      ], wires: [] }));
      const before = await scale();
      await action('zoom-out');
      assert.ok(await scale() < before, '未缩小画布');
      // 移动端从离引脚中心 20 CSS 像素处触摸，验证缩小后仍有足够的命中半径。
      await dragWire(page, touch, '输入', '灯', 0, mobile ? 20 : 0);
      await shot('zoom-wire');
      await action('analysis');
      await page.locator('#modal[open] [data-truth-row]:visible, [data-action="analysis-truth"]:visible, #waveform:visible, #waveform-timeline:visible').first().waitFor();
      const state = await page.evaluate(() => __game.getAnalysisState?.());
      if (state) assert.equal(state.open, true);
    });

    await check('h1', 'JSON 导出、清空和导入还原', async () => {
      await page.evaluate(() => {
        __game.loadReference(7);
        __game.openSandbox(__game.getCircuit());
      });
      const original = await circuit();
      const json = await page.evaluate(() => __game.exportJSON());
      assert.equal(JSON.parse(json).format, 'luoji-circuit');
      assert.equal(JSON.parse(json).version, 1);
      await page.evaluate(() => __game.setCircuit({ parts: [], wires: [] }));
      assert.deepEqual(await circuit(), { parts: [], wires: [] });
      await page.evaluate(data => __game.importJSON(data), json);
      assert.deepEqual(await circuit(), original);
    });

    await check('h2', '刷新后读取旧进度与芯片', async () => {
      const legacy = await page.evaluate(() => {
        __game.home();
        const circuit = __game.getLevels()[6].reference;
        const progress = { 关卡7: { stars: 2, hints: [0, 1], gates: 3, delay: 1 } };
        const chips = [{ id: '旧芯片', name: '旧半加器', inputs: ['甲', '乙'], outputs: ['和', '进位'], circuit }];
        localStorage.setItem('luoji-progress', JSON.stringify(progress));
        localStorage.setItem('luoji-chips', JSON.stringify(chips));
        localStorage.setItem('luoji-settings', JSON.stringify({ muted: true, vibrate: false }));
        localStorage.setItem('luoji-designs', JSON.stringify([{ id: '旧设计', name: '半加器', circuit }]));
        return { progress, chips };
      });
      await page.reload();
      await page.waitForFunction(() => !!window.__game);
      assert.deepEqual(await page.evaluate(() => __game.getProgress()), legacy.progress);
      assert.deepEqual(await page.evaluate(() => __game.getChips()), legacy.chips);
      assert.equal(await page.evaluate(() => __game.listDesigns()[0].id), '旧设计');
    });
    const issues = [...errors, ...overflow];
    report(name + ' i 页面错误、控制台错误、横向溢出', issues.length ? new Error(issues.join(' | ')) : null,
      '均为 0');
  } finally {
    await context.close();
  }
}

async function main() {
  mkdirSync(output, { recursive: true });
  const { chromium } = loadPlaywright();
  const server = await ensureServer(base);
  let browser;
  try {
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    for (const [name, viewport, mobile] of [
      ['desktop', { width: 1280, height: 800 }, false],
      ['mobile', { width: 390, height: 844 }, true]
    ]) {
      try { await runViewport(browser, name, viewport, mobile); }
      catch (error) { report(name + ' 页面初始化', error); }
    }
  } finally {
    server?.close();
    await browser?.close();
  }
}

main().catch(error => report('启动 E2E', error)).finally(() => {
  const failed = results.filter(status => status === 'FAIL').length;
  console.log(`汇总  PASS ${results.length - failed}  FAIL ${failed}  截图 ${output}`);
  if (failed) process.exitCode = 1;
});
