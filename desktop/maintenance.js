(()=>{
  const el=id=>document.getElementById(id);
  const modal=el('update-dialog');
  const tabs=[...document.querySelectorAll('[data-pane]')];
  let shown='', latest, installing=false;
  function append(parent,tag,text) {
    const item=document.createElement(tag);
    item.textContent=text;
    parent.append(item);
    return item;
  }
  function showNotes(update) {
    const {current,offer}=update;
    if(!offer || modal.open) return;
    shown=offer.version;
    el('version-change').textContent='v'+current+' → v'+shown;
    const list=el('release-notes');
    list.replaceChildren();
    for(const release of offer.notes) {
      append(list,'h3','v'+release.version);
      for(const line of release.text.split(/\r?\n/)) {
        if(!line.trim() || /^\|[\s|:-]+$/.test(line)) continue;
        const text=line.trim().replace(/^#+\s+/,'').replace(/\*\*|`/g,'').replace(/^- /,'• ');
        append(list,line.startsWith('#')?'b':'p',text.startsWith('|') ? text.split('|').map(x=>x.trim()).filter(Boolean).join(' · ') : text);
      }
    }
    el('install-hint').textContent=offer.ready ?
      '将下载 '+offer.format+'，校验后重启应用或打开系统安装器。更新期间采集会短暂中断。' :
      '当前没有可验证的匹配安装包，无法自动安装。';
    el('install-result').textContent=update.status.includes('缺失') ? update.status : '';
    el('install-update').disabled=!offer.ready;
    modal.showModal();
    list.scrollTop=0;
  }
  function render(update) {
    latest=update;
    el('auto-update').checked=update.auto;
    el('installed-version').textContent='v'+update.current;
    el('check-update').disabled=update.busy;
    el('update-time').textContent=update.last?'上次成功检查 '+new Date(update.last).toLocaleString('zh-CN'):'尚未完成首次检查';
    el('update-result').textContent=update.status;
    el('review-update').hidden=!update.offer;
    el('review-update').disabled=update.busy;
    if(installing) {
      el('install-result').textContent=update.status;
      el('install-update').disabled=el('defer-update').disabled=update.busy;
      installing=update.busy;
    }
    if(update.prompt && update.offer && shown!==update.offer.version && !document.querySelector('dialog[open]:not(#settings)')) showNotes(update);
  }
  function usage({totals,message}) {
    const seconds=Object.values(totals).reduce((sum,value)=>sum+value,0);
    el('usage-total').textContent=Math.floor(seconds/3600)+' 小时 '+Math.floor(seconds/60)%60+' 分 '+seconds%60+' 秒';
    if(message && message.includes('失败')) el('usage-result').textContent=message;
  }
  async function action(command,value) {
    try {
      const result=await window.monitor.maintenance(command,value);
      if(result.update) render(result.update);
      if(result.usage) usage(result.usage);
    } catch {
      installing=false;
      el(modal.open?'install-result':el('usage-options').hidden?'update-result':'usage-result').textContent='操作失败，请重试或检查文件权限。';
      el('defer-update').disabled=false;
      el('install-update').disabled=true;
    }
  }
  let ticker;
  for(const tab of tabs) tab.onclick=()=>{
    for(const item of tabs) {
      el(item.dataset.pane).hidden=item!==tab;
      item.setAttribute('aria-pressed',String(item===tab));
    }
    clearInterval(ticker);
    if(tab.dataset.pane==='usage-options') {
      el('usage-result').textContent='';
      ticker=setInterval(()=>action('state'),1000);
    }
    action('state');
  };
  el('settings').addEventListener('close',()=>{clearInterval(ticker);tabs[0].click();});
  for(const dialog of document.querySelectorAll('dialog:not(#update-dialog)')) dialog.addEventListener('close',()=>{if(latest?.prompt) render(latest);});
  el('check-update').onclick=()=>{shown='';action('check');};
  el('auto-update').onchange=e=>action('auto',e.target.checked);
  el('review-update').onclick=()=>showNotes(latest);
  el('install-update').onclick=()=>{installing=true;el('install-update').disabled=true;action('install',shown);};
  el('defer-update').onclick=()=>modal.close();
  modal.oncancel=e=>{if(installing)e.preventDefault();};
  modal.onclose=()=>action('skip',shown);
  window.monitor.onUpdate(render);
  action('state');
})();
