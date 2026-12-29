const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v,n=0) => Number.isFinite(v) ? v.toFixed(n) : '—';
const clamp = v => Math.min(100,Math.max(0,v || 0));
const gib = v => num(Number.isFinite(v) ? v/1073741824 : null,1);
const utilizationColor = percent => Number.isFinite(percent) ? `hsl(${120-clamp(percent)*1.2} 75% 48%)` : '#697484';
const bar = (v,blue=false,color) => `<div class="bar ${blue?'blue':''}"><i style="width:${clamp(v)}%${color?';background:'+color:''}"></i></div>`;
let state, selectedColumn = null, selectedMember = null, draft = null, layoutSignature = '', busy = false, notice = '';
const expanded = new Set();
const storageEnergyDuration = 5000;
const resourceItemSelector = '[data-storage-volume], [data-gpu-sector]';
const ringPanelSelector = '.storage-ring-panel, .gpu-ring-panel';
document.body.style.setProperty('--storage-energy-duration', `${storageEnergyDuration}ms`);
let connectionID=null, connecting=false;
function serverLabel(id) {
 const p=state?.config.passwordConnections?.[id];
 return p?`${p.username}@${p.address.includes(':')?'['+p.address+']':p.address}:${p.port}`:id;
}
function openConnection(id=null) {
 connectionID=id; const p=state.config.passwordConnections[id];
 $('connection-title').textContent=p?'修改连接':'账号密码连接';
 $('connection-address').value=p?.address||'';$('connection-port').value=String(p?.port||22);
 $('connection-user').value=p?.username||'';$('connection-password').value='';
 $('connection-remember').checked=state.canRememberPassword && (p?p.remember:false);
 $('connection-remember').disabled=!state.canRememberPassword;
 $('connection-storage').textContent=state.canRememberPassword?'默认仅用于本次运行；勾选后使用系统安全存储，系统可能请求授权。':'系统安全存储不可用：密码仅在本次运行中保留，退出后需重新输入。';
 $('connection-error').textContent='';$('connection-save').textContent=p?'连接并保存':'连接并添加';
 $('connection').showModal();
}
async function action(command) {
  const result = await window.monitor.action(command);
  if (!result.ok) { notice = result.error; $('message').textContent = notice; }
  else { notice = ''; }
  return result.ok;
}
function chart(history=[]) {
  if(history.length<2) return '<div class="chart empty">正在积累趋势数据…</div>';
  const paths = ['cpu','gpu'].map((key,j)=> {
    let d='', connected=false;
    history.forEach((p,i)=> { if(!Number.isFinite(p[key])) { connected=false; return; }
      d += `${connected?'L':'M'}${i*500/(history.length-1)},${60-clamp(p[key])*.54} `; connected=true;
    });
    return `<path d="${d}" fill="none" stroke="${j?'#6cafff':'#5ee3b2'}" stroke-width="2"/>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 500 64" preserveAspectRatio="none" role="img" aria-label="CPU 和 GPU 趋势">${paths}</svg>`;
}
function recentTrend(server) {
  const key = `trend:${server.alias}`;
  return `<details class="recent-trend" data-details="${esc(key)}"${expanded.has(key) ? ' open' : ''}>
    <summary>近期趋势</summary>
    <div class="tiny trend-legend">CPU 绿 / GPU 均值 蓝</div>
    ${chart(server.history)}
  </details>`;
}
function storageSection(server, display) {
  const key = `storage:${server.alias}`;
  const volumes = server.storage ?? [];
  const message = server.storage == null || volumes.length
    ? '存储容量暂不可用' : '暂无可显示的本地存储卷';
  const unavailable = volumes.length
    ? `<ul class="tiny storage-unavailable">${volumes.map(volume => `<li>${esc(volume.mount)}</li>`).join('')}</ul>` : '';
  return `<details class="storage" data-details="${esc(key)}"${expanded.has(key) ? ' open' : ''}>
    <summary>存储</summary>
    ${display || `<p class="tiny">${message}</p>${unavailable}`}
  </details>`;
}
function systemMemoryBar(server) {
  const usage = Number.isFinite(server.memory_percent) ? `${num(server.memory_percent, 1)}%` : '—';
  const total = Number.isFinite(server.memory_total) ? `${gib(server.memory_total).replace(/\.0$/, '')} GiB` : '—';
  const amounts = Number.isFinite(server.memory_used) && Number.isFinite(server.memory_total)
    ? ` · ${gib(server.memory_used)} / ${total}` : ` · 总容量 ${total}`;
  const label = `整机内存使用率 · ${usage}${amounts}`;
  return `<div class="system-memory" role="img" aria-label="${esc(label)}" title="${esc(label)}">
    <span class="system-memory-label"><span>内存 <span class="system-memory-total">${total}</span></span><strong>${usage}</strong></span>
    ${bar(server.memory_percent,true)}
  </div>`;
}
function cores(server, minimal) {
  const memory = minimal ? systemMemoryBar(server) : '';
  if (!server.cpu_cores?.length) {
    return minimal ? `<div class="section-label core-header"><div class="core-controls">${memory}</div></div>` : '';
  }
  const k=state.config.coreGrouping[server.alias]||1, groups=utils.groupCores(server.cpu_cores,k);
  const title = `<span>CPU 核心占用 · ${server.cpu_cores.length} 个逻辑核心${state.config.coreIDRadix===16?' · HEX':''}</span>`;
  const selector = `<select data-core="${esc(server.alias)}" aria-label="${esc(server.alias)} 核心显示粒度">${[1,2,4,8,16].map(n=>`<option value="${n}" ${n===k?'selected':''}>${n===1?'单个逻辑核心':n+' 核心合并'}</option>`).join('')}</select>`;
  const header = minimal
    ? `<div class="section-label core-header">${title}<div class="core-controls">${memory}${selector}</div></div>`
    : `<div class="section-label">${title}${selector}</div>`;
  return `${header}<div class="cores"><div class="core-grid">${groups.map(g=>`<div class="core" role="img" aria-label="逻辑核心（十进制） ${esc(g.ids.join(', '))} · ${num(g.percent,1)}%" title="逻辑核心（十进制） ${esc(g.ids.join(', '))} · ${num(g.percent,1)}%"><i class="lamp" style="--lamp:${utilizationColor(g.percent)}"></i><span class="core-id">${esc(utils.coreLabel(g.ids,state.config.coreIDRadix))}</span><small>${num(g.percent)}%</small></div>`).join('')}</div><div class="core-notes">${groups.length} 盏灯 · 每灯最多 ${k} 个逻辑核心 · 0% 绿 → 50% 黄 → 100% 红 · 缺失采样灰色</div></div>`;
}
function usagePercent(g) {
  return Number.isFinite(g.total) && g.total > 0 && Number.isFinite(g.used) ? g.used / g.total * 100 : null;
}
function gpuTelemetryTitle(g, memory) {
  const usageLabel = Number.isFinite(g.util) ? num(g.util, 1) + '%' : '未知';
  const memoryLabel = memory === null ? '未知' : `${num(memory, 1)}% · ${num(g.used / 1024, 1)} / ${num(g.total / 1024, 1)} GiB`;
  return `#${g.index} · GPU 利用率 ${usageLabel} · 显存占用 ${memoryLabel}`;
}
function gpu(g) {
  const memory = usagePercent(g);
  const telemetry = `<div class="gpu-grid"><div><span class="tiny">GPU 利用率</span><div class="value">${num(g.util)}%</div>${bar(g.util,false,utilizationColor(g.util))}</div><div><span class="tiny">显存占用</span><div class="value">${num(memory,1)}%</div>${bar(memory,true)}</div></div>`;
  return `<div class="gpu"><div class="gpu-title" title="${esc(g.members.map(m=>'#'+m.index+' '+m.name).join('\n'))}${g.members.length>1?'\n利用率为平均值，显存为总量占比；温度为最高值，功耗为合计。':''}"><strong class="gpu-name">#${esc(g.index)} ${esc(utils.shortName(g.name))}${g.members.length>1?' · '+g.members.length+' 卡':''}</strong><strong class="gpu-total">${num(Number.isFinite(g.total)?g.total/1024:null,1)} GiB</strong></div>${telemetry}<span class="tiny gpu-thermal">${g.members.length>1?'最高 ':''}${num(g.temp)}°C · ${g.members.length>1?'合计 ':''}${num(g.power)} W</span></div>`;
}
function gpuIndicator(g) {
  const memory = usagePercent(g);
  const label = gpuTelemetryTitle(g, memory);
  const display = `<div class="gpu-lamp-pair">
    <i class="utilization-lamp" style="--lamp:${utilizationColor(g.util)}"></i>
    <i class="memory-lamp${memory === null ? ' unavailable' : ''}" style="--fill:${clamp(memory)}%"></i>
  </div>`;
  return `<div class="gpu-lights" role="img" aria-label="${esc(label)}" title="${esc(label)}">
    <span class="gpu-index">#${esc(g.index)}</span>
    ${display}
  </div>`;
}
function gpuSection(server, minimal) {
  const gpus = server.gpus || [];
  const grouping = state.config.gpuGrouping[server.alias] || 1;
  const groups = utils.groupGPUs(gpus, minimal ? 1 : grouping);
  const heading = [`GPU · ${gpus.length} 张显卡`];
  let gpuDetails = '';
  if (minimal && gpus.length) {
    const models = gpus.map(g => utils.shortName(g.name)?.replace(/^(RTX|GTX) (?=\d)/, '$1'));
    const modelSet = new Set(models.filter(Boolean));
    const capacities = gpus.map(g => Number.isFinite(g.total) && g.total > 0 ? Number((g.total / 1024).toFixed(1)) : null);
    const capacitySet = new Set(capacities.filter(v => v !== null));
    heading.push(modelSet.size > 1 ? '混合型号' : models.every(Boolean) ? models[0] : '型号未知');
    heading.push(capacitySet.size > 1 ? '混合容量' : capacities.includes(null) ? '容量未知' : `${capacities[0]} GiB`);
    gpuDetails = gpus.map((g, i) => `#${g.index} ${models[i] || '型号未知'} · ${capacities[i] === null ? '容量未知' : capacities[i] + ' GiB'}`).join('\n');
  }
  const selector = minimal ? '' : `<select data-gpu="${esc(server.alias)}" aria-label="${esc(server.alias)} GPU 显示粒度">${[1,2,4,8].map(n=>`<option value="${n}" ${n===grouping?'selected':''}>${n===1?'单卡':n+' 卡合并'}</option>`).join('')}</select>`;
  const grid = minimal ? 'gpu-light-grid' : 'gpus';
  const warning = server.gpu_error ? `<div class="error">${esc(server.gpu_error)}</div>` : '';
  const display = minimal && state.config.gpuDisplayStyle === 'ring' && groups.length
    ? gpuSharedRing(server.alias, groups)
    : `<div class="${grid}"${groups.length ? '' : ' hidden'}>${groups.map(minimal ? gpuIndicator : gpu).join('')}</div>`;
  return `<div class="section-label"><span class="gpu-section-title" title="${esc(gpuDetails)}">${esc(heading.join(' · '))}</span>${selector}</div>${warning}${display}`;
}
function userJobs(s) {
  const rows=utils.summarizeJobs(s.processes||[],s.gpus||[]);
  return `<div class="table-scroll"><table class="user-jobs"><thead><tr><th>用户</th><th>GPU</th><th>显存合计 MiB</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.user)}</td><td>${esc(r.gpuLabel)}</td><td>${r.memory===null?'未知（数据不全）':num(r.memory)}</td></tr>`).join('')||'<tr><td colspan="3">暂无可见计算进程</td></tr>'}</tbody></table></div>`;
}
function systemMetrics(s) {
  return `<div class="metrics"><div><span class="muted">CPU 使用率</span><div class="value">${num(s.cpu_percent,1)}%</div>${bar(s.cpu_percent)}<span class="tiny">${esc(s.cpu_count)} 逻辑核心 · 负载 ${num(s.load?.[0],2)}</span></div><div><span class="muted">内存使用率</span><div class="value">${num(s.memory_percent,1)}%</div>${bar(s.memory_percent,true)}<span class="tiny">${gib(s.memory_used)} / ${gib(s.memory_total)} GiB</span></div></div>`;
}
function serverResources(server, minimal) {
  const gpu = gpuSection(server, minimal);
  if (!minimal) return gpu + storageSection(server, storageTanks(server.storage ?? []));
  const storage = storageRing(server);
  if (!storage) return gpu + storageSection(server, storage);
  if (!server.gpus?.length) return gpu + storage;
  return `<div class="minimal-resource-pair"><section class="minimal-gpu-panel" aria-label="GPU">${gpu}</section>${storage}</div>`;
}
function serverHTML(s) {
  const minimal = state.config.serverPanelTheme === 'minimal';
  return `<div class="top"><div><div class="server-heading"><h2>${esc(serverLabel(s.alias))}</h2><button class="server-more" data-more="${esc(s.alias)}" aria-label="${esc(serverLabel(s.alias))} 更多操作" aria-haspopup="menu" title="服务器更多操作">⋯</button></div><span class="tiny">${esc(s.hostname||'等待采集')}</span></div><div><span class="status">${s.monitoringPaused?'Ⅱ 已暂停':s.status==='online'?'● 在线':s.status==='offline'?'● 连接中断':'◌ 连接中'}</span></div></div>${s.error?`<div class="error">数据已过期 / 暂不可用\n${esc(s.error)}</div>`:''}${s.cpu_percent==null?'<div class="empty">等待 SSH 采集。首次连接请查看“连接帮助”。</div>':`${minimal ? '' : systemMetrics(s)}${cores(s,minimal)}${serverResources(s,minimal)}${recentTrend(s)}<details data-details="${esc(s.alias)}" ${expanded.has(s.alias)?'open':''}><summary>GPU 计算进程 · ${(s.processes||[]).length}</summary>${state.config.serverPanelTheme!=='detailed'?userJobs(s):`<div class="table-scroll"><table><thead><tr><th>GPU</th><th>PID</th><th>用户</th><th>进程</th><th>显存 MiB</th></tr></thead><tbody>${(s.processes||[]).map(p=>`<tr><td>${esc(s.gpus.find(g=>g.uuid===p.uuid)?.index??'—')}</td><td>${esc(p.pid)}</td><td>${esc(p.user||'未知')}</td><td class="name" title="${esc(p.name)}">${esc(String(p.name).split(/[\\/]/).at(-1))}</td><td>${num(p.memory)}</td></tr>`).join('')||'<tr><td colspan="5">暂无可见计算进程</td></tr>'}</tbody></table></div>`}</details><div class="foot">最后成功采集 ${s.updated?new Date(s.updated).toLocaleTimeString():'—'}</div>`}`;
}
function selection() {
  for (const [key, selected] of [['column', selectedColumn], ['member', selectedMember]]) {
    for (const item of document.querySelectorAll(`[data-${key}]`)) {
      const active = item.dataset[key] === selected;
      item.classList.toggle('selected',active);
      item.setAttribute('aria-pressed',String(active));
    }
  }
}
// Reconcile only changed cards. Keep live indicators, selections and animation timelines.
const lastMarkup = new WeakMap();
function syncNode(node, next) {
  if (node.nodeType !== next.nodeType || node.nodeName !== next.nodeName ||
      node.namespaceURI !== next.namespaceURI ||
      (node.nodeType === 1 && ['data-gpu-sector','data-storage-volume','data-details']
        .some(key => node.getAttribute(key) !== next.getAttribute(key)))) {
    node.replaceWith(next);
    return;
  }
  if (node.nodeType !== 1) {
    if (node.nodeValue !== next.nodeValue) node.nodeValue = next.nodeValue;
    return;
  }
  for (let i=node.attributes.length-1;i>=0;i--) {
    const name=node.attributes[i].name;
    if (!next.hasAttribute(name)) node.removeAttribute(name);
  }
  for (const {name,value} of next.attributes) {
    if (node.getAttribute(name)!==value) node.setAttribute(name,value);
  }
  const selected = next.tagName==='SELECT' ? next.value : null;
  syncChildren(node,next);
  if (selected!==null && node.value!==selected) node.value=selected;
}
function syncChildren(parent, source) {
  let current=parent.firstChild;
  for (let child=source.firstChild;child;) {
    const following=child.nextSibling;
    if (!current) parent.append(child);
    else {
      const sibling=current.nextSibling;
      if (!current.isEqualNode(child)) syncNode(current,child);
      current=sibling;
    }
    child=following;
  }
  while (current) { const sibling=current.nextSibling; current.remove(); current=sibling; }
}
function render(snapshot) {
  const activeSummary = document.activeElement.closest('details[data-details] > summary');
  const activeDetails = activeSummary?.parentElement.dataset.details;
  const activeResourceItem = document.activeElement.closest(resourceItemSelector);
  const activeResourceServer = activeResourceItem?.closest('.server').dataset.alias;
  const ringAttribute = activeResourceItem?.hasAttribute('data-gpu-sector') ? 'data-gpu-sector' : 'data-storage-volume';
  for (const details of $('servers').querySelectorAll('details[data-details]')) {
    if (details.open) expanded.add(details.dataset.details);
    else expanded.delete(details.dataset.details);
  }
  state=snapshot;
  const aliases = new Set(state.config.servers);
  for (const key of expanded) {
    if (!aliases.has(key) && !aliases.has(key.replace(/^(trend|storage):/,''))) expanded.delete(key);
  }
  if(!state.canRememberPassword && $('connection').open) {
    $('connection-remember').checked=false;$('connection-remember').disabled=true;
    $('connection-storage').textContent='系统安全存储不可用：密码仅在本次运行中保留，退出后需重新输入。';
  }
  const horizontal=state.config.groupOrientation==='horizontal';
  document.body.classList.toggle('horizontal-groups',horizontal);
  document.body.classList.toggle('compact',state.config.serverPanelTheme!=='detailed');
  $('minimal-gpu-style').hidden = state.config.serverPanelTheme !== 'minimal';
  document.body.classList.toggle('display-animated',state.config.displayMotion==='animated');
  $('layout-hint').textContent=horizontal?'上下滚动切换组 · 左右滚动查看组内服务器':'左右滚动切换列 · 上下滚动查看详情';
  $('order-hint').textContent=horizontal?'标牌从左到右对应各组从上到下 · ← 上移 / → 下移':'点击列标牌，再按 ← / → 调整顺序';
  $('servers').setAttribute('aria-label',horizontal?'服务器横组浏览区域':'服务器竖组浏览区域');
  document.querySelectorAll('[data-setting]').forEach(el=>{if(el!==document.activeElement)el.value=String(state.config[el.dataset.setting]);});
  document.body.classList.toggle('collapsed',state.config.overviewCollapsed);
  $('pause').textContent=state.paused?'继续采集':'暂停采集'; $('refresh').disabled=state.paused;
  const online=state.servers.filter(s=>s.status==='online'), gpus=online.flatMap(s=>s.gpus||[]);
  $('online').textContent=`${online.length}/${state.servers.length} 台在线${state.paused?' · 已暂停':''}`;
  $('count').textContent=`服务器 · ${state.servers.length} 台 · ${state.config.columns.length} 组`;
  $('version').textContent=`v${state.version}`;
  $('message').textContent=notice||state.error||(state.imported?'已导入旧版服务器与分组；新版配置独立保存。':'');
  $('summary').innerHTML=[['在线服务器',`${online.length} / ${state.servers.length}`],['在线 GPU',`${gpus.length} 张`],['可用显存合计',`${num(gpus.reduce((a,g)=>a+(Number.isFinite(g.total)&&Number.isFinite(g.used)?Math.max(0,g.total-g.used):0),0)/1024,1)} GiB`],['逻辑 CPU 核心',online.reduce((a,s)=>a+(s.cpu_count||0),0)]].map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('');
  const signature=JSON.stringify(state.config.columns);
  if(signature!==layoutSignature) {
    layoutSignature=signature;
    $('badges').innerHTML=state.config.columns.map(c=>`<div class="badge-item"><button data-column="${esc(c.id)}">${esc(c.name)} · ${c.members.length} 台</button><div class="badge-actions"><button data-edit="${esc(c.id)}" aria-label="编辑分组 ${esc(c.name)}">编辑分组</button>${c.members.length>1?`<button data-dissolve="${esc(c.id)}">解散</button>`:''}</div></div>`).join('');
    $('servers').innerHTML=state.config.columns.map(c=>`<section class="column"><h2>${esc(c.name)} · ${c.members.length} 台</h2><div class="column-members">${c.members.map(a=>`<article class="server" data-alias="${esc(a)}"></article>`).join('')}</div></section>`).join('')||'<div class="empty">添加 SSH 别名，开始监控服务器。点击右上角 ··· 可展开添加栏。</div>';
    if(!state.config.columns.some(c=>c.id===selectedColumn)) selectedColumn=null;
    selection();
  }
  document.querySelectorAll('.server').forEach(el=> {
    const s=state.servers.find(s=>s.alias===el.dataset.alias);
    if(!s || (el.contains(document.activeElement) && document.activeElement.tagName === "SELECT")) return;
    el.classList.toggle('offline',s.status==='offline');
    const html=serverHTML(s);
    if (lastMarkup.get(el)!==html) {
      if (!lastMarkup.has(el)) {
        el.style.setProperty('--indicator-phase', `${-(performance.now() % (2 * storageEnergyDuration))}ms`);
        el.innerHTML=html;
      } else {
        const template=document.createElement('template');
        template.innerHTML=html;
        syncChildren(el,template.content);
      }
      lastMarkup.set(el,html);
      if (activeResourceItem && !activeResourceItem.isConnected && el.dataset.alias === activeResourceServer) {
        el.querySelector(`[${ringAttribute}="${CSS.escape(activeResourceItem.getAttribute(ringAttribute))}"]`)?.focus({preventScroll:true});
      }
      el.querySelectorAll(ringPanelSelector).forEach(updateRingTooltip);
    }
  });
  if (activeDetails && !activeSummary.isConnected) {
    $('servers').querySelector(`details[data-details="${CSS.escape(activeDetails)}"] > summary`)?.focus({preventScroll:true});
  }
}
function updateRingTooltip(panel) {
  const indicator = ':is(' + resourceItemSelector + ')';
  const item = panel.querySelector(indicator+':hover') || panel.querySelector(indicator+':focus');
  const tooltip = panel.querySelector('[role="tooltip"]');
  tooltip.hidden = !item;
  if (item) tooltip.textContent = item.getAttribute('aria-label');
}
for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
  $('servers').addEventListener(event, ({target, relatedTarget}) => {
    const sector = target.closest(resourceItemSelector);
    if (!sector || sector.contains(relatedTarget)) return;
    const panel = sector.closest(ringPanelSelector);
    if (panel) queueMicrotask(() => updateRingTooltip(panel));
  });
}
function copyStorageVolume(sector, append) {
  return action({type:'storage-copy', alias:sector.closest('.server').dataset.alias,
    mount:sector.dataset.storageVolume, append});
}
$('servers').addEventListener('click', event => {
  const sector = event.target.closest(resourceItemSelector);
  if (!sector || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return;
  sector.focus({preventScroll:true});
  if (sector.hasAttribute('data-storage-volume')) copyStorageVolume(sector, event.shiftKey);
});
$('servers').addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || !['Enter', ' '].includes(event.key)) return;
  const sector = event.target.closest('[data-storage-volume]');
  if (!sector) return;
  event.preventDefault();
  copyStorageVolume(sector, event.shiftKey);
});
function renderMembers() {
  $('members').innerHTML=draft.members.map(m=>`<button type="button" data-member="${esc(m)}">${esc(serverLabel(m))}</button>`).join('');
  $('save').disabled=!draft.members.length;selection();
}
function edit(id) {
  const c=state.config.columns.find(c=>c.id===id);
  draft={id:c?.id,name:c?.name||'新分组',members:[...(c?.members||[])]};selectedMember=null;
  $('editor-title').textContent=c?'编辑服务器分组':'创建服务器分组';
  $('group-name').value=draft.name;
  $('choices').innerHTML=state.config.servers.map(a=>`<label><input type="checkbox" data-choice="${esc(a)}" ${draft.members.includes(a)?'checked':''}>${esc(serverLabel(a))}</label>`).join('');
  $('editor-error').textContent='';renderMembers();$('editor').showModal();
}
$('password-toggle').onclick=()=>openConnection();
$('connection-cancel').onclick=()=>$('connection').close();
$('connection').addEventListener('cancel',event=>{if(connecting)event.preventDefault();});
$('connection').addEventListener('close',()=>{if(!$('connection').open){$('connection-password').value='';connectionID=null;}});
$('connection-form').onsubmit=async event=>{
 event.preventDefault();if(connecting)return;connecting=true;
 const command={type:'connect',id:connectionID,address:$('connection-address').value,port:$('connection-port').value,username:$('connection-user').value,password:$('connection-password').value,remember:$('connection-remember').checked};
 $('connection-error').textContent='正在验证登录和采集…';
 document.querySelectorAll('#connection input').forEach(e=>e.disabled=true);
 $('connection-save').disabled=true;$('connection-cancel').disabled=true;
 let result;
 try{result=await window.monitor.action(command);}catch{result={ok:false,error:'连接请求失败，请重试'};}
 finally{command.password='';connecting=false;document.querySelectorAll('#connection input').forEach(e=>e.disabled=false);$('connection-remember').disabled=!state.canRememberPassword;$('connection-save').disabled=false;$('connection-cancel').disabled=false;}
 if(result.ok){$('connection-password').value='';$('connection').close();}
 else $('connection-error').textContent=result.error;
};
$('add').onsubmit=async e=>{e.preventDefault();if(await action({type:'add',alias:$('alias').value})) $('alias').value='';};
$('pause').onclick=()=>action({type:'pause'});$('refresh').onclick=()=>action({type:'refresh'});
$('overview').onclick=()=>action({type:'overview',collapsed:!state.config.overviewCollapsed});
$('layout').addEventListener('toggle',()=>{
  if (!$('layout').open) { selectedColumn=null; selection(); }
});
$('settings-toggle').onclick=()=>$('settings').showModal();$('settings-close').onclick=()=>$('settings').close();
$('help-toggle').onclick=()=>$('help').showModal();$('help-close').onclick=()=>$('help').close();
$('create').onclick=()=>edit(null);$('cancel').onclick=()=>$('editor').close();
$('editor').onclose=()=>{if(!$('editor').open){draft=null;selectedMember=null;}};
$('edit-form').onsubmit=async e=>{
  e.preventDefault(); if(busy)return;busy=true;
  const result=await window.monitor.action({type:'edit',id:draft.id,name:$('group-name').value,members:draft.members});
  busy=false;if(result.ok)$('editor').close();else $('editor-error').textContent=result.error;
};
$('choices').onchange=e=>{
  const a=e.target.dataset.choice;if(!a)return;
  if(e.target.checked)draft.members.push(a);else draft.members=draft.members.filter(m=>m!==a);
  renderMembers();
};
document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  if(!e.target.closest('[data-column]'))selectedColumn=null;
  if(!e.target.closest('[data-member]'))selectedMember=null;
  selection();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.column){selectedColumn=b.dataset.column;b.focus();selection();}
  if(b.dataset.member){selectedMember=b.dataset.member;b.focus();selection();}
  if(b.dataset.edit)edit(b.dataset.edit);
  if(b.dataset.dissolve)action({type:'dissolve',id:b.dataset.dissolve});
  if(b.dataset.connection)openConnection(b.dataset.connection);
  if(b.dataset.ssh)openSSH(b.dataset.ssh);
  if(b.dataset.more)openServerMenu(b.dataset.more,b);
  if(b.dataset.remove)action({type:'remove',alias:b.dataset.remove});
});
document.addEventListener('change',e=>{if(e.target.dataset.setting){const key=e.target.dataset.setting;const value=key==='coreIDRadix'?Number(e.target.value):e.target.value;e.target.blur();action({type:'display',key,value});}if(e.target.dataset.gpu){e.target.blur();action({type:'gpuSize',alias:e.target.dataset.gpu,size:Number(e.target.value)});}if(e.target.dataset.core){e.target.blur();action({type:'coreSize',alias:e.target.dataset.core,size:Number(e.target.value)});}});
document.addEventListener('keydown',async e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.target.matches?.('input, textarea, select, [contenteditable=true]'))return;
  if(draft && selectedMember && ['ArrowUp','ArrowDown'].includes(e.key)) {
    e.preventDefault();const i=draft.members.indexOf(selectedMember),j=i+(e.key==='ArrowUp'?-1:1);
    if(i>=0 && j>=0 && j<draft.members.length){[draft.members[i],draft.members[j]]=[draft.members[j],draft.members[i]];renderMembers();document.querySelector('[data-member].selected')?.focus();}
  } else if(!draft && !$('help').open && !$('settings').open && !$('connection').open && selectedColumn && $('layout').open && ['ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault();if(busy)return;busy=true;
    await action({type:'move',id:selectedColumn,step:e.key==='ArrowLeft'?-1:1});busy=false;
    document.querySelector('[data-column].selected')?.focus();
    document.querySelector('[data-column].selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
});
let dirty=true, reading=false, frame=0, actionRevision=0;
function scheduleRender() {
  dirty=true;
  if (document.hidden || frame || reading) return;
  frame=requestAnimationFrame(async () => {
    frame=0;
    if (document.hidden) return;
    reading=true;
    dirty=false;
    try {
      const revision=actionRevision;
      const latest=await window.monitor.state();
      if (!document.hidden && revision===actionRevision) {
        const first = !state;
        render(latest);
        if (first) window.monitor.ready();
      }
    } catch(e) { $('message').textContent=e.message; }
    finally {
      reading=false;
      if (dirty) scheduleRender();
    }
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(frame); frame=0; }
  else scheduleRender();
});
window.monitor.onAction(next=>{
  actionRevision++;
  if (!document.hidden) render(next);
});
window.monitor.subscribe(scheduleRender);
scheduleRender();

let sshEditing = null, sshSaving = false, sshBackup = null;
async function openSSH(alias) {
 const result = await window.monitor.action({type:'ssh-read',alias});
 if(!result.ok) { notice=result.error; render(state); return; }
 sshEditing=result.connection; sshBackup=null;
 $('ssh-title').textContent='修改连接信息 · '+alias;
 $('ssh-address').value=sshEditing.address;
 $('ssh-port').value=sshEditing.port;
 $('ssh-user').value=sshEditing.username;
 $('ssh-status').textContent=''; $('ssh-restore').hidden=true;
 $('ssh-editor').showModal();
}
$('ssh-close').onclick=()=>{if(!sshSaving)$('ssh-editor').close();};
$('ssh-editor').addEventListener('cancel',e=>{if(sshSaving)e.preventDefault();});
async function updateSSH(restore=false) {
 if(sshSaving)return;
 sshSaving=true;
 document.querySelectorAll('#ssh-editor input, #ssh-editor button').forEach(e=>e.disabled=true);
 $('ssh-status').textContent='正在保存并验证连接…';
 try {
  const result=await window.monitor.action(restore?{type:'ssh-restore',alias:sshEditing.alias,...sshBackup}:{type:'ssh-save',...sshEditing,address:$('ssh-address').value,port:$('ssh-port').value,username:$('ssh-user').value});
  if(!result.ok)throw Error(result.error);
  if(result.backup)sshBackup={backup:result.backup,revision:result.revision};
  $('ssh-status').textContent=result.verified?'配置已保存，资源采集成功。':'配置已保存，连接验证失败：'+result.error;
  $('ssh-restore').hidden=restore || !sshBackup;
  const current=await window.monitor.action({type:'ssh-read',alias:sshEditing.alias});
  if(current.ok)sshEditing=current.connection;
 } catch(e) { $('ssh-status').textContent=e.message; }
 finally {sshSaving=false;document.querySelectorAll('#ssh-editor input, #ssh-editor button').forEach(e=>e.disabled=false);}
}
$('ssh-form').onsubmit=e=>{e.preventDefault();updateSSH();};
$('ssh-restore').onclick=()=>updateSSH(true);

$('fullscreen').onclick=()=>window.monitor.action({type:'fullscreen'});
$('browse-left').onclick=()=>$('servers').scrollBy({left:-Math.max(440,$('servers').clientWidth*0.8),behavior:'smooth'});
$('browse-right').onclick=()=>$('servers').scrollBy({left:Math.max(440,$('servers').clientWidth*0.8),behavior:'smooth'});

let menuAlias=null;
const serverMenu=$('server-menu');
function openServerMenu(alias,button) {
 menuAlias=alias;
 const server=state.servers.find(s=>s.alias===alias);
 const current=state.config.columns.find(c=>c.members.includes(alias));
 serverMenu.innerHTML=`<button role="menuitem" data-menu-action="edit">修改连接信息…</button><button role="menuitem" data-menu-action="refresh">立即刷新</button><button role="menuitem" data-menu-action="pause">${server.monitoringPaused?'恢复监控':'暂停监控'}</button><button role="menuitem" data-menu-action="copy">复制连接命令</button><label>移动到分组<select id="server-menu-group" aria-label="移动到分组">${state.config.columns.map(c=>`<option value="${esc(c.id)}" ${c.id===current?.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><button role="menuitem" class="danger" data-menu-action="remove">从监控列表移除</button>`;
 const rect=button.getBoundingClientRect();
 serverMenu.style.left=Math.max(8,Math.min(rect.left,innerWidth-240))+'px';
 serverMenu.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-300))+'px';
 serverMenu.showPopover();
 serverMenu.querySelector('button').focus();
}
serverMenu.onclick=async event=>{
 const item=event.target.closest('[data-menu-action]');if(!item)return;
 const alias=menuAlias,kind=item.dataset.menuAction;
 serverMenu.hidePopover();
 if(kind==='edit') {if(state.config.passwordConnections[alias])openConnection(alias);else openSSH(alias);return;}
 if(kind==='remove'){action({type:'remove',alias});return;}
 const result=await window.monitor.action({type:'server-'+kind,alias});
 if(!result.ok){notice=result.error;render(state);}
};
serverMenu.onchange=async event=>{
 if(event.target.id!=='server-menu-group')return;
 const result=await window.monitor.action({type:'server-group',alias:menuAlias,id:event.target.value});
 serverMenu.hidePopover();if(!result.ok){notice=result.error;render(state);}
};
serverMenu.onkeydown=event=>{
 if(!['ArrowDown','ArrowUp'].includes(event.key))return;
 event.preventDefault();const items=[...serverMenu.querySelectorAll('button,select')];
 const index=items.indexOf(document.activeElement),step=event.key==='ArrowDown'?1:-1;
 items[(index+step+items.length)%items.length].focus();
};
