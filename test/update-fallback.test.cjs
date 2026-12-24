const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createUpdates}=require('../desktop/updates.cjs');

const api='https://api.github.com/repos/wizardlouis/ServerResourceMonitor/releases/latest';
const latest='https://github.com/wizardlouis/ServerResourceMonitor/releases/latest';
const tag='https://github.com/wizardlouis/ServerResourceMonitor/releases/tag/';

function temporary(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-update-fallback-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function response(status,url,headers={}){
  return {
    ok:status>=200 && status<300,
    status,
    url,
    headers:new Headers(headers),
    async json(){return {};},
    async text(){return '';}
  };
}
function limited(url){
  if(url===api) return response(403,'',{
    'x-ratelimit-remaining':'0',
    'x-ratelimit-reset':String(Math.ceil(Date.now()/1000)+3600)
  });
  if(url===latest) return response(200,tag+'v1.0.6');
  throw Error('unexpected request: '+url);
}

test('falls back to the official release page after an exhausted API limit',async t=>{
  const dir=temporary(t), calls=[];
  const updates=createUpdates({
    dir,current:'1.0.7-dev.1',request:async url=>{calls.push(url);return limited(url);},notify(){}
  });
  await updates.check(true);
  const state=updates.state();
  assert.deepEqual(calls,[api,latest]);
  assert.match(state.status,/v1\.0\.6/);
  assert.equal(state.offer,null);
  assert.equal(typeof state.last,'number');

  const restarted=createUpdates({
    dir,current:'1.0.7-dev.1',request:async url=>{calls.push(url);return limited(url);},notify(){}
  });
  await restarted.check(true);
  assert.deepEqual(calls,[api,latest,latest]);
  assert.match(restarted.state().status,/v1\.0\.6/);
});

test('rejects fallback pages outside the official stable release URL',async t=>{
  for(const fallbackUrl of [
    'https://example.com/wizardlouis/ServerResourceMonitor/releases/tag/v1.0.6',
    tag+'v1.0.7-dev.1'
  ]) {
    const dir=temporary(t), calls=[];
    const updates=createUpdates({
      dir,current:'1.0.7-dev.1',request:async url=>{
        calls.push(url);
        if(url===api) return response(403,'',{
          'x-ratelimit-remaining':'0',
          'x-ratelimit-reset':String(Math.ceil(Date.now()/1000)+3600)
        });
        if(url===latest) return response(200,fallbackUrl);
        throw Error('unexpected request: '+url);
      },notify(){}
    });
    await updates.check(true);
    assert.deepEqual(calls,[api,latest]);
    assert.match(updates.state().status,/失败|无法|正式版/);
    assert.equal(updates.state().last,undefined);
  }
});

test('Electron without response.url uses og:url and requires matching checksums',async t=>{
  for(const valid of [true,false]) {
    const dir=temporary(t);
    const updates=createUpdates({dir,current:'1.0.5',arch:'x64',notify(){},request:async(url,opts)=>{
      if(url===api) return new Response('',{status:429,headers:{'retry-after':'120'}});
      if(url===latest) return new Response('<head><meta property="og:url" content="/wizardlouis/ServerResourceMonitor/releases/tag/v1.0.6" /></head>');
      if(url.endsWith('.md')) return new Response('Official notes');
      if(url.endsWith('SHA256SUMS.txt')) return new Response(['mac-x64.zip','win-x64.exe','linux-amd64.deb','linux-x86_64.AppImage'].map(f=>'b'.repeat(64)+'  ServerResourceMonitor-'+(valid?'1.0.6':'1.0.5')+'-'+f).join('\n'));
      assert.equal(opts.method,'HEAD');
      return new Response(null,{headers:{'content-length':'1024'}});
    }});
    await updates.check(true);
    assert.equal(updates.state().offer.ready,valid);
    assert.equal(updates.state().offer.notes[0].text,'Official notes');
  }
});
