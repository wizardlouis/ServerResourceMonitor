const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('monitor', {
  maintenance: (command,value) => ipcRenderer.invoke('maintenance',command,value),
  onUpdate: callback => ipcRenderer.on('update-state',(_event,state)=>callback(state)),
  ready: () => ipcRenderer.send('first-render'),
  state: () => ipcRenderer.invoke('state'),
  action: action => ipcRenderer.invoke('action', action),
  onAction: callback => ipcRenderer.on('action-state', (_event, state) => callback(state)),
  subscribe: callback => {
    const handler = () => callback();
    ipcRenderer.on('snapshot', handler);
    return () => ipcRenderer.removeListener('snapshot', handler);
  }
});
