'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const S = require('../js/sim.js');
const L = require('../js/levels.js');

test('四章各六关，每关都有原理、三级提示、可执行参考解', () => {
  assert.equal(L.levels.length, 24);
  for (let ch = 0; ch < 4; ch++) assert.equal(L.levels.filter(l => l.chapter === ch).length, 6);
  for (const l of L.levels) {
    assert.equal(l.hints.length, 3);
    assert.ok(l.principle.split('。').length >= 4, l.title);
    assert.ok(l.tests.length >= 2);
    assert.equal(S.validate(l.reference), true);
    assert.ok(l.reference.parts.filter(p => !S.SOURCE.has(p.type) && p.type !== 'led').every(p => l.allowed.includes(p.type)));
  }
});

for (const level of L.levels) {
  test(`第 ${level.number} 关「${level.title}」参考解逐行通过`, () => {
    const seen = [];
    const result = S.verify(level.reference, level, row => seen.push(row));
    assert.equal(result.pass, true, JSON.stringify(result.rows.filter(r => !r.pass)));
    assert.equal(result.stars, 3);
    assert.equal(seen.length, level.tests.length);
    assert.ok(result.rows.every(r => r.pass));
    assert.equal(S.verify(L.starter(level), level).pass, false, '未接线不能过关');
  });
}

function packaged(level, layers = 1) {
  let circuit = S.clone(level.reference);
  for (let i = 0; i < layers; i++) {
    const chip = S.packageCircuit(circuit, level.title + '第' + i + '层');
    const starter = L.starter(level);
    starter.parts.push({ id: '封装', type: 'custom', chip, x: 250, y: 100 });
    level.inputs.forEach((id, pin) => starter.wires.push({ from: { part: id, pin: 0 }, to: { part: '封装', pin } }));
    level.outputs.forEach((id, pin) => starter.wires.push({ from: { part: '封装', pin }, to: { part: id, pin: 0 } }));
    circuit = starter;
  }
  return circuit;
}

test('所有关卡的封装解保持功能、真实门数与传播延迟', () => {
  for (const l of L.levels) {
    const c = packaged(l, 2), result = S.verify(c, l);
    assert.equal(result.pass, true, l.title + ': ' + JSON.stringify(result.rows.filter(r => !r.pass)));
    assert.equal(result.gates, S.gateCount(l.reference));
    assert.equal(result.delay, S.verify(l.reference, l).delay, l.title + '：接口不应引入额外延迟');
  }
});

test('四位加法器穷举两个四位操作数与低位进位', () => {
  const l = L.getLevel(10);
  assert.equal(l.tests.length, 512);
  for (const row of l.tests) {
    const value = prefix => [0,1,2,3].reduce((n,i) => n + row.inputs[prefix+i] * 2 ** i, 0);
    const sum = [0,1,2,3].reduce((n,i) => n + row.expected['和'+i] * 2 ** i, 0) + row.expected['进位'] * 16;
    assert.equal(sum, value('甲') + value('乙') + row.inputs['低位进位']);
  }
});

test('置位复位锁存器在外部信号撤销后保持记忆', () => {
  const l = L.getLevel(19), sim = new S.Simulator(l.reference);
  sim.setInputs({置位:0,复位:1}); assert.equal(sim.settle().stable, true); assert.equal(sim.read('状态'), 0);
  sim.setInputs({置位:1,复位:0}); sim.settle(); assert.equal(sim.read('状态'), 1);
  sim.setInput('置位',0); sim.settle();
  for(let i=0;i<30;i++)sim.step();
  assert.equal(sim.read('状态'),1); assert.equal(sim.read('反相'),0);
  sim.setInput('复位',1);sim.settle();assert.equal(sim.read('状态'),0);
});

test('数据锁存器透明与关闭期间保持，重复任意数据序列', () => {
  const sim = new S.Simulator(L.getLevel(20).reference);
  sim.setInputs({数据:0,使能:1});sim.settle();let previous=0;
  for(let i=0;i<100;i++){
    const data=(i*7%11)&1,enable=(i%3)===0?1:0;
    sim.setInputs({数据:data,使能:enable});assert.equal(sim.settle().stable,true);
    if(enable)previous=data;assert.equal(sim.read('状态'),previous);
  }
});

test('门构建的触发器只在上升沿采样，下降沿和高电平保持', () => {
  const sim = new S.Simulator(L.getLevel(21).reference);
  sim.setInputs({数据:0,时钟:0,复位:1});sim.settle();sim.setInput('复位',0);sim.settle();
  for(const value of [1,0,0,1,1,0,1]){
    sim.setInput('时钟',0);sim.settle();const before=sim.read('状态');
    sim.setInput('数据',value);sim.settle();assert.equal(sim.read('状态'),before);
    sim.setInput('时钟',1);sim.settle();assert.equal(sim.read('状态'),value);
    sim.setInput('数据',1-value);sim.settle();assert.equal(sim.read('状态'),value);
  }
  sim.setInput('复位',1);sim.settle();assert.equal(sim.read('状态'),0);
});

test('计数器连续 100 个上升沿循环，复位后可重新计数', () => {
  const sim=new S.Simulator(L.getLevel(23).reference);
  sim.setInputs({时钟:0,复位:1});sim.settle();sim.setInput('复位',0);sim.settle();
  for(let i=1;i<=100;i++){
    sim.setInput('时钟',1);assert.equal(sim.settle().stable,true);
    assert.equal(sim.read('状态0')+2*sim.read('状态1'),i%4);
    sim.setInput('时钟',0);sim.settle();assert.equal(sim.read('状态0')+2*sim.read('状态1'),i%4);
  }
  sim.setInput('复位',1);sim.settle();assert.equal(sim.read('状态0')+2*sim.read('状态1'),0);
});

test('反相自反馈与奇数反相环被检测为振荡', () => {
  const c={parts:[{id:'非',type:'NOT'}],wires:[{from:{part:'非',pin:0},to:{part:'非',pin:0}}]};
  const sim=new S.Simulator(c);assert.equal(sim.settle().oscillating,true);assert.ok(sim.time<20);
  const b=new L.Builder([],['灯']);const a=b.gate('NOT'),d=b.not(a),e=b.not(d);b.wire(e,a);b.out('灯',e);
  assert.equal(new S.Simulator(b.finish()).settle().oscillating,true);
});

test('输入控制可以终止反馈振荡，验证器不把振荡误报为通过', () => {
  const b=new L.Builder(['使能'],['灯']);const a=b.gate('NAND','使能');b.wire(a,a,1);b.out('灯',a);
  const sim=new S.Simulator(b.finish());sim.setInput('使能',1);assert.equal(sim.settle().oscillating,true);
  sim.setInput('使能',0);assert.equal(sim.settle().stable,true);assert.equal(sim.read('灯'),1);
  const result=S.verify(b.finish(),{inputs:['使能'],outputs:['灯'],tests:[{inputs:{使能:1},expected:{灯:1}}],budget:{gates:1,delay:1}});
  assert.equal(result.pass,false);assert.match(result.error,/振荡/);
});

test('事件调度遵守门延迟并取消短脉冲，扇出不额外增加延迟', () => {
  const c={parts:[{id:'输入',type:'switch'},{id:'非',type:'NOT',delay:5},{id:'灯',type:'led'},{id:'灯2',type:'led'}],wires:[{from:{part:'输入',pin:0},to:{part:'非',pin:0}},{from:{part:'非',pin:0},to:{part:'灯',pin:0}},{from:{part:'非',pin:0},to:{part:'灯2',pin:0}}]};
  const sim=new S.Simulator(c);assert.equal(sim.read('灯'),0);sim.step();assert.equal(sim.time,5);sim.settle();assert.equal(sim.read('灯'),1);
  sim.setInput('输入',1);sim.setInput('输入',0);assert.equal(sim.settle().delay,0);assert.equal(sim.read('灯'),1);
  sim.setInput('输入',1);const result=sim.settle();assert.equal(result.delay,5);assert.equal(sim.read('灯'),0);assert.equal(sim.read('灯2'),0);
});

test('长门延迟不会被当成振荡，星级分别评估门数和延迟', () => {
  const level=L.getLevel(1),c=S.clone(level.reference);c.parts.find(p=>p.type==='NAND').delay=100;
  const result=S.verify(c,level);assert.equal(result.pass,true);assert.equal(result.delay,100);assert.equal(result.stars,2);
  const b=new L.Builder(['甲'],['结果']);const unused=b.gate('NAND','甲','甲');b.out('结果',b.gate('NAND','甲','甲'));
  assert.ok(unused);const gateResult=S.verify(b.finish(),level);assert.equal(gateResult.pass,true);assert.equal(gateResult.stars,2);
});

test('数码管七路独立输出与开关、按钮、时钟输入', () => {
  const parts=Array.from({length:7},(_,i)=>({id:'段'+i,type:['switch','button','clock'][i%3],value:i%2}));parts.push({id:'数码管',type:'sevenseg'});
  const c={parts,wires:Array.from({length:7},(_,i)=>({from:{part:'段'+i,pin:0},to:{part:'数码管',pin:i}}))};const sim=new S.Simulator(c);sim.settle();
  assert.deepEqual(sim.readInputs('数码管'),[0,1,0,1,0,1,0]);assert.deepEqual(sim.getState().values['数码管'],[0,1,0,1,0,1,0]);
});

test('校验拦截重复编号、重复驱动、无效引脚、未知类型与错误芯片接口', () => {
  const c=L.getLevel(1).reference;
  const duplicate=S.clone(c);duplicate.parts.push({...duplicate.parts[0]});assert.throws(()=>S.validate(duplicate),/重复/);
  const driven=S.clone(c);driven.wires.push(driven.wires[0]);assert.throws(()=>S.validate(driven),/一根导线/);
  const pin=S.clone(c);pin.wires[0].from.pin=99;assert.throws(()=>S.validate(pin),/引脚/);
  assert.throws(()=>S.validate({parts:[{id:'坏',type:'未知'}],wires:[]}),/未知/);
  const bad=packaged(L.getLevel(1));bad.parts.at(-1).chip.inputs=['不存在'];assert.throws(()=>S.validate(bad),/接口/);
  assert.throws(()=>S.packageCircuit(c,'残缺',['甲','结果']),/悬空/);
  assert.throws(()=>S.packageCircuit(c,'没有输出',['甲']),/接口|输入|输出/);
});

test('选区封装保持接口顺序，导出再导入不共享可变状态', () => {
  const l=L.getLevel(7), circuit=S.clone(l.reference);
  circuit.parts.push({id:'无关',type:'switch',x:0,y:0});
  const chip=S.packageCircuit(circuit,'半加',l.reference.parts.map(p=>p.id));
  assert.deepEqual(chip.inputs,['甲','乙']);assert.deepEqual(chip.outputs,['和','进位']);assert.ok(!chip.circuit.parts.some(p=>p.id==='无关'));
  const data=JSON.parse(JSON.stringify(chip));data.circuit.parts[0].value=1;assert.equal(chip.circuit.parts[0].value,undefined);
  assert.equal(S.verify(JSON.parse(JSON.stringify(packaged(l,3))),l).pass,true);
});

test('拒绝原型名称元件、重复芯片接口与被替换的关卡输出', () => {
  assert.throws(()=>S.validate({parts:[{id:'坏',type:'toString'}],wires:[]}),/未知/);
  const level=L.getLevel(7),c=packaged(level);c.parts.at(-1).chip.inputs=['甲','甲'];assert.throws(()=>S.validate(c),/接口不能重复/);
  const wrong=S.clone(L.getLevel(1).reference);wrong.parts.find(p=>p.id==='结果').type='NOT';assert.equal(S.verify(wrong,L.getLevel(1)).pass,false);
});
