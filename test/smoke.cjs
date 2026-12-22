const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
module.exports=async(window,store,vault,apiUrl)=>{
 const errors=[];window.webContents.on('console-message',event=>{if(event.level === 'error')errors.push(event.message);});
 const run=fn=>window.webContents.executeJavaScript(`(${fn.toString()})()`);
 const token=fs.readFileSync(path.join(path.dirname(store.filename),'api-token'),'utf8').trim();
 async function apiSnapshot(){
  const res=await fetch(apiUrl,{headers:{Authorization:'Bearer '+token}});
  assert.equal(res.status,200);
  return res.json();
 }
 async function waitFor(fn){for(let i=0;i<200;i++){if(await run(fn))return;await new Promise(r=>setTimeout(r,50));}throw Error('UI condition timed out: '+fn);}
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
 await run(()=>{const e=document.querySelector('[data-setting="coreIDRadix"]');e.value='16';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.querySelector('[data-alias="demo-small"] .core-grid').textContent.includes('10–17'));
 await run(()=>{const e=document.querySelector('[data-setting="serverPanelTheme"]');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await waitFor(()=>document.body.classList.contains('compact') && document.querySelector('.user-jobs'));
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
 await run(()=>document.getElementById('settings-toggle').click());
 await setPanelTheme('minimal');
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
 const gpuAlignment = () => {
  const server = document.querySelector('[data-alias="demo-large"]');
  const grid = server.querySelector('.gpu-light-grid');
  const cards = Array.from(grid.children);
  const center = el => {
   const rect = el.getBoundingClientRect();
   return rect.left + rect.width / 2;
  };
  const cpu = Array.from(server.querySelectorAll('.core .lamp')).slice(0, 16).map(center);
  const gpu = cards.map(card => Array.from(card.querySelectorAll('.gpu-lamp-pair i')).map(center));
  return {
   rowSizes: Array.from(new Set(cards.map(card => card.offsetTop)), top => cards.filter(card => card.offsetTop === top).length),
   aligned: gpu.every(([left, right], i) => {
    const col = (i % 8) * 2;
    return Math.abs((left + right) / 2 - (cpu[col] + cpu[col + 1]) / 2) < 0.1;
   }),
   grouped: gpu.every(([left, right], i) => {
    const col = (i % 8) * 2;
    const outside = [cpu[col - 1], cpu[col + 2]].filter(Number.isFinite);
    const nearestCPU = Math.min(...outside.flatMap(x => [Math.abs(x - left), Math.abs(x - right)]));
    const nextGPU = i % 8 < 7 ? gpu[i + 1]?.[0] : undefined;
    return right - left < nearestCPU && (nextGPU === undefined || right - left < nextGPU - right);
   }),
   fits: grid.scrollWidth === grid.clientWidth
  };
 };
 const expectedAlignment = {rowSizes: [8, 2], aligned: true, grouped: true, fits: true};
 assert.deepEqual(await run(gpuAlignment), expectedAlignment);
 const originalBounds = window.getBounds();
 window.setContentSize(480, 700);
 await waitFor(()=>innerWidth===480);
 assert.deepEqual(await run(minimalMemory), expectedMemory);
 assert.deepEqual(await run(gpuAlignment), expectedAlignment);
 window.setBounds(originalBounds);
 await run(()=>document.getElementById('settings-toggle').click());
 await setPanelTheme('detailed');
 await waitFor(()=>!document.body.classList.contains('compact') && document.querySelector('.gpu'));
 assert.equal(await run(()=>!!document.querySelector('.metrics') && !document.querySelector('.system-memory')),true);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-large"] .gpu:nth-child(2) .bar i').style.backgroundColor),'rgb(214, 31, 31)');
 await setPanelTheme('compact');
 await waitFor(()=>document.body.classList.contains('compact') && document.querySelector('.gpu'));
 assert.equal(await run(()=>!!document.querySelector('.metrics') && !document.querySelector('.system-memory')),true);
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-large"] .gpu:nth-child(2) .bar i').style.backgroundColor),'rgb(214, 31, 31)');
 assert.equal(await run(()=>document.querySelector('[data-alias="demo-a100"] [data-gpu]').value),'8');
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
