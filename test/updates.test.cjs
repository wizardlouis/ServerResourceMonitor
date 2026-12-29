const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {offerFor,createUpdates,download}=require('../desktop/updates.cjs');
const formats=['mac-arm64.zip','mac-x64.zip','win-x64.exe','linux-amd64.deb','linux-x86_64.AppImage'];
const bytes=Buffer.from('demo');
const digest='sha256:'+createHash('sha256').update(bytes).digest('hex');
const release={tag_name:'v1.0.10',body:'new',assets:formats.map(format=>({name:'ServerResourceMonitor-1.0.10-'+format,size:4,digest}))};
function temporary(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-updates-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
test('select official packages and order only intervening stable releases',()=>{
  for(const [i,args] of [['darwin','arm64'],['darwin','x64'],['win32','x64'],['linux','x64',''],['linux','x64','image']].entries()) {
    const offer=offerFor('1.0.7',release,[{tag_name:'v1.0.8'},{tag_name:'v1.0.6'},{tag_name:'v1.0.9',prerelease:true}],...args);
    assert.deepEqual(offer.notes.map(n=>n.version),['1.0.10','1.0.8']);
    assert.ok(offer.asset.url.endsWith(formats[i]));
  }
  assert.equal(offerFor('1.0.10',release,[]),null);
  assert.equal(offerFor('1.0.11-dev.1',release,[]),null);
  assert.ok(offerFor('1.0.10-dev.1',release,[]));
  assert.equal(offerFor('1.0.6',release,[],'linux','arm64').asset,null);
  assert.equal(offerFor('1.0.6',{...release,assets:[]},[]).asset,null);
  assert.throws(()=>offerFor('1.0.6',{...release,draft:true},[]));
});
test('corrupt, oversized or incomplete assets never reach the installer',async t=>{
  const dir=temporary(t),asset=offerFor('1.0.7',release,[],'darwin','arm64').asset;
  for(const body of ['bad!','small','x']) {
    await assert.rejects(download(asset,dir,async()=>new Response(body),()=>{}));
    assert.deepEqual(fs.readdirSync(dir),[]);
  }
  const file=await download(asset,dir,async()=>new Response(bytes),()=>{});
  assert.deepEqual(fs.readFileSync(file),bytes);
});
test('skip persists, manual check reopens, automatic check can be disabled, explicit installation only',async t=>{
  const dir=temporary(t);
  let installed=0,count=0;
  const options={dir,current:'1.0.6',notify(){},request:async url=>{
    count++;
    return url.includes('/download/')?new Response(bytes):Response.json(url.endsWith('latest')?release:[]);
  },install:async file=>{assert.deepEqual(fs.readFileSync(file),bytes);installed++;}};
  const first=createUpdates(options);
  await first.check(false);assert.ok(first.state().prompt);
  first.skip('1.0.10');first.auto(false);
  const next=createUpdates(options);
  next.start();next.stop();assert.equal(count,2);assert.equal(next.state().auto,false);
  await next.check(false);assert.equal(next.state().prompt,false);
  await next.check(true);assert.ok(next.state().prompt);assert.equal(installed,0);
  await assert.rejects(next.accept('1.0.9'));
  if(next.state().offer.ready){await next.accept('1.0.10');assert.equal(installed,1);}
});
test('offline and API limits are distinct from a successful check',async t=>{
  for(const request of [async()=>{throw Error('offline');},async()=>new Response('',{status:403})]) {
    const updates=createUpdates({current:'1.0.6',dir:temporary(t),request,notify(){}});
    await updates.check(true);
    assert.match(updates.state().status,/失败|限制/);assert.equal(updates.state().last,undefined);
  }
});

test('stop aborts an in-flight check and download', async t => {
  const dir=temporary(t); let aborted=0;
  const request=async (url, options={}) => await new Promise((resolve,reject) => {
    const onAbort=()=>{aborted++; reject(options.signal.reason || new Error('aborted'));};
    if (options.signal?.aborted) return onAbort();
    options.signal?.addEventListener('abort',onAbort,{once:true});
  });
  const updates=createUpdates({current:'1.0.6',dir,request,notify(){}});
  const checking=updates.check(true);
  updates.stop();
  await checking;
  assert.equal(updates.state().busy,false);
  assert.ok(aborted>=1);
});

test('cancel a download before installation and clean staging files',async t=>{
  const dir=temporary(t), controller=new AbortController();
  await assert.rejects(download({name:'mock.zip',size:4,digest,url:'unused'},dir,
    async()=>{controller.abort();return new Response(bytes);},()=>{},controller.signal),{name:'AbortError'});
  assert.deepEqual(fs.readdirSync(dir),[]);
});
