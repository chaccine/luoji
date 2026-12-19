'use strict';
// 无浏览器的集成检查：模拟 DOM/Canvas 接口，执行原始应用脚本。
// 这不替代移动端布局、真实 PointerEvent 和渲染的浏览器验收。
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function boot(storage = new Map()) {
  const elements = new Map();
  class Element {
    constructor(id, tag = 'DIV') {
      this.id=id;this.tagName=tag;this.style={};this.dataset={};this.listeners=new Map();this.open=false;this.disabled=false;
      this.classList={add(){},remove(){},toggle(){}};
    }
    set innerHTML(html){
      this.html=html;
      for(const m of html.matchAll(/<([a-z][\w-]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi)){
        const child=new Element(m[2],m[1].toUpperCase());elements.set(m[2],child);
      }
    }
    get innerHTML(){return this.html||'';}
    addEventListener(type,fn,options={}){
      if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);
      if(options.signal)options.signal.addEventListener('abort',()=>this.listeners.get(type).delete(fn),{once:true});
    }
    emit(type,extra={}){const event={type,target:this,button:0,pointerId:1,clientX:0,clientY:0,preventDefault(){},...extra};for(const fn of this.listeners.get(type)||[])fn(event);}
    getBoundingClientRect(){return {left:0,top:0,width:800,height:500,right:800,bottom:500};}
    getContext(){return new Proxy({}, {get:(_,key)=>key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{},set:()=>true});}
    focus(){}setPointerCapture(){}append(){}remove(){}click(){}
    showModal(){this.open=true;}close(){this.open=false;}
    querySelectorAll(){return [];}
  }
  for(const id of ['app','modal','modal-content','toast','drag-ghost','import-file'])elements.set(id,new Element(id,id==='modal'?'DIALOG':'DIV'));
  const document=new Element('document');document.hidden=false;document.body=new Element('body');
  document.getElementById=id=>elements.get(id)||null;
  document.querySelector=selector=>selector==='dialog[open]'&&elements.get('modal').open?elements.get('modal'):null;
  document.createElement=tag=>new Element('',tag.toUpperCase());
  let timer=0;
  const window=new Element('window');Object.assign(window,{
    document,console,devicePixelRatio:1,AbortController,Set,Map,Date,Math,JSON,Number,String,Array,Object,Boolean,Error,
    navigator:{vibrate(){}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
    setTimeout:()=>++timer,clearTimeout(){},setInterval:()=>++timer,requestAnimationFrame:()=>++timer,cancelAnimationFrame(){},
    ResizeObserver:class{observe(){}disconnect(){}},matchMedia:()=>({matches:true}),Blob,URL
  });
  window.window=window;window.globalThis=window;
  const context=vm.createContext(window);
  // 严格按 index.html 中 <script src="js/..."> 的出现顺序加载，保证与浏览器一致。
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const scripts=[...html.matchAll(/<script\b[^>]*\bsrc="(js\/[^"]+)"/g)].map(m=>m[1]).filter(f=>fs.existsSync(path.join(__dirname,'..',f)));
  for(const file of scripts)vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context,{filename:file});
  return {game:window.__game,elements,storage,window};
}
const plain=value=>JSON.parse(JSON.stringify(value));

test('应用可启动，24 关通过测试钩子完成并保存 72 星与 24 颗芯片',()=>{
  const {game,storage}=boot();assert.equal(game.getState().screen,'home');
  for(let n=1;n<=24;n++){game.loadReference(n);const result=game.runTest();assert.equal(result.pass,true,'关卡'+n);assert.equal(result.stars,3);}
  const state=game.getState();assert.equal(state.chips.length,24);assert.equal(Object.values(state.progress).reduce((n,p)=>n+p.stars,0),72);
  assert.ok([...storage.keys()].every(k=>k.startsWith('luoji-')));
  const restored=boot(storage).game;assert.equal(restored.getChips().length,24);assert.equal(restored.getProgress()['关卡24'].stars,3);
});

test('沙盒添加、接线、切换、替换导线、撤销重做与删除',()=>{
  const {game}=boot();game.openSandbox({parts:[],wires:[]});
  const a=game.placePart('switch',20,40,{label:'输入'}),n=game.placePart('NOT',160,40),led=game.placePart('led',300,40);
  game.wire(a.id,n.id);game.wire(n.id,led.id);assert.equal(game.getState().simulation.values[led.id][0],1);
  game.toggle(a.id,1);assert.equal(game.getState().simulation.values[led.id][0],0);
  game.wire(a.id,led.id);assert.equal(game.getCircuit().wires.length,2);assert.equal(game.getState().simulation.values[led.id][0],1);
  game.undo();assert.equal(game.getState().simulation.values[led.id][0],0);
  game.redo();assert.equal(game.getState().simulation.values[led.id][0],1);
  game.select(n.id);game.deleteSelection();assert.equal(game.getCircuit().parts.length,2);assert.equal(game.getCircuit().wires.length,1);
  game.undo();assert.equal(game.getCircuit().parts.length,3);
  assert.equal(game.getTruthTable().rows.length,2);
});

test('多设计保存加载、文件往返与嵌套芯片封装',()=>{
  const {game,storage}=boot();game.loadReference(7);game.runTest();
  game.openSandbox(game.getCircuit());const design=game.save('半加器设计');
  const chip=game.packageChip('我的半加器');assert.deepEqual(plain(chip.inputs),['甲','乙']);
  const original=plain(game.getCircuit()),json=game.exportJSON();game.setCircuit({parts:[],wires:[]});game.save('空白设计');
  assert.equal(game.listDesigns().length,2);game.load(design.id);assert.deepEqual(plain(game.getCircuit()),original);
  game.importJSON(json);assert.deepEqual(plain(game.getCircuit()),original);
  game.openSandbox({parts:[],wires:[]});game.placeChip(chip.id,180,80);assert.equal(game.getCircuit().parts[0].type,'custom');
  game.home();const restored=boot(storage).game;restored.openSandbox();assert.equal(restored.getCircuit().parts[0].type,'custom');assert.equal(restored.listDesigns().length,2);
});

test('关卡草稿与沙盒草稿分开恢复，关卡端点不能删除',()=>{
  const {game}=boot();game.loadLevel(1,{principle:false});const gate=game.placePart('NAND',220,150);
  game.select(['甲','结果',gate.id]);game.deleteSelection();assert.equal(game.getCircuit().parts.length,2);
  game.undo();game.home();game.openSandbox({parts:[],wires:[]});game.placePart('clock',20,30);game.home();
  game.loadLevel(1,{principle:false});assert.ok(game.getCircuit().parts.some(p=>p.id===gate.id));
  game.home();game.openSandbox();assert.equal(game.getCircuit().parts[0].type,'clock');
});

test('导入校验在替换当前电路前拒绝坏文件',()=>{
  const {game}=boot();game.openSandbox();const before=plain(game.getCircuit());
  assert.throws(()=>game.importJSON('{坏文件'),/JSON|position|Expected/);
  assert.throws(()=>game.importJSON({format:'luoji-circuit',version:99,circuit:before}),/版本/);
  assert.throws(()=>game.importJSON({parts:[{id:'坏',type:'NOT',x:'零',y:0}],wires:[]}),/坐标/);
  assert.deepEqual(plain(game.getCircuit()),before);
});

test('真实编辑器指针逻辑可以切换开关、滑动接线、拖动与双指缩放',()=>{
  const {game,elements}=boot();game.openSandbox({parts:[],wires:[]});
  const input=game.placePart('switch',50,100),led=game.placePart('led',300,100);
  const canvas=elements.get('board'),view=game.getState().view;
  const screen=(x,y)=>({clientX:x*view.scale+view.x,clientY:y*view.scale+view.y});
  canvas.emit('pointerdown',screen(89,124));canvas.emit('pointerup',screen(89,124));assert.equal(game.getState().simulation.values[input.id][0],1);
  canvas.emit('pointerdown',screen(136,124));canvas.emit('pointermove',screen(292,126));canvas.emit('pointerup',screen(292,126));
  assert.equal(game.getCircuit().wires.length,1);assert.equal(game.getState().simulation.values[led.id][0],1);
  canvas.emit('pointerdown',screen(89,124));canvas.emit('pointermove',screen(129,164));canvas.emit('pointerup',screen(129,164));
  assert.equal(Math.round(game.getCircuit().parts[0].x),90);game.undo();assert.equal(game.getCircuit().parts[0].x,50);
  canvas.emit('pointerdown',{pointerId:1,clientX:300,clientY:300});canvas.emit('pointerdown',{pointerId:2,clientX:400,clientY:300});
  canvas.emit('pointermove',{pointerId:2,clientX:500,clientY:300});canvas.emit('pointerup',{pointerId:2,clientX:500,clientY:300});canvas.emit('pointerup',{pointerId:1,clientX:300,clientY:300});
  assert.ok(game.getState().view.scale>view.scale);
});

test('时钟步进记录波形，反馈电路使用时序分析',()=>{
  const {game}=boot();game.loadReference(23);game.openSandbox(game.getCircuit());game.setInput('复位',1);game.setInput('时钟',0);game.setInput('复位',0);
  game.tick();assert.equal(game.getState().simulation.values['状态0'][0],1);assert.ok(game.getWaveform().length>1);assert.equal(game.getTruthTable().sequential,true);
});

test('约定的浏览器驱动 API 支持对象与位置参数，并能打开三级提示',()=>{
  const {game,elements}=boot();
  for(const name of ['loadLevel','getLevels','addPart','addWire','runTest','getState','openHelp','saveSandbox','exportSandbox'])assert.equal(typeof game[name],'function',name);
  const levels=game.getLevels();assert.equal(levels.length,24);levels[0].title='修改副本';assert.equal(game.getLevels()[0].title,'非门');
  game.loadLevel('关卡1',{principle:false});game.openHelp();assert.equal(elements.get('modal').open,true);
  assert.match(elements.get('modal-content').innerHTML,/思路/);assert.match(elements.get('modal-content').innerHTML,/详细原理/);assert.match(elements.get('modal-content').innerHTML,/建议先自己试试/);
  game.openSandbox({parts:[],wires:[]});
  const a=game.addPart({type:'switch',id:'输入',x:20,y:30}),n=game.addPart('NOT',{x:160,y:30}),led=game.addPart('led',300,30);
  game.addWire({from:{part:a.id,pin:0},to:{part:n.id,pin:0}});game.addWire(n.id,0,led.id,0);
  assert.equal(game.getState().simulation.values[led.id][0],1);
  const design=game.sandbox.save('接口测试');assert.equal(design.name,'接口测试');
  assert.equal(JSON.parse(game.exportSandbox()).format,'luoji-circuit');
  game.sandbox.importJSON(game.sandbox.exportJSON());assert.equal(game.getCircuit().parts.length,3);
});

test('错误元件添加不会损坏当前电路或污染撤销栈',()=>{
  const {game}=boot();game.openSandbox({parts:[],wires:[]});game.addPart({id:'固定编号',type:'switch',x:10,y:20});
  const before=plain(game.getState());
  assert.throws(()=>game.addPart({id:'固定编号',type:'switch',x:30,y:40}),/重复/);
  assert.throws(()=>game.addPart('NOT',10,20,{delay:-1}),/延迟/);
  assert.deepEqual(plain(game.getCircuit()),before.circuit);assert.equal(game.getState().undo,before.undo);
});
