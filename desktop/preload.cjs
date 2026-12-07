const { contextBridge, ipcRenderer } = require('electron');

// Explicit operations only. Never expose ipcRenderer, SQL, arbitrary paths or URLs.
contextBridge.exposeInMainWorld('barbellisticsLocal', {
  platform: process.platform,
  getUpdateStatus: () => ipcRenderer.invoke('local:updates:status'),
  checkForUpdates: () => ipcRenderer.invoke('local:updates:check'),
  downloadUpdate: () => ipcRenderer.invoke('local:updates:download'),
  setAutomaticUpdates: value => ipcRenderer.invoke('local:updates:automatic',value),
  openReleases: () => ipcRenderer.invoke('local:updates:releases'),
  onUpdateState: callback => {
    const listener=(_event,state) => callback(state);
    ipcRenderer.on('local:updates:state',listener);
    return () => ipcRenderer.removeListener('local:updates:state',listener);
  },
  getWindowState: () => ipcRenderer.invoke('local:window-state:get'),
  ready: () => ipcRenderer.invoke('local:renderer:ready'),
  onWindowState: callback => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('local:window-state', listener);
    return () => ipcRenderer.removeListener('local:window-state', listener);
  },
  onCommand: callback => {
    const listener = (_event, command) => callback(command);
    ipcRenderer.on('local:command', listener);
    return () => ipcRenderer.removeListener('local:command', listener);
  },
  getPreferences: () => ipcRenderer.invoke('local:preferences:get'),
  savePreferences: updates => ipcRenderer.invoke('local:preferences:save', updates),
  loadWorkouts: (source, options) => ipcRenderer.invoke('local:workouts:load', source, options),
  saveWorkouts: (source, workouts) => ipcRenderer.invoke('local:workouts:save', source, workouts),
  deleteWorkouts: (source, id) => ipcRenderer.invoke('local:workouts:delete', source, id),
  getStandards: () => ipcRenderer.invoke('local:standards'),
  exportBackup: () => ipcRenderer.invoke('local:backup:export'),
  saveImage: (name, bytes) => ipcRenderer.invoke('local:image:save', name, bytes),
  getBackupStatus: () => ipcRenderer.invoke('local:backup:status'),
  previewRestore: () => ipcRenderer.invoke('local:backup:preview'),
  restoreBackup: (token, mode) => ipcRenderer.invoke('local:backup:restore', token, mode),
  showBackupFolder: () => ipcRenderer.invoke('local:backup:folder'),
  getAIStatus: () => ipcRenderer.invoke('local:ai:status'),
  connectAI: (provider, input) => ipcRenderer.invoke('local:ai:connect', provider, input),
  testAI: provider => ipcRenderer.invoke('local:ai:test', provider),
  removeAI: provider => ipcRenderer.invoke('local:ai:remove', provider),
  selectAI: provider => ipcRenderer.invoke('local:ai:select', provider),
  setAINotes: value => ipcRenderer.invoke('local:ai:notes', value),
  parseWorkout: input => ipcRenderer.invoke('local:ai:parse', input),
  transcribeAudio: audio => ipcRenderer.invoke('local:ai:transcribe', audio),
  writeAINote: (kind, facts, context) => ipcRenderer.invoke('local:ai:note', kind, facts, context),
  analyzeWorkout: (facts, context) => ipcRenderer.invoke('local:ai:analyze', facts, context),
  setAINoteLimit: value => ipcRenderer.invoke('local:ai:note-limit', value),
  allowMicrophone: () => ipcRenderer.invoke('local:ai:microphone'),
  cancelAI: lane => ipcRenderer.invoke('local:ai:cancel', lane),
  openAIPage: page => ipcRenderer.invoke('local:ai:page', page),
  openGuidePage: page => ipcRenderer.invoke('local:guide:page', page),
  openMapPage: page => ipcRenderer.invoke('local:map:page', page),
  getProviderStatus: () => ipcRenderer.invoke('local:providers:status'),
  getActivityDetails: (id, kind) => ipcRenderer.invoke('local:providers:activity-details', id, kind),
  getGarminRoute: id => ipcRenderer.invoke('local:providers:garmin-route', id),
  connectProvider: (name, input) => ipcRenderer.invoke('local:providers:connect', name, input),
  prepareProviderSync: (name, mode) => ipcRenderer.invoke('local:providers:prepare', name, mode),
  commitProviderSync: (name, ticket, workouts) => ipcRenderer.invoke('local:providers:commit', name, ticket, workouts),
  removeProvider: name => ipcRenderer.invoke('local:providers:remove', name),
  cancelProvider: name => ipcRenderer.invoke('local:providers:cancel', name),
  openProviderHelp: name => ipcRenderer.invoke('local:providers:help', name),
});
