'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

const repo = 'wizardlouis/ServerResourceMonitor';
const api = 'https://api.github.com/repos/' + repo + '/releases';
const web = 'https://github.com/' + repo + '/releases';
const stable = /^v(\d{1,8}\.\d{1,8}\.\d{1,8})$/;
const hour = 3600000;
function compare(a,b) {
  const left=a.split('-')[0].split('.').map(Number), right=b.split('-')[0].split('.').map(Number);
  return left[0]-right[0] || left[1]-right[1] || left[2]-right[2] || Number(b.includes('-'))-Number(a.includes('-'));
}
function suffix(platform, arch, image) {
  if (platform==='darwin' && ['arm64','x64'].includes(arch)) return 'mac-'+arch+'.zip';
  if (platform==='win32' && arch==='x64') return 'win-x64.exe';
  if (platform==='linux' && arch==='x64') return image ? 'linux-x86_64.AppImage' : 'linux-amd64.deb';
}
function versionOf(r) { return !r?.draft && !r?.prerelease && stable.exec(r?.tag_name)?.[1]; }
function offerFor(current, latest, history, platform=process.platform, arch=process.arch, image=process.env.APPIMAGE) {
  const version=versionOf(latest);
  if (!version) throw Error('无法识别正式版版本号');
  if (compare(version,current)<=0) return null;
  const releases=new Map();
  for(const r of [...history, latest]) {
    const v=versionOf(r);
    if(v && compare(v,current)>0 && compare(v,version)<=0)
      releases.set(v,String(r.body||'').split(/^## 下载\s*$/m)[0].trim() || '此版本未提供更新说明。');
  }
  const notes=[...releases].sort(([a],[b])=>compare(b,a)).map(([v,text])=>({version:v,text}));
  const format=suffix(platform,arch,image);
  const name='ServerResourceMonitor-'+version+'-'+format;
  const asset=format && latest.assets?.find(a=>a.name===name);
  const valid=asset && /^sha256:[0-9a-f]{64}$/.test(asset.digest) && Number.isSafeInteger(asset.size) && asset.size>0 && asset.size<=1024**3;
  return {version,notes,format,asset:valid ? {name,size:asset.size,digest:asset.digest,url:web+'/download/v'+version+'/'+name} : null};
}
function abortError() {
  const error = new Error('更新操作已取消');
  error.name = 'AbortError';
  error.code = 'UPDATE_ABORTED';
  return error;
}
function throwIfAborted(signal) {
  if (signal?.aborted) throw signal.reason || abortError();
}
async function download(asset, dir, request, progress, signal) {
  throwIfAborted(signal);
  const temp=fs.mkdtempSync(path.join(dir,'download-'));
  const file=path.join(temp,asset.name);
  try {
    const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(15*60000)].filter(Boolean));
    const response=await request(asset.url,{signal:requestSignal,credentials:'omit'});
    if (!response.ok || !response.body) throw Error('下载失败，请稍后重试');
    const hash=createHash('sha256');
    let count=0, last=-1;
    const handle=await fs.promises.open(file,'wx',0o600);
    try {
      for await(const bytes of response.body) {
        throwIfAborted(signal);
        count+=bytes.length;
        if(count>asset.size) throw Error('安装包长度异常');
        hash.update(bytes);
        await handle.writeFile(bytes);
        const pct=Math.floor(100*count/asset.size);
        if(pct!==last) progress(last=pct);
      }
    } finally { await handle.close(); }
    throwIfAborted(signal);
    if(count!==asset.size || 'sha256:'+hash.digest('hex')!==asset.digest) throw Error('安装包校验失败，已取消安装');
    return file;
  } catch(e) { fs.rmSync(temp,{recursive:true,force:true}); throw e; }
}
function createUpdates({dir,current,request,install,notify,enabled=true,arch=process.arch}) {
  const filename=path.join(dir,'updates.json');
  let prefs={auto:true};
  try {prefs={...prefs,...JSON.parse(fs.readFileSync(filename,'utf8'))};} catch {}
  function save() {
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(filename+'.tmp',JSON.stringify(prefs),{mode:0o600});
    fs.renameSync(filename+'.tmp',filename);
  }
  let busy=false, offer=null, status=stable.test(prefs.latest) ? '上次检查的正式版 '+prefs.latest : '', timer, prompt=false, activeController=null;
  function state() {
    return {current,auto:prefs.auto,last:prefs.last,busy,status,prompt,offer:offer && {
      version:offer.version,notes:offer.notes,format:offer.format,ready:Boolean(offer.asset && enabled)
    }};
  }
  async function get(url,options={}) {
    const requestSignal=AbortSignal.any([activeController.signal,AbortSignal.timeout(20000)]);
    const response=await request(url,{credentials:'omit',cache:'no-store',...options,signal:requestSignal});
    if(!response.ok) {
      if(url.startsWith(api) && [403,429].includes(response.status)) {
        const reset=Number(response.headers.get('x-ratelimit-reset'))*1000;
        const after=Number(response.headers.get('retry-after'))*1000;
        const now=Date.now();
        prefs.apiRetry=Math.max(reset>now ? reset+1000 : now+60000,now+after);
        save();
      }
      throw Error('HTTP '+response.status);
    }
    return response;
  }
  async function read(url) {
    if(prefs.apiRetry>Date.now()) throw Error('API cooldown');
    const r=await get(url,{headers:{Accept:'application/vnd.github+json'}});
    return r.json();
  }
  async function publicRelease() {
    const page=await get(web+'/latest');
    // Electron net.fetch can omit the final URL. Only trust GitHub's canonical
    // release metadata in the document head, never tags in the release body.
    let canonical=page.url;
    if(!canonical || canonical===web+'/latest') {
      const head=(await page.text()).split(/<\/head\s*>/i)[0];
      const meta=head.match(/<meta\s+property="og:url"\s+content="([^"]+)"/i);
      if(!meta) throw Error('Missing release metadata');
      canonical=new URL(meta[1],web).href;
    }
    const tag=canonical.slice(web.length+5);
    if(canonical!==web+'/tag/'+tag || !stable.test(tag)) throw Error('Invalid release URL');
    const version=tag.slice(1);
    const latest={tag_name:tag,assets:[]};
    if(compare(version,current)<=0) return latest;
    const base=web+'/download/'+tag+'/';
    const format=suffix(process.platform,arch,process.env.APPIMAGE);
    const name='ServerResourceMonitor-'+version+'-'+format;
    const notes='https://raw.githubusercontent.com/'+repo+'/'+tag+'/RELEASE_NOTES_'+version+'.md';
    const [body,asset]=await Promise.all([
      get(notes).then(r=>r.text()).catch(()=>''),
      (async()=>{
        if(!format) return;
        const [sums,file]=await Promise.all([
          get(base+'SHA256SUMS.txt').then(r=>r.text()),get(base+name,{method:'HEAD'})
        ]);
        const rows=sums.split(/\r?\n/).map(line=>line.match(/^([a-f0-9]{64}) [ *](\S+)$/)).filter(m=>m?.[2]===name);
        if(rows.length===1) return {name,digest:'sha256:'+rows[0][1],size:Number(file.headers.get('content-length'))};
      })().catch(()=>null)
    ]);
    latest.body=body;
    if(asset) latest.assets.push(asset);
    return latest;
  }
  async function check(manual) {
    if(busy || (!manual && prompt)) return;
    busy=true; prompt=false; activeController=new AbortController(); status='正在检查 GitHub 正式版…'; notify();
    try {
      let latest, fallback=false;
      try {
        latest=await read(api+'/latest');
        if(!versionOf(latest)) throw Error('Invalid API response');
      } catch (error) {
        throwIfAborted(activeController?.signal);
        fallback=true;
        status='正在通过 GitHub 发布页核对版本…';notify();
        latest=await publicRelease();
      }
      let history=[], partial=false;
      if(fallback) partial=true;
      else if(compare(versionOf(latest),current)>0) {
        try {
          history=await read(api+'?per_page=100');
          if(!Array.isArray(history)) throw Error();
          partial=history.length===100 && !history.some(r=>versionOf(r) && compare(versionOf(r),current)<=0);
        } catch { history=[]; partial=true; }
      }
      offer=offerFor(current,latest,history,process.platform,arch);
      prefs.last=Date.now(); prefs.latest=latest.tag_name; save();
      status=offer ? '发现新版本 v'+offer.version + (partial?'，部分历史说明可能缺失。':'') : '最新正式版 '+latest.tag_name+'，当前无需更新。';
      prompt=Boolean(offer && (manual || (prefs.auto && prefs.skip!==offer.version)));
    } catch(e) {
      if (e?.name === 'AbortError' || e?.code === 'UPDATE_ABORTED') status='更新检查已取消。';
      else status='检查失败，暂时无法核实最新版本。'+(prefs.apiRetry>Date.now()?'GitHub API 将于 '+new Date(prefs.apiRetry).toLocaleTimeString('zh-CN')+' 后恢复尝试。':'请检查网络后重试。');
    }
    finally {busy=false; activeController=null; notify();}
  }
  async function accept(version) {
    if(busy || !enabled || !offer?.asset || version!==offer.version) throw Error('请重新检查更新');
    busy=true; prompt=false; activeController=new AbortController(); status='正在准备下载…'; notify();
    let file;
    try {
      file=await download(offer.asset,dir,request,p=>{status='正在下载 '+p+'%'; notify();},activeController.signal);
      throwIfAborted(activeController.signal);
      status='校验通过，正在安装…'; notify();
      const result=await install(file,version);
      status=result?.cleanupWarning
        ? `更新已替换，正在重启（${result.cleanupWarning}，下次启动后可继续清理）。`
        : '已交给系统安装程序，请按提示完成安装。';
    } catch(e) {
      if (e?.name === 'AbortError' || e?.code === 'UPDATE_ABORTED') status='更新下载已取消。';
      else status=file ? '安装失败，'+e.message : '下载或校验失败，已取消安装。请稍后重试。';
    } finally {
      if(file && /\.(zip|AppImage)$/.test(file)) await fs.promises.rm(path.dirname(file),{recursive:true,force:true}).catch(()=>{});
      busy=false; activeController=null; notify();
    }
  }
  let retry=0;
  function poll() {
    if(enabled && prefs.auto && !busy && Date.now()>=retry && (!prefs.last || Date.now()-prefs.last>=24*hour || prefs.last>Date.now())) {
      retry=Date.now()+hour;
      void check(false);
    }
  }
  return {state,check,accept,
    start(){if(enabled){poll();timer=setInterval(poll,60000);timer.unref();}},
    stop(){clearInterval(timer); activeController?.abort(abortError());},
    auto(value){prefs.auto=value===true;save();notify();if(prefs.auto){retry=0;poll();}},
    skip(version){if(offer?.version===version){prefs.skip=version;prompt=false;save();notify();}}
  };
}
module.exports={createUpdates,offerFor,download,compare};
