const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
module.exports=async(window,store,vault,apiUrl)=>{
 const errors=[];window.webContents.on('console-message',event=>{if(event.level === 'error')errors.push(event.message);});
 const run=(fn,...args)=>window.webContents.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);
 const token=fs.readFileSync(path.join(path.dirname(store.filename),'api-token'),'utf8').trim();
 async function apiSnapshot(){
  const res=await fetch(apiUrl,{headers:{Authorization:'Bearer '+token}});
  assert.equal(res.status,200);
  return res.json();
 }
 async function waitFor(fn,...args){for(let i=0;i<200;i++){if(await run(fn,...args))return;await new Promise(r=>setTimeout(r,50));}throw Error('UI condition timed out: '+fn);}
 await waitFor(()=>document.querySelectorAll('.server').length===4);
 assert.deepEqual((await apiSnapshot()).servers.map(s=>s.id),store.config.servers);
 await run(()=>{document.querySelector('[data-more]').click();document.querySelector('[data-menu-action="pause"]').click();});
 await waitFor(()=>document.querySelector('.status').textContent.includes('已暂停'));
 assert.equal((await apiSnapshot()).servers[0].status,'paused');
 assert.equal((await apiSnapshot()).servers[0].freshness,'stale');
 await run(()=>{document.querySelector('[data-more]').click();document.querySelector('[data-menu-action="pause"]').click();});
 await waitFor(()=>!document.querySelector('.status').textContent.includes('已暂停'));

 assert.equal(await run(()=>typeof require),'undefined');
 if(vault.canRemember()) {
  const id=require('node:crypto').randomUUID(), secret=require('node:crypto').randomUUID();
  try {
   vault.put(id,secret,true);
   const {Vault}=require('../desktop/vault.cjs');
   assert.equal(new Vault(vault.filename,vault.crypto).get(id),secret);
   assert.ok(!fs.readFileSync(vault.filename,'utf8').includes(secret));
   console.log('OS_CREDENTIAL_STORAGE_PASS',process.platform);
  } finally {vault.remove(id);}
 } else console.log('OS_CREDENTIAL_STORAGE_UNAVAILABLE_SESSION_ONLY',process.platform);
 assert.equal(await run(()=>document.querySelectorAll('.column').length),3);
 assert.equal(await run(()=>document.querySelectorAll('.column')[0].querySelectorAll('.server').length),2);
 assert.equal(await run(()=>document.querySelector('[data-setting="serverPanelTheme"]').value),'minimal');
 assert.equal(await run(()=>document.querySelector('[data-setting="gpuDisplayStyle"]').value),'ring');
 assert.deepEqual(await run(()=>[...document.querySelector('[data-setting="gpuDisplayStyle"]').options].map(option=>option.text)),['指示灯','双环仪表']);
 assert.ok(await run(()=>document.querySelector('.system-memory') && document.querySelector('.gpu-dual-ring')));
 await run(()=>window.monitor.action({type:'display',key:'serverPanelTheme',value:'detailed'}));
 await waitFor(()=>document.querySelector('.gpu-grid') && document.getElementById('minimal-gpu-style').hidden);
 assert.ok(await run(()=>!document.querySelector('.gpu-dual-ring, .gpu-lights')));
 assert.equal(store.config.gpuDisplayStyle,'ring');
 assert.equal(await run(()=>document.querySelector('.gpu-total').textContent),'24.0 GiB');
 assert.equal(await run(()=>document.getElementById('layout').open),false);
 await run(()=>document.getElementById('layout-toggle').click());
 await waitFor(()=>document.getElementById('layout').open);
 await run(()=>document.querySelector('[data-column="pair"]').click());
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
 await waitFor(()=>document.querySelector('[data-column]').dataset.column==='a100');
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})));
 await waitFor(()=>document.querySelector('[data-column]').dataset.column==='pair');
 await run(()=>{const input=document.getElementById('alias');input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));});
 assert.equal(store.config.columns[0].id,'pair');
 await run(()=>document.querySelector('[data-edit="pair"]').click());
 await waitFor(()=>document.getElementById('editor').open);
 await run(()=>{document.querySelector('[data-member="demo-small-2"]').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));});
 assert.equal(await run(()=>document.querySelector('[data-member]').dataset.member),'demo-small-2');
 await run(()=>document.getElementById('cancel').click());
 assert.deepEqual(store.config.columns[0].members,['demo-small','demo-small-2']);
 await run(()=>document.querySelector('[data-edit="pair"]').click());
 await run(()=>document.getElementById('editor').dispatchEvent(new Event('close')));
 await run(()=>{document.getElementById('group-name').value='已保存分组';document.getElementById('save').click();});
 await waitFor(()=>!document.getElementById('editor').open && document.querySelector('.column h2').textContent.includes('已保存分组'));
 assert.equal(store.config.columns[0].name,'已保存分组');
 await run(()=>document.querySelector('[data-edit="pair"]').click());
 await run(()=>{document.getElementById('group-name').value='双卡服务器';document.getElementById('save').click();});
 await waitFor(()=>!document.getElementById('editor').open);

 await run(()=>{const e=document.querySelector('[data-core="demo-small"]');e.value='8';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.querySelector('[data-alias="demo-small"] .core-grid').children.length===4);
 await run(()=>document.getElementById('settings-toggle').click());
 await waitFor(()=>document.getElementById('settings').open);
 await run(()=>document.querySelector('[data-pane="usage-options"]').click());
 await waitFor(()=>/^0 小时 0 分 \d+ 秒$/.test(document.getElementById('usage-total').textContent));
 assert.match(await run(()=>document.getElementById('usage-total').textContent),/^0 小时 0 分 \d+ 秒$/);
 assert.equal(await run(()=>document.querySelectorAll('#usage-options table, #usage-options li, #usage-options [data-version]').length),0);
 assert.equal(await run(()=>document.querySelectorAll('#usage-options button').length),0);
 await assert.rejects(()=>window.webContents.executeJavaScript("window.monitor.maintenance('export')"),/未知操作/);
 await assert.rejects(()=>window.webContents.executeJavaScript("window.monitor.maintenance('reset')"),/未知操作/);
 await run(()=>document.querySelector('[data-pane="display-options"]').click());
 await waitFor(()=>!document.getElementById('display-options').hidden && document.getElementById('usage-options').hidden);
 await run(()=>{const e=document.querySelector('[data-setting="coreIDRadix"]');e.value='16';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.querySelector('[data-alias="demo-small"] .core-grid').textContent.includes('10–17'));
 await run(()=>{const e=document.querySelector('[data-setting="serverPanelTheme"]');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.body.classList.contains('compact') && document.querySelector('.user-jobs'));
 assert.ok(await run(()=>document.getElementById('minimal-gpu-style').hidden
  && document.querySelector('.gpu-grid') && !document.querySelector('.gpu-dual-ring, .gpu-lights')));
 assert.equal(await run(()=>getComputedStyle(document.querySelector('.core-id')).display),'none');
 assert.equal(await run(()=>document.querySelector('.user-jobs tbody td').textContent),'demo');
 await run(()=>{const e=document.querySelector('[data-setting="groupOrientation"]');e.value='horizontal';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.body.classList.contains('horizontal-groups'));
 assert.equal(await run(()=>getComputedStyle(document.getElementById('badges')).flexDirection),'row');
 assert.equal(await run(()=>getComputedStyle(document.querySelector('.column-members')).flexDirection),'row');
 await run(()=>document.getElementById('settings-close').click());
 await run(()=>{const e=document.querySelector('[data-gpu="demo-a100"]');e.value='8';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.querySelectorAll('[data-alias="demo-a100"] .gpu').length===1);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-a100"] .gpu-total').textContent),'640.0 GiB');
 assert.equal(store.config.gpuGrouping['demo-small'],1);
 const setPanelTheme = value => window.webContents.executeJavaScript(`(()=>{
  const select = document.querySelector('[data-setting="serverPanelTheme"]');
  select.value = ${JSON.stringify(value)};
  select.dispatchEvent(new Event('change',{bubbles:true}));
 })()`);
 const setGpuStyle = value => run(style=>{
  const select=document.querySelector('[data-setting="gpuDisplayStyle"]');
  select.value=style;
  select.dispatchEvent(new Event('change',{bubbles:true}));
 },value);
 await run(()=>document.getElementById('settings-toggle').click());
 await setPanelTheme('minimal');
 await waitFor(()=>document.querySelector('[data-alias="demo-a100"] .gpu-dual-ring')
  && !document.getElementById('minimal-gpu-style').hidden);
 assert.equal(await run(()=>document.querySelector('#minimal-gpu-style > span').textContent),'极简模式 GPU 风格');
 assert.equal(await run(()=>document.querySelector('[data-setting="gpuDisplayStyle"]').value),'ring');
 await setGpuStyle('lamp');
 await waitFor(()=>document.querySelectorAll('[data-alias="demo-a100"] .gpu-lights').length===8);
 await run(()=>document.getElementById('settings-close').click());
 const lights = await run(()=>{
  const server = document.querySelector('[data-alias="demo-large"]');
  const lamps = [...server.querySelectorAll('.gpu-lights')];
  return {
   heading: server.querySelector('.gpu-section-title').textContent,
   labels: lamps.map(e=>e.querySelector('.gpu-index').textContent),
   grouping: !!server.querySelector('[data-gpu]'),
   fills: lamps.slice(0,3).map(e=>e.querySelector('.memory-lamp').style.getPropertyValue('--fill')),
   unavailable: lamps[2].querySelector('.memory-lamp').classList.contains('unavailable'),
   colors: lamps.slice(0,3).map(e=>e.querySelector('.utilization-lamp').style.getPropertyValue('--lamp'))
  };
 });
 assert.equal(lights.heading,'GPU · 10 张显卡 · RTX4090 · 24 GiB');
 assert.deepEqual(lights.labels,Array.from({length:10},(_,i)=>'#'+i));
 assert.equal(lights.grouping,false);
 assert.deepEqual(lights.fills,['0%','100%','0%']);
 assert.equal(lights.unavailable,true);
 assert.deepEqual(lights.colors,['hsl(120 75% 48%)','hsl(0 75% 48%)','#697484']);
 assert.equal(new (require('../desktop/store.cjs').Store)(store.filename).config.serverPanelTheme,'minimal');
 await run(()=>document.getElementById('settings-toggle').click());
 await setGpuStyle('ring');
 await waitFor(()=>document.querySelectorAll('[data-alias="demo-large"] .gpu-dual-ring').length===1);
 await run(()=>document.getElementById('settings-close').click());
 const gpuRings = await run(()=>{
  const server=document.querySelector('[data-alias="demo-large"]');
  const gauge=server.querySelector('.gpu-dual-ring');
  const sectors=[...gauge.querySelectorAll('.gpu-ring-sector')];
  const flags=sector=>['utilization','memory'].map(type=>{
   const band=sector.querySelector(`.gpu-ring-band.${type}`);
   const fill=band.querySelector('.gpu-ring-fill')?.getAttribute('d');
   return [fill ? (fill===band.querySelector('.gpu-ring-track').getAttribute('d') ? 'full' : 'partial') : 'empty',
    !!band.querySelector('.gpu-ring-unknown')];
  });
  const centered=sectors.every((sector,index)=>{
   // The middle endpoint of the outer SVG arc describes the center of each sector.
   const angle=-Math.PI/2+index*(2*Math.PI/sectors.length);
   return [['utilization',85],['memory',110]].every(([type,radius])=>{
    const path=sector.querySelector(`.gpu-ring-band.${type} .gpu-ring-track`).getAttribute('d').split(' ');
    return Math.hypot(+path[9]-140-radius*Math.cos(angle),+path[10]-140-radius*Math.sin(angle))<.001;
   });
  });
  const rect=gauge.getBoundingClientRect();
  return {
   first:flags(sectors[0]), second:flags(sectors[1]), third:flags(sectors[2]), last:flags(sectors.at(-1)),
   order:sectors.map(sector=>sector.querySelector('.gpu-ring-index').textContent), centered,
   fits:rect.width>0 && rect.width===rect.height && rect.width<=gauge.parentElement.clientWidth,
   readings:[...gauge.querySelectorAll('.gpu-ring-summary')].map(node=>node.getAttribute('aria-label')),
   labels:[...gauge.querySelectorAll('.gpu-ring-label')].map(node=>node.textContent),
   frameMatches:gauge.querySelectorAll('.storage-ring-ticks path').length===60
    && getComputedStyle(server.querySelector('.minimal-gpu-panel')).backgroundImage===getComputedStyle(server.querySelector('.storage-ring-panel')).backgroundImage,
   storage:!!server.querySelector('.storage-ring-body'), individual:!!server.querySelector('.gpu-lights')
  };
 });
 assert.deepEqual(gpuRings.first,[['empty',false],['empty',false]]);
 assert.deepEqual(gpuRings.second,[['full',false],['full',false]]);
 assert.deepEqual(gpuRings.third,[['empty',true],['empty',true]]);
 assert.deepEqual(gpuRings.last,[['partial',false],['partial',false]]);
 assert.deepEqual(gpuRings.order,Array.from({length:10},(_,i)=>'#'+i));
 assert.ok(gpuRings.centered && gpuRings.fits && gpuRings.storage && !gpuRings.individual);
 assert.ok(gpuRings.frameMatches);
 assert.deepEqual(gpuRings.readings,['GPU 总利用率 50.0% · 已测 9/10 张卡','总显存占用 49.1% · 已测 9/10 张卡']);
 assert.deepEqual(gpuRings.labels,['GPU 利用率 · 已测','显存占用 · 已测']);
 assert.deepEqual(await run(()=>{
  const template=document.createElement('template');
  template.innerHTML=gpuRingSummary([{util:0,total:8,used:8},{util:100,total:24,used:0}]);
  const complete=[...template.content.querySelectorAll('.gpu-ring-value')].map(node=>node.textContent);
  template.innerHTML=gpuRingSummary([{util:null,total:8,used:null}]);
  return [complete,[...template.content.querySelectorAll('.gpu-ring-value')].map(node=>node.textContent)];
 }),[['50.0%','25.0%'],['—','—']]);
 window.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});
 await run(()=>document.querySelector('[data-alias="demo-large"] [data-gpu-sector="1"]').focus({preventScroll:true}));
 await waitFor(()=>{
  const tip=document.querySelector('[data-alias="demo-large"] .gpu-ring-tooltip');
  const sector=document.activeElement;
  return !tip.hidden && tip.textContent.includes('#1 · GPU 利用率 100.0% · 显存占用 100.0%')
   && getComputedStyle(sector).cursor==='default'
   && ['utilization','memory'].every(type=>[...sector.querySelectorAll(`.${type} :is(.ring-highlight, .ring-spill)`)]
    .filter(node=>getComputedStyle(node).opacity==='1').length===2);
 });
 const gpuEnergyState = animated=>{
  const gauge=document.querySelector('[data-alias="demo-large"] .gpu-dual-ring');
  const layers=[...gauge.querySelectorAll('.gpu-ring-energy')];
  const moving=animated && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  return layers.length===2 && layers.every(layer=>{
   const band=layer.classList.contains('memory')?'memory':'utilization';
   const clipId=layer.getAttribute('clip-path').slice(5,-1);
   const pathData=nodes=>[...nodes].map(node=>node.getAttribute('d'));
   const active=pathData(gauge.querySelectorAll(`.gpu-ring-band.${band} .gpu-ring-fill`));
   const clipped=pathData(document.getElementById(clipId).children);
   const lightStyle=getComputedStyle(layer.querySelector('circle'));
   return active.length===8 && active.length===clipped.length && active.every((path,index)=>path===clipped[index])
    && getComputedStyle(layer).pointerEvents==='none' && getComputedStyle(layer).display===(moving?'block':'none')
    && lightStyle.animationName===(moving?'storage-ring-energy':'none')
    && (!moving || (lightStyle.animationDuration==='5s' && lightStyle.animationDirection===(band==='memory'?'normal':'reverse')));
  });
 };
 assert.ok(await run(gpuEnergyState,false));
 await run(()=>window.monitor.action({type:'display',key:'displayMotion',value:'animated'}));
 await waitFor(gpuEnergyState,true);
 await run(()=>window.monitor.action({type:'display',key:'displayMotion',value:'static'}));
 await waitFor(gpuEnergyState,false);
 assert.equal(new (require('../desktop/store.cjs').Store)(store.filename).config.gpuDisplayStyle,'ring');
 await run(()=>document.getElementById('settings-toggle').click());
 await setGpuStyle('lamp');
 await waitFor(()=>document.querySelector('[data-alias="demo-large"] .gpu-lamp-pair'));
 await run(()=>document.getElementById('settings-close').click());
 const trendState = ()=>{
  const server = document.querySelector('[data-alias="demo-large"]');
  const details = server.querySelector('.recent-trend');
  const processes = server.querySelector('details[data-details="demo-large"]');
  return {
   trend: details.open,
   processes: processes.open,
   anotherTrend: document.querySelector('[data-alias="demo-small"] .recent-trend').open,
   trendFocused: details.querySelector('summary') === document.activeElement
  };
 };
 assert.deepEqual(await run(trendState), {trend:false, processes:false, anotherTrend:false, trendFocused:false});
 await run(()=>{
  const server = document.querySelector('[data-alias="demo-large"]');
  const trend = server.querySelector('.recent-trend summary');
  trend.click();
  server.querySelector('details[data-details="demo-large"] > summary').click();
  trend.focus();
  trend.dataset.beforeRefresh = '1';
  return window.monitor.action({type:'refresh'});
 });
 await waitFor(()=>!document.querySelector('[data-before-refresh]'));
 assert.deepEqual(await run(trendState), {trend:true, processes:true, anotherTrend:false, trendFocused:true});
 await run(()=>{
  document.querySelector('[data-alias="demo-large"] .recent-trend summary').click();
  return window.monitor.action({type:'refresh'});
 });
 await waitFor(()=>!document.querySelector('[data-alias="demo-large"] .recent-trend').open);
 assert.deepEqual(await run(trendState), {trend:false, processes:true, anotherTrend:false, trendFocused:true});
 await run(()=>document.querySelector('details[data-details="demo-large"] > summary').click());
 const minimalMemory = () => {
  const server = document.querySelector('[data-alias="demo-large"]');
  const bar = server.querySelector('.system-memory');
  const selector = server.querySelector('[data-core]');
  const memoryRect = bar.getBoundingClientRect();
  const selectRect = selector.getBoundingClientRect();
  return {
   standalone: !!server.querySelector('.metrics'),
   text: bar.querySelector('strong').textContent,
   total: bar.querySelector('.system-memory-total').textContent,
   fill: bar.querySelector('.bar.blue i').style.width,
   paired: memoryRect.right < selectRect.left && memoryRect.top < selectRect.bottom && selectRect.top < memoryRect.bottom,
   overflow: server.querySelector('.core-header').scrollWidth > server.querySelector('.core-header').clientWidth
  };
 };
 const expectedMemory = {standalone: false, text: '25.0%', total: '128 GiB', fill: '25%', paired: true, overflow: false};
 assert.deepEqual(await run(minimalMemory), expectedMemory);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-small-2"] .system-memory strong').textContent),'25.0%');
 const minimalLayout = () => {
  const server = document.querySelector('[data-alias="demo-large"]');
  const pair = server.querySelector('.minimal-resource-pair');
  const grid = pair.querySelector('.gpu-light-grid');
  const cards = [...grid.children];
  const gpu = pair.querySelector('.minimal-gpu-panel').getBoundingClientRect();
  const storage = pair.querySelector('.storage-ring-panel').getBoundingClientRect();
  const ring = pair.querySelector('.storage-ring-body').getBoundingClientRect();
  const cpuLamp = server.querySelector('.core .lamp').getBoundingClientRect();
  return {
   rowSizes: Array.from(new Set(cards.map(card => card.offsetTop)), top => cards.filter(card => card.offsetTop === top).length),
   aligned: Math.abs(gpu.top - storage.top) < .1 && Math.abs(gpu.bottom - storage.bottom) < .1,
   square: Math.abs(ring.width - ring.height) < .1,
   areasMatch: (() => {
    const split = Number(pair.querySelector('.storage-ring-gap').getAttribute('r'));
    const coloredAreaRatio = (110 ** 2 - (split + 4) ** 2) / ((split - 4) ** 2 - 73 ** 2);
    return Math.abs(coloredAreaRatio - (1 + Math.log10(24 * 1024 / 512.5))) < .001;
   })(),
   sameSize: cards.every(card => [...card.querySelectorAll('.gpu-lamp-pair i')].every(lamp => {
    const rect = lamp.getBoundingClientRect();
    return rect.width === cpuLamp.width && rect.height === cpuLamp.height;
   })),
   grouped: cards.every(card => {
    const [left, right] = [...card.querySelectorAll('.gpu-lamp-pair i')].map(e => e.getBoundingClientRect());
    return right.left - left.right < left.width && right.right <= card.getBoundingClientRect().right;
   }),
   fits: pair.scrollWidth === pair.clientWidth && grid.scrollWidth === grid.clientWidth,
   labels: [...pair.querySelectorAll('[data-storage-volume]')].map(e => e.getAttribute('aria-label')),
   summary: pair.querySelector('.storage-ring-numbers').getAttribute('aria-label'),
   title: pair.querySelector('.storage-ring-header > span').textContent
  };
 };
 async function checkMinimalLayout() {
  const {labels, summary, title, ...layout} = await run(minimalLayout);
  assert.deepEqual(layout,{rowSizes:[4,4,2], aligned:true, square:true, areasMatch:true, sameSize:true, grouped:true, fits:true});
  assert.equal(title,'存储');
  assert.equal(labels.length,9);
  assert.ok(labels.some(label=>label.includes('/boot/efi · 系统卷 · 总容量 512 MiB · 已用 0 MiB（0.0%）')));
  assert.ok(labels.some(label=>label.includes('/srv/minio/disk1 · 数据卷 · 总容量 — · 已用 未知')));
  assert.match(summary, /^已知容量 24\.50 TiB · 已测卷已用 59\.2%$/);
 }
 await checkMinimalLayout();
 assert.ok(await run(async()=>{
  const panel = document.querySelector('[data-alias="demo-large"] .storage-ring-panel');
  const light = panel.querySelector('.storage-ring-energy');
  if (getComputedStyle(light).display!=='none' || panel.querySelector('.storage-ring-sweep')) return false;
  const changed = await window.monitor.action({type:'display',key:'displayMotion',value:'animated'});
  return changed.ok;
 }));
 const ringEnergyIsAnimated = () => {
  const server = document.querySelector('[data-alias="demo-large"]');
  const lights = [...server.querySelectorAll('.storage-ring-energy')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lamp = server.querySelector('.core .lamp');
  const gpuLamp = server.querySelector('.utilization-lamp');
  const memoryLamp = server.querySelector('.memory-lamp');
  const bar = server.querySelector('.system-memory .bar i');
  return document.body.classList.contains('display-animated')
   && lights.length===2 && lights.every(light=>{
    const windowId=light.getAttribute('clip-path').slice(5,-1);
    const group=light.classList.contains('system')?'system':'data';
    const filled=[...server.querySelectorAll(`.storage-ring-volume.${group} .storage-ring-fill`)].map(path=>path.getAttribute('d'));
    const clipped=[...document.getElementById(windowId).children].map(path=>path.getAttribute('d'));
    const animation=getComputedStyle(light.querySelector('circle'));
    return filled.length===clipped.length && filled.every((d,i)=>d===clipped[i])
     && animation.animationName===(reduced?'none':'storage-ring-energy')
     && (reduced || animation.animationDuration==='5s')
     && getComputedStyle(server.querySelector(`.storage-ring-volume.${group} .storage-ring-fill`)).animationName===(reduced?'none':'storage-ring-breathe')
     && (reduced || animation.animationDirection===(group==='system'?'reverse':'normal'));
   })
   && getComputedStyle(lamp,'::after').animationName===(reduced?'none':'indicator-glow')
   && getComputedStyle(gpuLamp,'::after').animationName===(reduced?'none':'indicator-glow')
   && getComputedStyle(memoryLamp,'::before').animationName===(reduced?'none':'memory-core-glow')
   && getComputedStyle(bar,'::after').animationName===(reduced?'none':'indicator-glow')
   && bar.style.width==='25%';
 };
 await waitFor(ringEnergyIsAnimated);
 assert.equal(store.config.displayMotion,'animated');
 window.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});
 window.focus(); window.webContents.focus();
 await waitFor(()=>document.hasFocus() && !document.querySelector('.storage-ring-volume:hover'));
 assert.ok(await run(()=>{
  const panel = document.querySelector('[data-alias="demo-large"] .storage-ring-panel');
  const highlights = [['/',71.5],['/data1',111.5],['/boot/efi',6]];
  return highlights.every(([mount,radius])=>{
   const sector = panel.querySelector(`[data-storage-volume="${mount}"]`);
   const mark = sector.querySelector('.storage-ring-highlight');
   const point = mark.getPointAtLength(0);
   const elevation = mark.tagName==='circle' ? mark.r.baseVal.value : Math.hypot(point.x-140,point.y-140);
   sector.focus({preventScroll:true});
   const spill = sector.querySelector('.storage-ring-spill');
   const active = getComputedStyle(mark).opacity==='1' && getComputedStyle(mark).filter.includes('drop-shadow')
    && getComputedStyle(sector).outlineStyle==='none' && getComputedStyle(spill).opacity==='1';
   const bounds = spill.getBBox();
   const reach = mark.tagName==='circle' ? bounds.width===36 && bounds.height===36 : (() => {
    const length = spill.getTotalLength();
    const distances = Array.from({length:100},(_,i)=>{
     const point=spill.getPointAtLength(i*length/100);
     return Math.hypot(point.x-140,point.y-140);
    });
    const [near,far] = mount==='/' ? [46,73] : [110,139];
    return Math.abs(Math.min(...distances)-near)<.1 && Math.abs(Math.max(...distances)-far)<.1;
   })();
   sector.blur();
   return active && reach && Math.abs(elevation-radius)<.01;
  });
 }));
 await run(()=>window.monitor.action({type:'display',key:'displayMotion',value:'static'}));
 await waitFor(()=>!document.body.classList.contains('display-animated'));
 assert.ok(await run(async()=>{
  const snapshot = await window.monitor.state();
  const sample = structuredClone(snapshot);
  const server = sample.servers.find(item=>item.alias==='demo-large');
  server.storage.push({mount:'/boot',group:'system',total:2*2**30,used:2**29},
   {mount:'/var',group:'system',total:null,used:null});
  render(sample);
  const panel = document.querySelector('[data-alias="demo-large"] .storage-ring-panel');
  const pins = [...panel.querySelectorAll('.system .storage-ring-pin')];
  const xs = pins.map(pin=>pin.cx.baseVal.value);
  const clustered = pins.length === 3 && pins.every(pin=>pin.cy.baseVal.value<80)
   && Math.abs(xs[1]-140)<.01 && Math.abs(xs[0]+xs[2]-280)<.01
   && xs[1]-xs[0]>15 && xs[2]-xs[1]>15;
  const boot = panel.querySelector('[data-storage-volume="/boot"]');
  const leader = boot.querySelector('.storage-ring-leader').getPointAtLength(0);
  boot.focus();
  await Promise.resolve();
  const tooltip = panel.querySelector('.storage-ring-tooltip');
  const labeled = !tooltip.hidden && tooltip.textContent.startsWith('/boot · 系统卷');
  render(snapshot);
  document.activeElement.blur();
  return clustered && leader.y<68 && Math.abs(leader.x-140)<3 && labeled;
 }));
 assert.ok(await run(async()=>{
  const snapshot = await window.monitor.state();
  const newSample = structuredClone(snapshot);
  const server = document.querySelector('[data-alias="demo-large"]');
  const sector = () => server.querySelector('[data-storage-volume="/data1"]');
  const tooltip = () => server.querySelector('.storage-ring-tooltip');
  sector().focus();
  await Promise.resolve();
  if (tooltip().hidden || !tooltip().textContent.includes('75.0%')) return false;
  newSample.servers.find(item=>item.alias==='demo-large').storage[2].used=0;
  render(newSample);
  const retained = sector() === document.activeElement && !tooltip().hidden && tooltip().textContent.includes('0.0%');
  render(snapshot);
  sector().blur();
  return retained;
 }));
 const {clipboard} = require('electron');
 const originalReadText = clipboard.readText, originalWriteText = clipboard.writeText;
 let clipboardText = '现有文本';
 let clipboardReadError = false;
 const clipboardWrites = [];
 const clipboardDelay = () => new Promise(resolve=>setTimeout(resolve,20));
 clipboard.readText = async () => {
  const value = clipboardText;
  await clipboardDelay();
  if (clipboardReadError) throw Error('测试剪贴板读取失败');
  return value;
 };
 clipboard.writeText = async text => {
  await clipboardDelay();
  clipboardText = text;
  clipboardWrites.push(text);
 };
 const waitForClipboardWrites = async count => {
  for(let i=0;i<200 && clipboardWrites.length<count;i++) await clipboardDelay();
  assert.equal(clipboardWrites.length,count);
 };
 try {
  await run(()=>{
   const server = document.querySelector('[data-alias="demo-large"]');
   for (const [mount,options] of [['/data1',{shiftKey:true}],['/data2',{}],['/srv/minio/disk1',{shiftKey:true}],
    ['/boot/efi',{shiftKey:true}],['/',{button:2}]]) {
    server.querySelector(`[data-storage-volume="${CSS.escape(mount)}"] .storage-ring-hit`)
     .dispatchEvent(new MouseEvent('click',{bubbles:true,...options}));
   }
  });
  await waitForClipboardWrites(4);
  assert.deepEqual(clipboardWrites,['现有文本+/data1','/data2','/data2+/srv/minio/disk1','/data2+/srv/minio/disk1+/boot/efi']);
  const copy = (mount, append) => run((mount, append)=>window.monitor.action({type:'storage-copy',alias:'demo-large',mount,append}),mount,append);
  const bad = await copy('/not-a-mounted-volume',false);
  assert.equal(bad.ok,false);
  clipboardReadError = true;
  assert.equal((await copy('/',true)).ok,false);
  assert.equal(clipboardWrites.length,4);
  clipboardReadError = false;
  clipboardText = '';
  assert.equal((await copy('/',true)).ok,true);
  assert.equal(clipboardText,'+/');
 } finally {
  clipboard.readText = originalReadText;
  clipboard.writeText = originalWriteText;
 }
 const originalBounds = window.getBounds();
 for (const [width,height] of [[1200,720],[620,960],[480,700]]) {
  window.setContentSize(width,height);
  await waitFor(value=>innerWidth===value, width);
  await checkMinimalLayout();
  assert.deepEqual(await run(minimalMemory), expectedMemory);
  assert.ok(await run(()=>{
   const panel=document.querySelector('[data-alias="demo-a100"]');
   const center=node=>{
    const {left,width}=node.getBoundingClientRect();
    return left+width/2;
   };
   const cpu=[...panel.querySelectorAll('.core .lamp')].slice(0,16).map(center);
   const cards=[...panel.querySelectorAll('.gpu-lights')];
   return !panel.querySelector('.storage-ring-panel') && cards.length===8 && cards.every((card,index)=>{
    const pair=[...card.querySelectorAll('.gpu-lamp-pair i')].map(center);
    return Math.abs(pair[0]+pair[1]-cpu[2*index]-cpu[2*index+1])<.2;
   });
  }));
 }
 window.setBounds(originalBounds);
 await run(()=>document.getElementById('settings-toggle').click());
 await setPanelTheme('compact');
 await waitFor(()=>document.querySelector('[data-alias="demo-large"] .storage'));
 await run(()=>document.getElementById('settings-close').click());
 const storageState = () => {
  const section = document.querySelector('[data-alias="demo-large"] .storage');
  const row = section.querySelector('.storage-row');
  const sample = section.querySelector('[data-storage-volume="/data1"]');
  const nested = section.querySelector('[data-storage-volume="/srv/minio/disk1"]');
  const groups = [...row.querySelectorAll('.storage-group')];
  const sameRow = groups[0].offsetTop===groups[1].offsetTop;
  const touching = [...row.querySelectorAll('.storage-grid')].every(grid=>[...grid.children].slice(1).every(tank=>
   Math.abs(tank.getBoundingClientRect().left-tank.previousElementSibling.getBoundingClientRect().right)<.1));
  return {
   open: section.open,
   title: section.querySelector('summary').textContent,
   legend:groups.map(group=>group.querySelector('h3').textContent),
   sameRow, touching,
   count: section.querySelectorAll('.storage-tank').length,
   tank: [sample.querySelector('.storage-total').textContent,sample.querySelector('.storage-usage').textContent,
    sample.querySelector('.storage-fill').style.height],
   details:nested.getAttribute('aria-label'),
   shortName:nested.querySelector('.storage-mount').textContent,
   path:nested.title,
   fits: section.scrollWidth===section.clientWidth && row.clientWidth===section.clientWidth,
   ring:!!section.querySelector('.storage-ring-panel')
  };
 };
 const toggleStorage = () => document.querySelector('[data-alias="demo-large"] .storage > summary').click();
 assert.equal((await run(storageState)).open,false);
 await run(toggleStorage);
 const expectedStorage = {
  open:true, title:'存储', legend:['系统卷','数据卷'], sameRow:true, touching:true, count:9,
  tank:['4.00 TiB','75.0%','75%'], details:'/srv/minio/disk1 · 数据卷 · 总容量 — · 已用 未知',
  shortName:'disk1', path:'/srv/minio/disk1', fits:true, ring:false
 };
 assert.deepEqual(await run(storageState),expectedStorage);
 window.setContentSize(480, 700);
 await waitFor(()=>innerWidth===480);
 assert.deepEqual(await run(storageState),expectedStorage);
 assert.ok(await run(async()=>{
  const snapshot = await window.monitor.state();
  const badSample = structuredClone(snapshot);
  const sample = badSample.servers.find(s=>s.alias==='demo-large');
  sample.storage = [{mount:'/system-only', group:'system', total:null, used:null}];
  render(badSample);
  const section = document.querySelector('[data-alias="demo-large"] .storage');
  const unavailable = section.querySelector('.storage-tank.unavailable');
  const fallback = section.open && unavailable?.title==='/system-only' && unavailable.querySelector('.storage-fill').hidden;
  sample.storage=null;
  render(badSample);
  const absent = document.querySelector('[data-alias="demo-large"] .storage');
  const message = absent.open && absent.textContent.includes('存储容量暂不可用');
  render(snapshot);
  return fallback && message && document.querySelector('[data-alias="demo-large"] .storage').open;
 }));
 await run(toggleStorage);
 assert.equal((await run(storageState)).open,false);
 window.setBounds(originalBounds);
 await run(()=>document.getElementById('settings-toggle').click());
 await setPanelTheme('detailed');
 await waitFor(()=>!document.body.classList.contains('compact') && document.querySelector('.gpu'));
 await run(()=>document.getElementById('settings-close').click());
 await run(toggleStorage);
 assert.deepEqual(await run(storageState),expectedStorage);
 await run(toggleStorage);
 await run(()=>document.getElementById('settings-toggle').click());
 assert.equal(await run(()=>!!document.querySelector('.metrics') && !document.querySelector('.system-memory')),true);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-large"] .gpu:nth-child(2) .bar i').style.backgroundColor),'rgb(214, 31, 31)');
 const groupedProgressIsVisible = ()=>{
  const server=document.querySelector('[data-alias="demo-a100"]');
  const cards=server.querySelectorAll('.gpu');
  return document.getElementById('minimal-gpu-style').hidden
   && !server.querySelector('.gpu-dual-ring, .gpu-lights')
   && server.querySelector('[data-gpu]').value==='8'
   && cards.length===1 && cards[0].querySelector('.gpu-name').textContent.includes('8 卡')
   && cards[0].querySelectorAll('.gpu-grid .bar').length===2;
 };
 assert.ok(await run(groupedProgressIsVisible));
 await setPanelTheme('compact');
 await waitFor(()=>document.body.classList.contains('compact') && document.querySelector('.gpu-grid'));
 assert.ok(await run(groupedProgressIsVisible));
 assert.equal(await run(()=>!!document.querySelector('.metrics') && !document.querySelector('.system-memory')),true);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-large"] .gpu:nth-child(2) .bar i').style.backgroundColor),'rgb(214, 31, 31)');
 assert.equal(store.config.gpuDisplayStyle,'lamp');
 await setPanelTheme('minimal');
 await waitFor(()=>document.querySelector('[data-alias="demo-a100"] .gpu-lamp-pair'));
 assert.ok(await run(()=>!document.getElementById('minimal-gpu-style').hidden
  && document.querySelector('[data-setting="gpuDisplayStyle"]').value==='lamp'
  && !document.querySelector('.gpu-dual-ring, [data-gpu]')));
 await setPanelTheme('compact');
 await waitFor(groupedProgressIsVisible);
 await run(()=>document.getElementById('settings-close').click());
 await run(()=>document.querySelector('[data-column="pair"]').click());
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})));
 assert.equal(store.config.columns[0].id,'pair');
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
 await waitFor(()=>document.querySelector('[data-column]').dataset.column==='a100');
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})));
 await waitFor(()=>document.querySelector('[data-column]').dataset.column==='pair');
 const {Store}=require('../desktop/store.cjs');
 assert.deepEqual(new Store(store.filename).config,store.config);
 // Exercise the real password flow through the renderer IPC and a local SSH fixture.
 const fixture=await require('./ssh-fixture.cjs').sshFixture();
 try {
  await run(()=>document.getElementById('password-toggle').click());
  await waitFor(()=>document.getElementById('connection').open);
  await window.webContents.executeJavaScript(`(()=>{
    document.getElementById('connection-address').value='127.0.0.1';
    document.getElementById('connection-port').value=${fixture.profile.port};
    document.getElementById('connection-user').value='demo';
    document.getElementById('connection-password').value='incorrect';
    document.getElementById('connection-remember').checked=false;
    document.getElementById('connection-save').click();
  })()`);
  await waitFor(()=>document.getElementById('connection-error').textContent.includes('用户名或密码'));
  assert.equal(store.config.servers.length,4);
  await window.webContents.executeJavaScript(`(()=>{document.getElementById('connection-password').value=${JSON.stringify(fixture.password)};document.getElementById('connection-save').click();})()`);
  await waitFor(()=>!document.getElementById('connection').open && document.querySelectorAll('.server').length===5);
  const direct=store.config.servers.find(id=>id.startsWith('direct-'));
  assert.equal(vault.session.size,1);
  assert.ok(direct);assert.equal(store.config.passwordConnections[direct].port,fixture.profile.port);
  assert.ok(!fs.readFileSync(store.filename,'utf8').includes(fixture.password));
  const publicState=await run(()=>window.monitor.state());
  assert.equal(publicState.config.passwordConnections[direct].credentialID,undefined);
  assert.ok(!JSON.stringify(publicState).includes(fixture.password));
  const apiState=await apiSnapshot();
  assert.equal(apiState.servers.find(s=>s.id===direct).status,'online');
  for(const value of [fixture.password,'credentialID','passwordConnections','fingerprint']){
   assert.ok(!JSON.stringify(apiState).includes(value));
  }
  await window.webContents.executeJavaScript(`document.querySelector('[data-more="${direct}"]').click(); document.querySelector('[data-menu-action="edit"]').click()`);
  await waitFor(()=>document.getElementById('connection').open);
  assert.equal(await run(()=>document.getElementById('connection-password').value),'');
  await run(()=>document.getElementById('connection-cancel').click());
  await window.webContents.executeJavaScript(`document.querySelector('[data-more="${direct}"]').click(); document.querySelector('[data-menu-action="remove"]').click()`);
  await waitFor(()=>document.querySelectorAll('.server').length===4);
  assert.equal(store.config.passwordConnections[direct],undefined);
  assert.equal(vault.session.size,0);
  assert.ok(!(await apiSnapshot()).servers.some(s=>s.id===direct));
 } finally {await fixture.close();}
 await run(()=>document.getElementById('overview').click());
 await waitFor(()=>document.body.classList.contains('collapsed'));
 await run(()=>document.getElementById('pause').click());
 await waitFor(()=>document.getElementById('pause').textContent==='继续采集');
 assert.ok((await apiSnapshot()).servers.every(s=>s.status==='paused'));
 await run(()=>document.getElementById('pause').click());
 await run(()=>document.getElementById('layout-toggle').click());
 await waitFor(()=>!document.getElementById('editor').open && !document.getElementById('layout').open);
 await run(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
 assert.equal(store.config.columns[0].id,'pair');
 await run(()=>document.getElementById('layout-toggle').click());
 await waitFor(()=>document.getElementById('layout').open && !document.querySelector('[data-column].selected'));
 await run(()=>document.getElementById('layout-toggle').click());
 await waitFor(()=>!document.getElementById('layout').open);
 await run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await new Promise(resolve=>setTimeout(resolve,300));
 const dir=path.resolve('smoke-output');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,`dashboard-${process.platform}-${process.arch}.png`),(await window.webContents.capturePage()).toPNG());
 window.setBounds({width:540,height:960});
 await new Promise(resolve=>setTimeout(resolve,250));
 const portrait=await run(()=>{
  const viewport=document.getElementById('servers');
  const copy=viewport.querySelector('.column').cloneNode(true);
  viewport.append(copy); viewport.append(copy.cloneNode(true));
  const max=viewport.scrollWidth-viewport.clientWidth;
  viewport.scrollLeft=max;
  return {max,left:viewport.scrollLeft,bodyOverflow:document.body.scrollWidth>innerWidth,full:!!document.getElementById('fullscreen')};
 });
 assert.ok(portrait.max>0);assert.ok(portrait.left>0);assert.equal(portrait.bodyOverflow,false);assert.equal(portrait.full,true);
 console.log('PORTRAIT_SCROLL_PASS',portrait);
 const portraitDisplay=require('electron').screen.getAllDisplays().find(d=>d.bounds.height>d.bounds.width);
 if(portraitDisplay) {
  window.setBounds({...portraitDisplay.workArea,width:Math.min(900,portraitDisplay.workArea.width),height:900});
  await new Promise(resolve=>setTimeout(resolve,300));
  window.setFullScreen(true);
  for(let i=0;i<60 && !window.isFullScreen();i++)await new Promise(resolve=>setTimeout(resolve,100));
  await new Promise(resolve=>setTimeout(resolve,1200));
  assert.ok(window.isFullScreen());
  const actual=require('electron').screen.getDisplayMatching(window.getBounds());
  assert.equal(actual.id,portraitDisplay.id);
  console.log('PHYSICAL_PORTRAIT_FULLSCREEN_PASS',window.getBounds());
  window.setFullScreen(false);
 }
 assert.deepEqual(errors,[]);
};
