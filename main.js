/**
 * @name Creator2
 *  
 * @author ManuelPeh
 * @file main.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { fork } = require("child_process");
const path = require('path');
const fs = require('fs');
const JSZip = require('jszip');
const { findMimetype } = require('./common/mimetypes');
const sizeof = require("./common/sizeof");
const { getType, getContains, jsonParse } = require("./common/helpers");

const indexPath = path.join(__dirname, 'index.html');
const previewPath = path.join(__dirname, "app", 'preview.html');
const workspacePath = path.join(process.cwd(), 'projects'); // projects folder
const localesPath = path.join(process.cwd(), 'app', 'i18n'); // i18n folder
const backupPath = path.join(process.cwd(), 'backup'); // backup folder
const settingsPath = path.join(process.cwd(), 'app', 'settings'); // backup folder
const outPath = path.join(process.cwd(), 'out');

const isDev = process.env.NODE_ENV !== 'production';
const backupFiles = true;
const isFrameless = !isDev;

let previousHtml;
let mainWindow;
let previewWindow;
let devTools;
let previewDevTools;
let zip;
let counter;
let proc;

ensureDirSync(settingsPath);
ensureDirSync(workspacePath);
ensureDirSync(localesPath);
ensureDirSync(backupPath);
ensureDirSync(outPath);

console.log("Project Home is \"" + workspacePath + "\"");

app.whenReady().then(() => {

    createMainWindow();
    createPreviewWindow();
    
    if (!fs.existsSync(path.join(settingsPath, "settings.json"))) saveSettings(null, {});

    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createMainWindow());
    app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());

    /** IPC Handlers */
    // DevTools
    ipcMain.handle('app:show-devtools', showDevtools);
    ipcMain.handle('preview:show-devtools', showPreviewDevtools);
    ipcMain.handle('app:hide-devtools', hideDevtools);
    ipcMain.handle('preview:hide-devtools', hidePreviewDevtools);
    ipcMain.handle('preview:clear-devtools', clearPreviewConsole);
    ipcMain.handle('app:devtools-is-open', devToolsIsOpen);
    // Config variables
    ipcMain.handle('electron:config', getConfig);
    ipcMain.handle('app:get-path', getAppPath);
    ipcMain.handle('app:save-settings', saveSettings);
    ipcMain.handle('app:load-settings', loadSettings);
    
    // Mimetypes
    ipcMain.handle('get-mimetype',getMimetype);
    // Dialogs
    ipcMain.handle('dialog:show-save-dialog', showSaveDialog);
    ipcMain.handle('dialog:show-message-box', showMsgBox);
    ipcMain.handle('dialog:get-file-paths', getFilePaths);
    ipcMain.handle('dialog:get-folder-content', getFolderContent);
    ipcMain.handle('dialog:set-custom-folder', setCustomFolder);
    // File handling
    ipcMain.handle('file:update', updateFile);
    ipcMain.handle('file:load', loadFile);
    ipcMain.handle('file:save', saveFile);
    ipcMain.handle('file:remove', removeFile);
    ipcMain.handle('file:read', readFile);
    // Project related
    ipcMain.handle('workspace:get-path', getWorkspacePath);
    ipcMain.handle('workspace:list-projects', listProjects);
    ipcMain.handle('workspace:list-locales', listLocales);
    ipcMain.handle('project:load', loadProject);
    ipcMain.handle('project:save', saveProject);
    ipcMain.handle('project:remove', removeProject);
    ipcMain.handle('project:rename', renameProject);
    ipcMain.handle('preview:refresh', refreshPreview);
    ipcMain.handle('preview:create', createPreview);
    // Text transforms
    ipcMain.handle('transform:minify', minifier);
    ipcMain.handle('transform:beautify', beautifier);
    ipcMain.handle('transform:strip', strip);
    ipcMain.handle('preview:set-title', setPreviewTitle);

    ipcMain.handle('preview:get-srcdoc', getSrcdoc);
    ipcMain.handle('project:import-website', importWebsite);
    ipcMain.handle('project:abort-website-download', abortWebsiteDownload);
});

function createMainWindow() {
    mainWindow = new BrowserWindow({
        x: 0,
        y: 0,
        width: 960,
        height: 1050,
        frame: !isFrameless,
        show: false,
        backgroundColor: '#114',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: false
        }
    });
    
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'bottom' });
    else mainWindow.setMenu(null);
    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.loadFile(indexPath);
}

function createPreviewWindow() {
    previewWindow = new BrowserWindow({
        x: 960,
        y: 0,
        width: 960,
        height: 1050,
        frame: !isFrameless,
        show: false,
        backgroundColor: '#114',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: false,
            sandbox: true
        }
    });
    if (isDev) previewWindow.webContents.openDevTools({ mode: 'bottom' });
    else previewWindow.setMenu(null);
    previewWindow.once('ready-to-show', () => previewWindow.show());
    previewWindow.loadFile(previewPath);
}

function ensureDirSync(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function getAppPathSync(dir) {
    return { workspacePath, localesPath, outPath, backupPath, settingsPath }[dir] || dir;
}

async function getAppPath(_, dir) {
    return { workspacePath, localesPath, outPath, backupPath, settingsPath }[dir] || dir;
}


function setPreviewTitle(_, title) {
    previewWindow.webContents.send("set-window-title", title);
}

function getMimetype(_, args) {
    return findMimetype(args);
}

function backupFile(filename, fromDir, toDir) {
    try {
        if (!fromDir || fromDir.toLowerCase() === "workspacepath") fromDir = workspacePath;
        if (!toDir || toDir.toLowerCase() === "backuppath") toDir = backupPath;
        const dot = filename.lastIndexOf(".");
        const name = filename.substring(0, dot);
        const ending = filename.substring(dot + 1);
        const backupFilename = `${name}_${new Date().toISOString().replace("T", "_").replace(/:/g, "-").split(".")[0]}.${ending}`;
        try {
            fs.renameSync(path.join(fromDir, filename), path.join(toDir, backupFilename));
            return { backup: true, backupName: backupFilename, ok: true };
        } catch (err) {
            return { error: err }; 
        }
    } catch (err) {
        return { error: err };
    }
}

function renameFile(oldFilename, newFilename, dir) {
    if (!dir) dir = workspacePath;
    else dir = getAppPathSync(dir);
    try {
        fs.renameSync(path.join(dir, oldFilename), path.join(dir, newFilename));
        return { ok: true, renamed: true, oldFilename, newFilename };
    } catch (err) {
        return { error: err }; 
    }
}

function updateFile(_, filename, content, dir) {
    if (!filename || !content || !dir) {
        let msg = [];
        Object.entries({ filename, content, dir }).forEach(key => !key[1] && msg.push(key[0]));
        return { error: "Missing arguments: " + msg.join(", ")};
    }
    try {
        let response;
        let filePath = path.join(dir, filename);
        if (fs.existsSync(filePath)) {
            if (backupFiles) response = backupFile(filename, dir, backupPath);
            else response = { ok: true, backup: false };
        }
        else response = { ok: true, updated: false };
        const data = new Uint8Array(Buffer.from(content));
        fs.writeFileSync(filePath, data);
        if (response.backup) response.updated = true;
        return response;
    } catch (err) {
        return { error: err };
    }
}

async function removeFile(_, filename, dir) {
    try {
        dir = getAppPathSync(dir);
        const filePath = path.join(dir, filename);
        if (fs.existsSync(filePath)) {
            if (backupFiles) return backupFile(filename, dir);
            else {
                await fs.promises.unlink(filePath);
                return { ok: true, deleted: true, filename };
            }
        } else return { error: filename + ": No such file in " + dir || workspacePath };
    } catch (err) {
        return { error: err };
    }
}

async function loadFile(_, path, type) {
    try {
        return fs.readFileSync(path, type || "utf8");
    } catch (err) {
        return { error: err };
    }
}

async function readFile(_, file, readAs) {
    return await new Promise((resolve, reject) => {
        fs.readFile(file, async (err, buf) => {
            if (err) reject(err);
            let mime = findMimetype(file) || "application/octetstream";
            // Check for allowed files
            const contains = await getContains(file);
            let content;
            if (contains === "text" || readAs === "text") content = buf.toString('utf8');
            else if (contains === "datauri" || readAs === "datauri") content = `data:${mime};base64,${buf.toString('base64')}`;
            else if(contains === "bytearray" || readAs === "bytearray") content = buf.toString('base64');
            resolve(content);
        });
    });
}

async function saveFile(_, name, content, dir, encoding = "utf8") {
    let filePath, response;
    if (!name || !content) return { error: 'Invalid parameters' };
    if (dir) {
        dir = getAppPathSync(dir);
        filePath = path.join(dir, name);
        ensureDirSync(dir);
    } else {
        const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
        if (result.canceled) return { canceled: true };
        else filePath = path.join(result.filePaths[0], name);
    }
    try {
        if (fs.existsSync(filePath)) {
            if (backupFiles) response = backupFile(name, dir);
            else await fs.promises.unlink(filePath);
        }
        fs.writeFileSync(filePath, content, encoding);
        if (response) response.ok = true;
        return response || { ok: true, filePath };
    } catch (err) {
        console.error(err);
    }
}

function calcFolderStats(dir) {
    const files = listProjectFiles(dir);
    let total = 0;
    for (const f of files) total += fs.statSync(path.join(dir, f)).size;
    return { totalFiles: files.length, totalSize: total, totalSizeHuman: humanSize(total) };
}

function humanSize(size) {
    let b = "B";
    if (size > 1024) size /= 1024, b = "kB";
    if (size > 1024) size /= 1024, b = "MB";
    if (size > 1024) size /= 1024, b = "GB";
    return `${size.toFixed(2)} ${b}`;
}

function readProjectJson(filePath) {
    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

async function writeProjectJson(filePath, project) {
    return await fs.promises.writeFile(filePath, JSON.stringify(project, null, 4), "utf8");
}

function listProjectFiles(_, dir) {
    return fs.readdirSync(workspacePath).filter(f => f.endsWith('.json'));
}

function refreshPreview(_, { _html_, _assets_, _basePath_, _rootUrl_, _siteRoot_ }) {
    if (!previewWindow) return;
    if (_html_) previousHtml = _html_;
    previewWindow.webContents.send('preview:load-html', _html_, _assets_, _basePath_, _rootUrl_, _siteRoot_);
}

async function createPreview(_, { _html_, _assets_, _basePath_, _rootUrl_, _siteRoot_ }) {
    if (!previewWindow) return;
    return await previewWindow.webContents.executeJavaScript(`createPreview({ _html_: ${JSON.stringify(_html_, null, 4)}, _assets_: ${JSON.stringify(_assets_, null, 4)}, _basePath_: "${_basePath_}", _rootUrl_: "${_rootUrl_}", _siteRoot_: "${_siteRoot_}" })`);
}

async function exportProjectJSON(_, project, targetPath) {
    fs.writeFileSync(targetPath, JSON.stringify(project, null, 4), 'utf8');
    return { ok: true, targetPath };
}

async function exportProjectHTML(_, project, targetPath) {
    fs.writeFileSync(targetPath, project, 'utf8');
    return { ok: true, targetPath };
}

async function renameProject(_, oldName, newName) {
    const newPath = path.join(workspacePath, `${newName}.json`);
    const oldPath = path.join(workspacePath, `${oldName}.json`);
    const project = JSON.parse(fs.readFileSync(oldPath, "utf8"));
    project.meta.name = newName;
    try {
        await fs.promises.unlink(oldPath);
        fs.writeFileSync(newPath, JSON.stringify(project, null, 4), "utf8");
        return { ok: true, renamed: true, filename: newName };
    } catch(err) {
        return { error: err };
    }
}

async function listProjects() {
    const list = fs.readdirSync(workspacePath).filter(f => f.toLowerCase().endsWith('.json')).sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0).map(f => {
        const full = path.join(workspacePath, f);
        const stat = fs.statSync(full);
        return { name: path.basename(f, path.extname(f)), file: full, size: stat.size, ctime: stat.ctimeMs, mtime: stat.mtimeMs };
    });
    const folderStats = calcFolderStats(workspacePath);
    return { list, folderStats };
}

async function listLocales() {
    const files = fs.readdirSync(localesPath).filter(f => f.toLowerCase().endsWith('.json'));
    const list = files.map(f => {
        const full = path.join(localesPath, f);
        return { [path.basename(f, path.extname(f))]: full };
    });
    return list;
}

async function loadProject(_, name) {
    const filePath = path.join(workspacePath, `${name}.json`);
    if (!fs.existsSync(filePath)) {
        return { error: name + ": No such project found." };
    }
    const json = readProjectJson(filePath);
    if (!json || !json.meta || !json.files) return null;
    return json;
}

async function removeProject(_, name) {
    let response;
    const filePath = path.join(workspacePath, `${name}.json`);
    if (!fs.existsSync(filePath)) {
        return { error: name + ": No such project found." };
    }
    try {
        if (backupFiles) response = backupFile(`${name}.json`, workspacePath, backupPath);
        else await fs.promises.unlink(filePath);
        return response || { ok: true, filePath };
    } catch (err) {
        return { error: err };
    }
}

async function saveProject(_, project) {
    let response, name;
    name = project.meta.name ? project.meta.name[0].toUpperCase() + project.meta.name.slice(1).replace(/[! [\](){}*?]/g, "_").replace(/_+/g, "_") : null;
    if (!name) return { error: "No project name found!" }; 
    const filePath = path.join(workspacePath, `${project.meta.name}.json`);
    project.meta.saved = true;
    try {
        if (fs.existsSync(filePath)) {
            if (backupFiles) response = backupFile(project.meta.name + ".json", workspacePath, backupPath);
            else await fs.promises.unlink(filePath);
        }
        await fs.promises.writeFile(filePath, JSON.stringify(project, null, 4), "utf8");
        response && (response.saved = true);
        return response || { ok: true };
    } catch(err) {
        return { error: err };
    }
}

async function importWebsite(_, url, options) {
    return new Promise((resolve, reject) => {
        // Will only be called, if the user has already typed the needed information into a form and submited it.
        // All validation checks where already made, so we can go straight ahead.
        const args = [url];
        if (options["use-index"] || options.useIndex || options.u) args.push('-u');
        if (options.recursive || options.r) args.push('-r');
        if (options.depth || options.d) args.push(`-d=${options.depth || options.d}`);
        if (options.folder || options.f) args.push(`-f=${options.folder || options.f}`);
        if (options.header || options.h) args.push(`-h='${options.header || options.h}'`);
        if (options.concurrency || options.cc) args.push(`-cc=${options.concurrency || options.cc}`);
        if (options.dwt || options.dyn_wait_time) args.push(`-dwt=${options.dwt || options.dyn_wait_time}`);
        
        proc = fork(path.join(__dirname,"app/download.js"), args);
        proc.on("message", msg => {
            // Receives messages from the download script and forwards them to the renderer process.
            // If download is complete, resolve the website data to the renderer.
            if (msg && typeof msg === "object") resolve(msg);
            else mainWindow.webContents.send("website:download", msg);
        });
        proc.on("error", reject);
        proc.on("exit", code => code !== 0 && reject(new Error("Error while downloading '" + url + "'.\nExit with code: " + code)));
    });
}

async function abortWebsiteDownload() {
    proc && proc.send({ type: "abort" });
}

async function minifier(_, mode, text) {
    if (typeof mode !== "string") return { error: "Minifier: 'mode' string not found." };
    if (typeof text !== "string") return { error: "Minifier: 'text' string not found." };
    try {
        if (mode.includes('html')) {
            const { minify } = require('html-minifier-terser');
            return await minify(text, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
        }
        if (mode.includes('css')) {
            const CleanCSS = require("clean-css");
            return (new CleanCSS({ /* options */ }).minify(text)).styles;            
        }
        if (mode.includes('javascript')) {
            const { minify } = require('terser');
            return (await minify(text)).code;
        }
        return text;
    } catch (e) {
        return text;
    }
}

async function beautifier(_, mode, text, tool) {
    if (!mode || !["html", "css", "javascript", "js"].includes(mode)) return text;
    const { beautifier } = require("./common/beautifier");
    if (mode === "javascript") mode = "js";
    return await beautifier[mode][tool](text);
}

async function strip(_, mode, text) {
    const options = {};
    if (!mode || !["html", "css", "javascript", "js"].includes(mode)) return text;
    if (mode.includes("keepProtected")) options.keepProtected = true; // Keep protected comments (/*! comment */ or //! comment)
    if (mode === "js") mode = "javascript";
    options.language = mode;
    try {
        const strip = require('strip-comments');
        return strip(text, options);
    } catch (e) {
        return text;
    }
}

async function showDevtools() {
    mainWindow.webContents.openDevTools({ mode: 'bottom' });
}

async function showPreviewDevtools() {
    previewWindow.webContents.openDevTools({ mode: 'bottom' });
}

async function hideDevtools() {
    mainWindow.webContents.closeDevTools();
}

async function hidePreviewDevtools() {
    previewWindow.webContents.closeDevTools();
}

async function clearPreviewConsole() {
  try {
    await previewWindow.webContents.executeJavaScript('console.clear();');
    return { ok: true };
  } catch (err) {
    return { error: 'Unable to clear console:' + (err.message || err.toString()) };
  }
}

async function devToolsIsOpen() {
    return { app: mainWindow.webContents.isDevToolsOpened(), preview: previewWindow.webContents.isDevToolsOpened() };
}

async function getConfig(_, request) {
    return { isFrameless, outPath, backupPath, workspacePath, localesPath, previewPath, indexPath, isDev }[request];
}

async function showSaveDialog(_, options = {}) {
    return await dialog.showSaveDialog(mainWindow, options);
}

async function showMsgBox(_, options = {}) {
    return await dialog.showMessageBox(mainWindow, options);
}

async function getFilePaths(_, filter = null) {
    const { canceled, filePaths } = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'], // 'openDirectory' to choose folder
        title: "Open Files"
    });
    if (canceled) return null;
    else return { files: filePaths };
}


async function getFolderContent(_, folder, isStart = true, recursion = Infinity) {
    let folderPath = folder;
    if (!folder) {
        folder = await dialog.showOpenDialog({ properties: ['openDirectory'] });
        if (folder.canceled) return null;
        folder = folder.filePaths[0];
    }
    let files = fs.readdirSync(folder), folders;
    let absPaths = files.map(f => path.join(folder, f));
    folders = absPaths.filter(p => {
        const stats = fs.statSync(p);
        return stats.isDirectory() ? true : false;
    });
    files = absPaths.filter(f => { 
        const stats = fs.statSync(f);
        return stats.isDirectory() ? false : true;
    });
    if (!recursion) return files;
    for (const f of folders) {
        files.push(...await getFolderContent(_, f, false, recursion - 1));
    }
    return isStart ? { folder, files } : files;
}

async function setCustomFolder() {
    const folder = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (folder.canceled) return null;
    return folder.filePaths[0];
}

async function getWorkspacePath() {
    return workspacePath;
}

async function saveSettings(_, settings) {
    return await writeProjectJson(path.join(settingsPath, "settings.json"), settings);
}

async function loadSettings() {
    try {
        return readProjectJson(path.join(settingsPath, "settings.json"));
    } catch(err) {
        return err;
    }

}

async function getSrcdoc() {
    if (!previewWindow) return "";
    return await previewWindow.webContents.executeJavaScript(`getExportHtml()`);
}
