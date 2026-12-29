'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const test = require('node:test');
const {createUsage} = require('../desktop/usage.cjs');
function fakePower() { const p = new EventEmitter(); p.t = 0; p.monotonicNow = () => p.t; return p; }
test('counts background time, excludes suspend, and retains subsecond remainder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-test-')), p = fakePower();
  const u = createUsage({dir, version: '1.0.7-dev.1', powerMonitor: p}); u.start(); p.t += 1500; assert.equal(u.state().totals['1.0.7-dev.1'], 1); p.t += 600; assert.equal(u.state().totals['1.0.7-dev.1'], 2); p.emit('suspend'); p.t += 100000; p.emit('resume'); p.t += 1000; u.stop(); assert.equal(u.state().totals['1.0.7-dev.1'], 3); fs.rmSync(dir, {recursive: true, force: true});
});
test('usage survives restart and exposes no reset operation', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-test-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const powerMonitor = fakePower();
  for (const expected of [2, 4]) {
    const usage = createUsage({dir, version:'1.0.7-dev.4', powerMonitor});
    assert.equal(usage.reset, undefined);
    usage.start();
    powerMonitor.t += 2100;
    usage.stop();
    assert.equal(usage.state().totals['1.0.7-dev.4'], expected);
  }
});
test('migrates legacy totals across two version upgrades without CSV export', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usage-migration-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'usage.json'),JSON.stringify({totals:{'1.0.6':3}}));
  const powerMonitor=fakePower();
  const first=createUsage({dir,version:'1.0.7',powerMonitor});
  assert.equal(first.csv,undefined);
  first.start(); powerMonitor.t+=2100; first.stop();
  const second=createUsage({dir,version:'1.0.8',powerMonitor});
  assert.equal(second.csv,undefined);
  second.start(); powerMonitor.t+=3100; second.stop();
  assert.deepEqual(second.state().totals,{'1.0.6':3,'1.0.7':2,'1.0.8':3});
});
test('does not overwrite invalid usage JSON and reports a failure', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usage-invalid-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const filename=path.join(dir,'usage.json');
  const invalid='{not valid json';
  fs.writeFileSync(filename,invalid);
  const usage=createUsage({dir,version:'1.0.8',powerMonitor:fakePower()});
  usage.start(); usage.stop();
  assert.match(usage.state().message,/失败/);
  assert.equal(fs.readFileSync(filename,'utf8'),invalid);
});
test('retries a temporary history read and merges only the pending session delta', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usage-retry-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const filename=path.join(dir,'usage.json');
  fs.writeFileSync(filename,JSON.stringify({totals:{'old':7}}));
  const original=fs.readFileSync;
  let fail=true;
  fs.readFileSync=(...args)=>{ if (fail && args[0]===filename) { const error=Error('temporarily unavailable'); error.code='EACCES'; throw error; } return original(...args); };
  try {
    const p=fakePower();
    const usage=createUsage({dir,version:'new',powerMonitor:p});
    usage.start(); p.t+=2100; assert.equal(usage.state().message.includes('暂时'),true);
    fail=false; usage.stop();
    assert.deepEqual(JSON.parse(original(filename,'utf8')).totals,{old:7,new:2});
    assert.equal(usage.state().message,'');
  } finally { fs.readFileSync=original; }
});
test('does not overwrite a history file that becomes invalid before retry', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usage-corrupt-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const filename=path.join(dir,'usage.json');
  fs.writeFileSync(filename,JSON.stringify({totals:{old:7}}));
  const original=fs.readFileSync;
  let fail=true;
  fs.readFileSync=(...args)=>{ if (fail && args[0]===filename) { const error=Error('temporarily unavailable'); error.code='EACCES'; throw error; } return original(...args); };
  try {
    const p=fakePower(); const usage=createUsage({dir,version:'new',powerMonitor:p}); usage.start(); p.t+=1100;
    fail=false; fs.writeFileSync(filename,'{broken'); usage.stop();
    assert.equal(original(filename,'utf8'),'{broken');
    assert.match(usage.state().message,/损坏/);
  } finally { fs.readFileSync=original; }
});
