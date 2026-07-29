/**
 * @name Creator2
 * 
 * @author ManuelPeh
 * @file preload.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {

    config: args => ipcRenderer.invoke('electron:config', args),

    getAppPath: args => ipcRenderer.invoke('app:get-path', args),
    saveSettings: args => ipcRenderer.invoke('app:save-settings', args),
    loadSettings: () => ipcRenderer.invoke('app:load-settings'),

    showAppDevtools: () => ipcRenderer.invoke('app:show-devtools'),
    showPreviewDevtools: () => ipcRenderer.invoke('preview:show-devtools'),
    hideAppDevtools: () => ipcRenderer.invoke('app:hide-devtools'),
    hidePreviewDevtools: () => ipcRenderer.invoke('preview:hide-devtools'),
    clearPreviewConsole: () => ipcRenderer.invoke('preview:clear-devtools'),
    devToolsIsOpen: () => ipcRenderer.invoke('app:devtools-is-open'),
    

    getWorkspacePath: () => ipcRenderer.invoke('workspace:get-path'),
    listProjects: () => ipcRenderer.invoke('workspace:list-projects'),
    listLocales: () => ipcRenderer.invoke('workspace:list-locales'),
    
    loadProject: args => ipcRenderer.invoke('project:load', args),
    saveProject: args => ipcRenderer.invoke('project:save', args),
    renameProject:(oldName, newName) => ipcRenderer.invoke('project:rename', oldName, newName),
    removeProject: args => ipcRenderer.invoke('project:remove', args),
    importWebsite: (url, args) => ipcRenderer.invoke('project:import-website', url, args),
    abortWebsiteDownload: () => ipcRenderer.invoke('project:abort-website-download'),

    saveFile: (name, content, dir) => ipcRenderer.invoke('file:save', name, content, dir),
    loadFile: (path, type) => ipcRenderer.invoke('file:load', path, type),
    readFile: (path, readAs) => ipcRenderer.invoke('file:read', path, readAs),
    updateFile: (name, content, dir) => ipcRenderer.invoke('file:update', name, content, dir),
    removeFile: (name, dir) => ipcRenderer.invoke('file:remove', name, dir),

    getSrcdoc: args  => ipcRenderer.invoke('preview:get-srcdoc', args),
    refreshPreview: args => ipcRenderer.invoke('preview:refresh', args),
    createPreview: args => ipcRenderer.invoke('preview:create', args),

    getMimetype: args => ipcRenderer.invoke('get-mimetype', args),
    
    showSaveDialog: args => ipcRenderer.invoke('dialog:show-save-dialog', args),
    showMessageBox: args => ipcRenderer.invoke('dialog:show-message-box', args),
    getFilePaths: args => ipcRenderer.invoke('dialog:get-file-paths', args),
    getFolderContent: (folder, recursion) => ipcRenderer.invoke('dialog:get-folder-content', folder, recursion),
    setCustomFolder: () => ipcRenderer.invoke('dialog:set-custom-folder'),
    

    transformMinify: (mode, text) => ipcRenderer.invoke('transform:minify', mode, text),
    transformBeautify: (mode, text, tool) => ipcRenderer.invoke('transform:beautify', mode, text, tool),
    transformStrip: (mode, text) => ipcRenderer.invoke('transform:strip', mode, text),
    
    setPreviewTitle: title => ipcRenderer.invoke('preview:set-title', title),
    on: (channel, listener) => ipcRenderer.on(channel, listener)
});
