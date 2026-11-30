const { contextBridge, ipcRenderer } = require('electron');

// Explicit operations only. Never expose ipcRenderer, SQL, arbitrary paths or URLs.
contextBridge.exposeInMainWorld('barbellisticsLocal', {
  getPreferences: () => ipcRenderer.invoke('local:preferences:get'),
  savePreferences: updates => ipcRenderer.invoke('local:preferences:save', updates),
  loadWorkouts: (source, options) => ipcRenderer.invoke('local:workouts:load', source, options),
  saveWorkouts: (source, workouts) => ipcRenderer.invoke('local:workouts:save', source, workouts),
  deleteWorkouts: (source, id) => ipcRenderer.invoke('local:workouts:delete', source, id),
  getStandards: () => ipcRenderer.invoke('local:standards'),
  exportBackup: () => ipcRenderer.invoke('local:backup:export'),
  previewRestore: () => ipcRenderer.invoke('local:backup:preview'),
  restoreBackup: (token, mode) => ipcRenderer.invoke('local:backup:restore', token, mode),
  showBackupFolder: () => ipcRenderer.invoke('local:backup:folder'),
});
