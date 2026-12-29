'use strict';
const {app,ipcMain,powerMonitor,shell,net}=require('electron');
const {createUpdates}=require('./updates.cjs');
const {installUpdate}=require('./install-update.cjs');
const {createUsage}=require('./usage.cjs');

module.exports=function maintenance({dir,window,authorized,testing}) {
  const current=app.getVersion();
  const usage=createUsage({dir,version:current,powerMonitor});
  let installing=false, quitRequested=false;
  function guardQuit(event) {
    if (!installing) return;
    event.preventDefault();
    quitRequested=true;
  }
  app.prependListener('before-quit',guardQuit);
  window.on('close',guardQuit);
  const updates=createUpdates({
    dir,current,enabled:app.isPackaged && !testing,
    arch:process.platform==='darwin' && app.runningUnderARM64Translation ? 'arm64' : process.arch,
    request:(url,options)=>net.fetch(url,options),
    async install(file,version) {
      installing=true;
      try { return await installUpdate({file,version,app,shell,dir}); }
      finally {
        installing=false;
        if (quitRequested) setImmediate(()=>app.quit());
      }
    },
    notify(){if(!window.isDestroyed()) window.webContents.send('update-state',updates.state());}
  });
  ipcMain.handle('maintenance',async(event,command,value)=>{
    if(!authorized(event)) throw Error('非法请求');
    switch(command) {
      case 'auto': updates.auto(value);break;
      case 'check': await updates.check(true);break;
      case 'skip': updates.skip(value);break;
      case 'install': await updates.accept(value);break;
      case 'state': break;
      default: throw Error('未知操作');
    }
    return {update:updates.state(),usage:usage.state()};
  });
  usage.start();
  app.on('before-quit',event=>{if (!event.defaultPrevented) {usage.stop();updates.stop();}});
  return updates;
};
