'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('novelAPI', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  usageRecord: (entry) => ipcRenderer.invoke('usage:record', entry),
  usageSummary: () => ipcRenderer.invoke('usage:summary'),
  usageClear: () => ipcRenderer.invoke('usage:clear'),
  usageExportCsv: () => ipcRenderer.invoke('usage:exportCsv'),
  pickWorkspace: () => ipcRenderer.invoke('config:pickWorkspace'),
  testConnection: (payload) => ipcRenderer.invoke('config:test', payload),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  createProject: (payload) => ipcRenderer.invoke('project:create', payload),
  loadProject: (id) => ipcRenderer.invoke('project:load', id),
  saveProject: (payload) => ipcRenderer.invoke('project:save', payload),
  saveProjectSync: (payload) => ipcRenderer.sendSync('project:save-sync', payload),
  deleteProject: (id) => ipcRenderer.invoke('project:delete', id),
  exportBook: (payload) => ipcRenderer.invoke('project:export', payload),
  exportBackup: (id) => ipcRenderer.invoke('project:exportBackup', id),
  importBackup: () => ipcRenderer.invoke('project:importBackup'),
  importNovel: () => ipcRenderer.invoke('project:importNovel'),
  exportScript: (payload) => ipcRenderer.invoke('project:exportScript', payload),
  importScriptChapters: () => ipcRenderer.invoke('script:importChapters'),
  revealProject: (id) => ipcRenderer.invoke('project:reveal', id),
  projectBackups: (id) => ipcRenderer.invoke('project:backups', id),
  projectRestoreBackup: (payload) => ipcRenderer.invoke('project:restoreBackup', payload),
  revealWorkspace: () => ipcRenderer.invoke('workspace:reveal'),
  libraryList: () => ipcRenderer.invoke('library:list'),
  libraryImport: () => ipcRenderer.invoke('library:import'),
  libraryLoad: (id) => ipcRenderer.invoke('library:load', id),
  libraryReadChapter: (id, number) => ipcRenderer.invoke('library:readChapter', { id, number }),
  libraryGetStyleSample: (id) => ipcRenderer.invoke('library:getStyleSample', { id }),
  libraryListStyles: () => ipcRenderer.invoke('library:listStyles'),
  librarySaveAnalysis: (id, analysis) => ipcRenderer.invoke('library:saveAnalysis', { id, analysis }),
  librarySaveAnalysisSync: (id, analysis) => ipcRenderer.sendSync('library:save-analysis-sync', { id, analysis }),
  libraryUpdateMeta: (payload) => ipcRenderer.invoke('library:updateMeta', payload),
  libraryDelete: (id) => ipcRenderer.invoke('library:delete', id),
  libraryReveal: (id) => ipcRenderer.invoke('library:reveal', id),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  aiChat: (payload) => ipcRenderer.invoke('ai:chat', payload),
  aiAbort: (streamId) => ipcRenderer.send('ai:abort', streamId),
  onAiDelta: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('ai:delta', handler);
    return () => ipcRenderer.removeListener('ai:delta', handler);
  },
});
