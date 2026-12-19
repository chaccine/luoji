const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const { existsSync, mkdirSync } = require('node:fs');
const P = require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const output = process.env.E2E_OUT || path.join(tmpdir(), 'luoji-puppeteer');
const url = process.env.BASE_URL || pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
const executablePath = process.env.CHROME_BIN || (process.env.PATH || '').split(path.delimiter)
  .map(dir => path.join(dir, 'google-chrome')).find(file => existsSync(file));
if (!executablePath) throw new Error('找不到 Chrome，请设置 CHROME_BIN');
mkdirSync(output, { recursive: true });
const log=[];const ok=(n,c)=>{log.push((c?'PASS ':'FAIL ')+n);};
(async()=>{const b=await P.launch({executablePath,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();await p.setViewport({width:390,height:844,deviceScaleFactor:2,hasTouch:true,isMobile:true});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
await p.goto(url);await p.evaluate(()=>localStorage.clear());await p.reload();await new Promise(r=>setTimeout(r,600));
await p.screenshot({path:path.join(output, '01-home.png')});
const G=(f,...a)=>p.evaluate(f,...a);const w=ms=>new Promise(r=>setTimeout(r,ms));
await G(()=>__game.loadLevel(__game.levels[0].id));await w(500);await p.screenshot({path:path.join(output, '02-principle.png')});
ok('principle shown',await G(()=>!!document.querySelector('dialog[open],.modal.open,.modal:not([hidden])')));
await G(()=>{const d=document.querySelector('[data-action="close"]');d&&d.click();});await w(300);
// place NAND and wire with real pointer drags
await G(()=>__game.addPart('NAND',200,60));await G(()=>__game.fit&&0);
const pinScreen=async(part,kind,pin)=>G(([part,kind,pin])=>{const s=__game.getState();const c=document.getElementById('board').getBoundingClientRect();const pp=s.circuit.parts.find(x=>x.id===part);
 const ins={NAND:2,led:1,switch:0}[pp.type]??2,outs=pp.type==='led'?0:1;const W=pp.type==='led'?52:pp.type==='switch'?78:88,H=pp.type==='led'?52:pp.type==='switch'?48:Math.max(66,Math.max(ins,outs)*24+18);
 const n=kind==='in'?ins:outs;const x=pp.x+(kind==='in'?-8:W+8),y=pp.y+H*(pin+1)/(n+1);return {x:c.left+s.view.x+x*s.view.scale,y:c.top+s.view.y+y*s.view.scale};},[part,kind,pin]);
const nand=await G(()=>__game.getState().circuit.parts.find(x=>x.type==='NAND').id);
const drag=async(a,bb)=>{await p.mouse.move(a.x,a.y);await p.mouse.down();for(let i=1;i<=8;i++)await p.mouse.move(a.x+(bb.x-a.x)*i/8,a.y+(bb.y-a.y)*i/8);await p.mouse.up();await w(100);};
await drag(await pinScreen('甲','out',0),await pinScreen(nand,'in',0));
await drag(await pinScreen('甲','out',0),await pinScreen(nand,'in',1));
await drag(await pinScreen(nand,'out',0),await pinScreen('结果','in',0));
let nw=await G(()=>__game.getState().circuit.wires.length);ok('pointer wiring 3 wires (got '+nw+')',nw===3);
if(nw<3){await G((id)=>{const c=__game.getCircuit();c.wires=[];__game.setCircuit(c);__game.addWire('甲',0,id,0);__game.addWire('甲',0,id,1);__game.addWire(id,0,'结果',0);},nand);}
await G(()=>__game.undo());ok('undo',await G(()=>__game.getState().circuit.wires.length)===2);await G(()=>__game.redo());ok('redo',await G(()=>__game.getState().circuit.wires.length)===3);
const v0=await G(()=>__game.getState().view.scale);await G(()=>document.querySelector('[data-action="zoom-in"]')?.click());await w(200);ok('zoom',await G(()=>__game.getState().view.scale)!==v0);
await G(()=>document.querySelector('[data-action="fit"]')?.click());await w(300);await p.screenshot({path:path.join(output, '03-editor-circuit.png')});
await G(()=>document.querySelector('[data-action="help"]').click());await w(400);await p.screenshot({path:path.join(output, '04-help.png')});
ok('help has hints',await G(()=>/思路/.test(document.body.innerText)&&/建议先自己试试/.test(document.body.innerText)));
await G(()=>document.querySelector('[data-action="close"]')?.click());await w(200);
await G(()=>document.querySelector('[data-action="test"]').click());await w(3500);await p.screenshot({path:path.join(output, '05-pass.png')});
const pr=await G(()=>__game.getProgress());ok('level pass recorded '+JSON.stringify(pr).slice(0,120),JSON.stringify(pr).includes('star'));
// all levels references pass in browser
const allRes=await G(()=>{const out=[];for(const l of __game.levels){__game.loadReference(l.id);const r=__game.runTest({show:false});out.push(l.id+':'+(r&&r.pass)+':'+(r&&r.stars));}return out;});
ok('all refs pass in browser '+allRes.filter(x=>!x.includes(':true:')).join(','),allRes.every(x=>x.includes(':true:')));
const c4=await G(()=>__game.levels.filter(l=>l.chapter===3||/锁存|触发/.test(l.title))[1].id);
await G((id)=>__game.loadReference(id),c4);await w(300);await G(()=>document.querySelector('[data-action="close"]')?.click());await w(300);await p.screenshot({path:path.join(output, '07-chapter4.png')});
// sandbox
await G(()=>__game.openSandbox());await w(400);
await G(()=>{const c=__game.levels.find(l=>/计数/.test(l.title));__game.setCircuit(c.reference);});await w(200);
for(let i=0;i<8;i++){await G(()=>__game.tick());await w(60);}
await G(()=>document.querySelector('[data-action="analysis-wave"],[data-action="analysis"]')?.click());await w(500);await p.screenshot({path:path.join(output, '06-sandbox-waveform.png')});
ok('waveform data',await G(()=>__game.getWaveform().length)>0);
await G(()=>{__game.setCircuit(__game.levels.find(l=>/全加/.test(l.title)).reference);});await w(200);
await G(()=>document.querySelector('[data-action="analysis-truth"]')?.click());await w(400);await p.screenshot({path:path.join(output, '06b-sandbox-truthtable.png')});
const tt=await G(()=>{try{return JSON.stringify(__game.getTruthTable()).length}catch(e){return 'ERR '+e.message}});ok('truth table '+tt,typeof tt==='number'&&tt>20);
const sv=await G(()=>{try{__game.save('测试设计');return __game.listDesigns().length}catch(e){return 'ERR '+e.message}});ok('save design '+sv,sv>=1);
const ex=await G(()=>{try{const j=__game.exportJSON();return typeof j==='string'?j.length:JSON.stringify(j).length}catch(e){return 'ERR '+e.message}});ok('export '+ex,typeof ex==='number'&&ex>50);
const keys=await G(()=>Object.keys(localStorage));ok('ls prefix '+keys,keys.every(k=>k.startsWith('luoji-')));
await G(()=>__game.home());await w(400);await p.screenshot({path:path.join(output, '08-home-after.png')});
ok('no page errors '+errs.join('|'),errs.length===0);console.log(log.join('\n'));await b.close();})();
