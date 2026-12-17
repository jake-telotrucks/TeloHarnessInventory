/* What the pages inside the desktop app may ask of it. The main process checks who is asking. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  /* the app's own pages: Server address and the "can't reach the server" page */
  contextBridge.exposeInMainWorld('teloSettings', {
    get: () => ipcRenderer.invoke('settings-get'),
    save: server => ipcRenderer.invoke('settings-save', server),
    open: () => ipcRenderer.invoke('settings-open'),
    retry: () => ipcRenderer.invoke('retry')
  });
} else {
  /* the TELO Harness Inventory site: it can tell it is inside the app, and ask for Google sign-in in the normal browser */
  contextBridge.exposeInMainWorld('teloDesktop', {
    platform: process.platform,
    /* this app's version, so the site's Desktop app card can say whether it is the latest */
    version: ((process.argv.find(x => x.startsWith('--telo-app-version=')) || '').split('=')[1] || ''),
    googleSignIn: clientId => ipcRenderer.invoke('google-signin', clientId)
  });
}
