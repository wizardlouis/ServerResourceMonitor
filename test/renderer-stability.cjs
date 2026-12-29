// Run via electron test/renderer-stability.cjs [packaged app.asar] [--soak].
// All data and IPC handlers are synthetic. Never load the production main process.
const {app,BrowserWindow,ipcMain}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const root=path.resolve(process.argv[2] || path.join(__dirname,'..'));
const soak=process.argv.includes('--soak');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'srm-stability-'));
app.setPath('userData',profile);
app.dock?.hide();
const fixture=require('./fixture.cjs');
const servers=Array.from({length:6},(_,i)=>({...structuredClone(fixture.servers[3]),alias:'demo-'+i}));
const aliases=servers.map(s=>s.alias);
const data={servers,config:{...fixture.config,servers:aliases,columns:aliases.map(id=>({id,name:id,members:[id]})),
  displayMotion:'animated',serverPanelTheme:'minimal',gpuDisplayStyle:'ring'}};
let reads=0;
ipcMain.handle('state',()=>{reads++;return data;});
ipcMain.handle('maintenance',()=>({update:{current:'test',status:''},usage:{totals:{}}}));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn) {
  for(let n=0;n<100;n++){if(await fn())return;await wait(100);}
  throw Error('Timed out: '+fn);
}
app.on('quit',()=>fs.rmSync(profile,{recursive:true,force:true}));
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,opacity:0,skipTaskbar:true,width:900,height:1100,
    webPreferences:{preload:path.join(root,'desktop/preload.cjs')}});
  win.setIgnoreMouseEvents(true);
  const wc=win.webContents, js=code=>wc.executeJavaScript(code);
  wc.on('render-process-gone',(_e,d)=>{console.error(d.reason);app.exit(1);});
  await win.loadFile(path.join(root,'desktop/index.html'));
  win.showInactive();
  await until(()=>js('!document.hidden && document.querySelectorAll(".server").length===6'));
  wc.debugger.attach();
  const call=cmd=>wc.debugger.sendCommand(cmd);
  async function measure(step) {
    await call('HeapProfiler.collectGarbage');
    const {nodes,jsEventListeners}=await call('Memory.getDOMCounters');
    const {embedderHeapUsedSize,usedSize}=await call('Runtime.getHeapUsage');
    const metrics=app.getAppMetrics().find(m=>m.pid===wc.getOSProcessId());
    const rss=metrics.memory.workingSetSize;
    const cpu=metrics.cpu.percentCPUUsage;
    console.log(JSON.stringify({at:new Date(),step,reads,nodes,jsEventListeners,embedderHeapUsedSize,usedSize,rss,cpu}));
    assert.ok(rss<1024*1024,'renderer working set exceeded 1 GiB');
    return nodes;
  }
  const update=()=>{
    for(const s of servers){
      s.updated+=5000;
      s.cpu_cores[1].percent=(s.cpu_cores[1].percent+1)%100;
      s.gpus[1].util=(s.gpus[1].util+1)%100;
      s.storage[2].used+=1024;
      wc.send('snapshot');
    }
  };
  const latest=()=>js('!document.hidden && state.servers[0].updated==='+servers[0].updated);
  const start=Date.now();
  for(let round=0;round<(soak?Infinity:3);round++){
    const selector=['[data-gpu-sector]','[data-storage-volume]','.recent-trend summary'][round%3];
    await js(`window.target=document.querySelector('${selector}');target.focus({preventScroll:true});window.lamp=document.querySelector('.core .lamp');true`);
    update();await until(latest);
    assert.ok(await js('target.isConnected && target===document.activeElement && lamp===document.querySelector(".core .lamp")'));
    if(soak) {
      // Exercise visible updates too, without bringing the diagnostic window to the front.
      for(let i=0;i<6;i++){await wait(5000);update();await until(latest);}
    }
    win.hide();await until(()=>js('document.hidden'));
    await wait(100);
    const initial=await measure('hidden-'+round),before=reads;
    const steps=soak?114:25;
    for(let i=0;i<steps;i++){update();await wait(soak?5000:20);}
    assert.equal(reads,before,'hidden renderer requested snapshots');
    assert.ok(await measure('end-'+round)<initial+500,'retained nodes');
    win.showInactive();await until(latest);
    assert.ok(await js('target===document.activeElement && lamp===document.querySelector(".core .lamp")'));
    await measure('restored-'+round);
    if(soak && Date.now()-start>=86400000 && round>=143)break;
  }
  console.log('STABILITY PASS',new Date().toISOString());
  app.quit();
}).catch(e=>{console.error(e);app.exit(1);});
