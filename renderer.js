/**
 * @name Creator2
 * 
 * @author ManuelPeh
 * @file renderer.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

import { Select } from "./app/select.js";
import { findMimetype } from "./common/mimetypes.js";
import { importFiles, importFolder , importWebsite } from "./app/import.js";
import { exportJson, exportHtml, exportZip } from "./app/export.js";
import { History } from "./history/history.js";
import { themelist } from "./common/themelist.js";
import { modelist } from "./common/modelist.js";
import { ContextMenu, addProjectsToContextmenu } from "./contextmenu/contextmenu.js";
import { contextmenuEntries } from "./contextmenu/contextmenu_entries.js";
import { getFreeId, getType, getContains, bindEsc, Id, jsonParse, jsonStringify, addDelegatedListener, each, sortByName, sortByValue, sortByString, sortByText, params } from "./common/helpers.js";
import { tag } from "./app/tag.js";
import { showSettings, SETTINGS, setting, saveSettings, loadSettings } from "./settings/settings.js";
import { I18n } from "./i18n/i18n.js";
import { pathUtils } from "./app/path-utils.js";
import { attachDebugConsole } from "./debug/debug-console.js";
import { formatSize as getSize } from "./common/format.js";
import { detectModeByFilename as detectMode } from "./editor/mode-detection.js";
import { createModalApi } from "./ui/modal.js";
import { createFormBuilder } from "./ui/form-builder.js";
import { createAceController } from "./editor/ace-controller.js";

let projectLock = false;
let p;
let editor = null;
let activeFile = null;
let dirty = false;
let autoRendering = true;
let debounceTimer = null;
let Zip;
let contextMenu;
let siteHistory;
let i18n;
let inputProjectName;
let DOWNLOAD_ABORTING = false;

const temp = {};
const global = { defaultMode: {}};
const { sanitizePath } = pathUtils;
const dropdown = {};
const { blurContainer, createModal, prompt, confirm, showInfo } = createModalApi({ tag, Id, bindEsc, getI18n: () => i18n, getProjectLock: () => projectLock, setProjectLock: value => projectLock = value, global });
const showForm = createFormBuilder({ tag, each, Id, addDelegatedListener, showInfo, blurContainer });
const aceController = createAceController({ Id, updateStatusBar, setEditor: value => editor = value });
const keepAceStyle = aceController.keepAceStyle;

function attachEditor() {
    aceController.attachEditor();
}

const pathIndex = new Map();
const typeIndex = new Map();
const containsIndex = new Map();

const sessions = { session: new Map(), mode: new Map() };
const jszipSource = "../node_modules/jszip/dist/jszip.min.js";

const currentProject = () => p;
const abortWebsiteDownload = () => DOWNLOAD_ABORTING ? null : (DOWNLOAD_ABORTING = true, api.abortWebsiteDownload());

const statusBar = Id("inner-status-left");
const processInfo = Id("process-info");

const allowedFileTypes = ["entry", "site", "script", "module", "json", "shader", "stylesheet", "image", "font", "application", "video", "audio", "folder", "xlm", "other"];
const fileContains = ["text", "datauri", "bytearray", "object"];

/*
 * Start Chat function
 * -------------------
 * (Chat function not part of this app. It's for the developer only - just for fun.)
 */

const toggleChat = Id("toggle-chat");

let chatWin;
toggleChat.onclick = () => {
        chatWin ? (chatWin.close(), chatWin = null) : chatWin = window.open("https://perchance.org/ai-character-chat");
}

/*
 * End Chat function7
 */


/**
 * Communication bridge download.js => renderer.js while website crawling
 * .replace(...) reads and replaces the placeholders for language strings
 */
api.on("website:download", (_, message) => {
    showInfo({ msg: message.replace(/%i18n\.([\w]+)%/g, (_, str) => i18n[str] )});
});

function observe(el) {
    const observer = new MutationObserver(console.log);
    observer.observe(el, { childList: true, subtree: true, characterData: true });
}

/**
 * Initializes the application by setting up internationalization, UI components, and loading projects.
 * 
 * This function performs the following tasks:
 * - Initializes i18n with the user's locale preference or default locale
 * - Creates a locale selection dropdown and populates i18n translations for DOM elements
 * - Attaches event listeners to the editor and wires up the UI
 * - Loads the previously active project from localStorage, or creates a new project if none exists
 * - Populates the projects selection list
 * - Refreshes the preview panel
 * 
 * @async
 * @function init
 * @returns {Promise<void>}
 */
window.addEventListener("load", async function() {

    if (await api.config("isFrameless")) {
        const head = document.createElement("div");
        head.className = "head";
        head.style = "app-region:drag;width:100%;height:30px;background-color:var(--border)";
        document.body.prepend(head);
        //let color = window.getComputedStyle(document.body).backgroundColor;
        //head.style.backgroundColor = color;
    }
    
    attachDebugConsole({ tag, History, prompt, jsonStringify });
    await setUserLanguage();
    await loadSettings();
    attachEditor();
    createDropdowns();
    dropdown.update.project();
    dropdown.update.i18n();
    dropdown.update.theme();
    dropdown.update.mode();
    dropdown.update.ace();
    wireUI();
    let pr;
    if (params.name) localStorage.activeProject = params.name;
    if (localStorage.activeProject) {
        if (!(pr = await api.loadProject(localStorage.activeProject))) {
            console.log(`Failed to load "${localStorage.activeProject}", starting with a new project.`);
            localStorage.removeItem("activeProject");
        }
    }
    if (!pr) pr = newProjectObject();
    await setProject(pr);
    window.contextMenu = await createContextmenu();
    setTimeout(keepAceStyle, 200);
    const rect = Id("select-project-div").getBoundingClientRect();
    inputProjectName = tag({ input: { type: "text", id: "input-project-name", style: `position:absolute;top:${parseInt(rect.top)}px;left:${parseInt(rect.left)}px;padding:10px;width:${parseInt(rect.width)}px;max-width:${parseInt(rect.width)}px;height:${parseInt(rect.height)}px;background:#333;border: #fff 1px solid;color:#fff;z-index:10`}});
    window.editor = editor;
    window.sessions = sessions;
});

async function detectModeByFilename(name) {
    return detectMode(name, { api, modelist });
}

/* <CONTEXTMENU> */
async function createContextmenu() {
    return await addProjectsToContextmenu(contextmenuEntries(), dropdown.project.options);
}

function setActiveMenu() {
    const name = (p.meta.name.split("/")[0]).replace(/[([{}\])"'#?^;:,]/g, "_");
    if (p.meta.name && document.querySelector("#cm_" + name)) {
        document.querySelector(".active-menu") && document.querySelector(".active-menu").classList.remove("active-menu");
        document.querySelector(`#cm_${name} i.cm-i`).classList.add("active-menu");
        return true;
    }
    return false;
}
/* </CONTEXTMENU> */

/* <LANGUAGE HANDLING> */
async function setUserLanguage() {
    let locale = params.locale || params.lang || localStorage.userLanguage || (navigator.language || navigator.userLanguage || navigator.browserLanguage).substring(0, 2) || "en";
    i18n = await I18n.Set(locale);
    localStorage.userLanguage = locale;
    window.i18n = i18n;
    localStorage.userLanguage = i18n.Active;
    each(document.querySelectorAll('[data-i18n]'), el => {
        const txt = el.dataset.i18n;
        const title = "title" + txt[0].toUpperCase() + txt.slice(1);
        el.textContent = i18n[txt];
        if (i18n[title]) el.title = i18n[title];
    });
    each(document.querySelectorAll('[title-i18n]'), el => el.title = i18n[el.getAttribute("title-i18n")]);
}

async function switchLanguage(e) {
    if (projectLock) return;
    if (e && typeof e === "object" && e.target) e = e.target.value;
    if (!e) return blurContainer(false), dropdown.i18n && dropdown.i18n.setValue(i18n.Active);
    projectLock = true;

    if (e === "new") {
        blurContainer(true);
        dropdown.i18n.setValue(i18n.Active);
        bindEsc(() => { blurContainer(false); Id("lang-cancel") && Id("lang-cancel").click(); });
        const result = await i18n.ShowAddForm();
        blurContainer(false);
        if (!Array.isArray(result) || result?.value === i18n.cancel) return projectLock = false;
        dropdown.update.i18n();
        projectLock = false;
        
    } else if (e === "remove") {
        blurContainer(true);
        dropdown.i18n.setValue(i18n.Active);
        bindEsc(() => { blurContainer(false); Id("lang-cancel") && Id("lang-cancel").click(); });
        const result = await i18n.ShowRemoveForm();
        blurContainer(false);
        if (Array.isArray(result) && result.length === 2) {
            dropdown.update.i18n();
            let [removed, lang] = result;
            if (removed.length) {
                if (i18n.Active !== lang.Active)  {
                    await setLanguage(lang.Active, lang);
                }
            }
        }
        projectLock = false;

    } else if (e.includes("edit")) {
        const loc = e.split("_")[1];
        dropdown.i18n.setValue(i18n.Active);
        if (["de", "en"].includes(loc)) return (projectLock = false, blurContainer(false));
        blurContainer(true);
        bindEsc(() => { blurContainer(false); Id("lang-cancel") && Id("lang-cancel").click(); });
        const result = await i18n.ShowLangChooseForm(loc);
        blurContainer(false);
        // If the currently used language was changed, reload it for the changes to take effect.
        if (result && Array.isArray(result) && result.length === 2) {
            const [short, lang] = result;
            if (short === i18n.Active) {
                await setLanguage(lang.Active, lang);
            }
        }
        projectLock = false;

    } else setLanguage(e);
}

/**
 * 
 * @function setLanguage
 * @param {string} short The short form of the language, which the tool will be set to ("en", "de", or any custom added language)
 * @returns {void}
 * 
 */
async function setLanguage(short, lang) {
    i18n = lang || await i18n.Set(short);
    localStorage.userLanguage = short;
    contextMenu = await createContextmenu();
    each(document.querySelectorAll('[data-i18n]'), el => {
        const txt = el.dataset.i18n;
        const title = "title" + txt[0].toUpperCase() + txt.slice(1);
        el.textContent = i18n[txt];
        if (i18n[title]) el.title = i18n[title];
    });
    each(document.querySelectorAll('[title-i18n]'), el => el.title = i18n[el.getAttribute("title-i18n")]);
    api.setPreviewTitle(i18n.preview);
    updateInfo();
    dropdown.update.i18n();
    dropdown.update.project();
    dropdown.update.files();
    dropdown.update.ace();
    dropdown.update.mode();
    dropdown.update.theme();

    projectLock = false;

}
/* </LANGUAGE HANDLING> */

/* <PROJECT HANDLING> */
function newProjectObject() {
    return { meta: { rootUrl: "", siteRoot: "", name: "", saved: false, ctime: Date.now(), mtime: 0 }, files: [{ id: "0", path: "index.html", type: "entry", contains: "text", content: '<!doctype html>\n<html>\n<head>\n\t<meta charset="utf8">\n\t<title></title>\n</head>\n<body>\n</body>\n</html>', size: 0, edit: 0, mode: "ace/mode/html" }]};
}

async function loadProjectByName(e) {
    if (typeof e === "object" && e.target) e = this.value;
    if (typeof e !== "string") return;
    const pr = await api.loadProject(e);
    if (!pr) return dropdown.update.project();
    activeFile = null;
    p = null;
    await setProject(pr);
}

async function setProject(project = p, index = null) {
    if (projectLock || !project) return;
    projectLock = true;
    await rebuildIndices(project);
    if (debounceTimer) {
        clearTimeout(debounceTimer);
        await saveProject();
        debounceTimer = null;
    }
    sessions.session.clear();
    sessions.mode.clear();
    if (index == null) index = project.indices.typeIndex.get("entry")?.[0];
    if (!isFinite(index)) {
        projectLock = false;
        return newFile(i18n.setHtmlEntryFilename, { project, path: "index.html", type: "entry" });
    }
    p = project;
    activeFile = String(project.files[index].id);
    if (project.meta.name) {
        localStorage.activeProject = project.meta.name;
        dropdown.update.project();
    }
    dropdown.update.files();
    await refreshPreview();
    setTitle();
    setActiveMenu();
    updateInfo();
    projectLock = false;
    await selectFile(activeFile);
    markClean();
}

function setProjectColor() {
    try {
        const isSaved = !!(p.meta?.saved && dropdown.project.getValue() && !dirty);
        projectStatusDot.style.backgroundColor = isSaved ? "#1f8512" : "#c12b35";
    } catch {
        projectStatusDot.style.backgroundColor = "#c12b35";
    }
}

async function saveProject(project = p) {
    if (!project) return;
    let pr = structuredClone(project);
    let name = inputProjectName?.value || dropdown.project.getValue();
    if (typeof name === "string" && name.length) name = name.trim().replace(/ /g, "_");
    else return;
    if (!activeFile && Number.isFinite(Number(activeFile))) activeFile = dropdown.files.getValue();
    if (activeFile && Number.isFinite(Number(activeFile))) {
        const index = pr.indices.idIndex.get(activeFile);
        pr.files[index].content = jsonParse(editor.getValue());
    }
    pr.meta.name = name;
    delete pr.indices;
    const res = await api.saveProject(pr);
    project.meta.name = name;
    if (res.ok) {
        markClean();
        await dropdown.update.project();
        await dropdown.update.files();
        await refreshPreview();
    }
    return res;
}

async function newProject() {
    await setProject(newProjectObject());
    markDirty();
    checkAuto(false);
    await refreshPreview();
    dropdown.update.project();
}


async function deleteProject() {
    if (projectLock) return prompt(i18n.projectIsInUsePleaseTryLater, { canCancel: false });
    projectLock = true;
    const name = p.meta.name;
    const html = i18n.confirmRemoveProject;
    const { list } = await api.listProjects();
    if (!list?.length) return projectLock = false;
    const names = list.map(x => x.name).sort(sortByString);
    let id = names.findIndex(n => n === name) + 1;
    if (id >= names.length) id -= 2;
    if (id < 0) id = 0;
    const options = {
        callback: async () => {
            const response = await api.removeProject(name);
            if (response.ok) {
                localStorage.removeItem("activeProject");
                await dropdown.update.project();
                projectLock = false;
                await loadProjectByName(names[id]);
                keepAceStyle();
            } else {
                prompt(i18n.anErrorOccured.replace(/%error%/, jsonStringify(response)), { canCancel: false });
                console.error(response);
                projectLock = false;
            }
        }
    }
    projectLock = false;
    confirm(html, options);
}

function startRenameProject(pr  = p) {
    return new Promise((resolve, reject) => {
        document.body.append(inputProjectName);
        inputProjectName.onkeydown = e => trackKeysOnRenameProject(e, resolve, reject);
        inputProjectName.onblur = () => finishRenameProject(resolve);
        inputProjectName.value = pr?.meta?.name || dropdown.project.getValue();
        inputProjectName.focus();
    });
}

function finishRenameProject(resolve) {
    inputProjectName.onkeydown = null;
    inputProjectName.onblur = null;
    inputProjectName.remove();
    setTitle();
    resolve();
}

async function renameProject(count = 4, resolve, reject) {
    if (projectLock && count) return setTimeout(() => renameProject(count - 1, resolve, reject), 500);
    if (projectLock) return reject({ error: i18n.projectIsInUsePleaseTryLater });
    projectLock = true;
    const name = inputProjectName.value.trim().replace(/ /g, "_");
    let result;
    if (name) {
        if (!dropdown.project.getValue()) result = await saveProject();
        else result = await api.renameProject(p.meta.name, name);
        if (result) {
            if (result.error) {
                reject((console.error(result.error), result));
            } else if (result.ok) {
                if (dropdown.project.getValue()) {
                    dropdown.project.alterOption(dropdown.project.getValue(), { value: name, text: name.replace(/_/g, " ") });
                }
                setTimeout(() => dropdown.update.project(), 0);
                p.meta.name = name;
                updateInfo();
                localStorage.activeProject = name;
                markClean();
                resolve();
            } else {
                reject((console.log(result), result));
                resolve();
            }
        }
    }
    finishRenameProject(resolve);
    projectLock = false;
    resolve();
}

async function trackKeysOnRenameProject(e, resolve, reject) {
    if (e.key === "Enter") {
        e.preventDefault();
        if (inputProjectName.value.trim()) renameProject(null, resolve, reject);
    } else if (e.key === "Escape") finishRenameProject(resolve);
}

function scheduleAuto(now, count = 4) {
    if (projectLock && count) return setTimeout(() => scheduleAuto(now, count - 1), 500);
    if (projectLock) return confirm("Project cannot continue scheduling because of 'Lock' is set. Going on anyway?", {
        callback: () => {
            projectLock = false;
            scheduleAuto(true);
        }
    });
    if (activeFile == null) return;
    const index = p.indices.idIndex.get(activeFile);
    projectLock = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    let modified = dirty ? new Date(Date.now()) : new Date(p.files[index].edit);
    if (dirty) {
        p.files[index].content = editor.getValue();
        p.files[index].edit = Date.now();
        p.meta.mtime = Date.now();
    }
    Id("info-edited").textContent = `${i18n.lastModified} ${i18n.on} ${modified.toLocaleDateString()} ${i18n.at} ${modified.toLocaleTimeString()}`;
    Id("info-file-size").textContent = `${i18n.fileSize}: ${p.files[index] ? getSize(p.files[index]) : "---"}`;
    projectLock = false;
    if (!autoRendering) return;
    debounceTimer = setTimeout(saveProject, now ? 100 : 5000);
}

function checkAuto(e) {
    e = typeof e === "object" && e.target ?  e.target.checked : e;
    autoRendering = e;
    if (autoRendering) scheduleAuto(true);
    projectStatusDot.style.backgroundColor = dirty ? "#c12b35" : "#1f8512";
}

function markDirty() {
    dirty = true;
    p.meta.saved = false;
    setProjectColor();
}

function markClean() {
    dirty = false;
    p.meta.saved = true;
    setProjectColor();
}
/* </PROJECT HANDLING> */

/* <PROJECT FILES HANDLING> */
async function rebuildIndices(project = p) {
    /**
     * Must run on 
     * - Import
     * - Rename
     * - Delete
     * - Add file
     * - Move file
     * - Type change
    */
    const indices = {
        idIndex: new Map(),
        pathIndex: new Map(),
        typeIndex: new Map(),
        containsIndex: new Map()
    };
    each(project.files, (file, index) => {
        const path = pathUtils.normalize(file.path);
        if (!indices.typeIndex.has(file.type)) indices.typeIndex.set(file.type, []);
        if (!indices.containsIndex.has(file.contains)) indices.containsIndex.set(file.contains, []);
        indices.idIndex.set(String(file.id), index);
        indices.pathIndex.set(path, index);
        indices.typeIndex.get(file.type).push(index);
        indices.containsIndex.get(file.contains).push(index);
    });
    project.indices = indices;
}

async function selectFile(id, count = 4) {
    if (projectLock) return;
    //if (id == null) return;
    //projectLock = true;
    if (debounceTimer) {
        clearTimeout(debounceTimer);
        await saveProject();
        debounceTimer = null;
    }
    id && (id = String(id));
    let index = p.indices.pathIndex.has(id) ? p.indices.pathIndex.get(id) : p.indices.idIndex.has(id) ? p.indices.idIndex.get(id) : "0";
    let file = p.files[index];
    if (!file) return projectLock = false;
    activeFile = id;
    getSessionForFile(file, activeFile).then(session => {
        editor.setSession(session);
        editor.focus();
        updateStatusBar();
        updateInfo();
        dropdown.files.setValue(activeFile);
    });
    projectLock = false;
}

async function deleteFile() {
    if (projectLock) return;
    if (activeFile == null) return;
    if (p.files.length === 1) return;
    if (p.files[p.indices.idIndex.get(activeFile)].type === "entry") return prompt(i18n.thisIsStartFileCannotBeDeleted, { canCancel: false });
    projectLock = true;
    const index = p.indices.idIndex.get(activeFile);
    p.files.splice(index, 1);
    const active = index - 1;
    const pr = structuredClone(p);
    delete pr.indices;
    if (pr.meta.name) await api.saveProject(pr);
    projectLock = false;
    await setProject(p, active);
}

/**
 * Opens a dialog prompt for creating a new file in the project.
 * 
 * @async
 * @function newFile
 * @returns {void}
 * 
 * Displays a form with input fields for:
 * - File path/name
 * - File type (entry, Script, Stylesheet, Module, Image, Font, Application, Video, Audio)
 * - File encoding (Text, DataURI, UInt8Array, Object)
 * 
 */
async function newFile(msg = "", { project = p, path, folder, type } = {}) {
    return new Promise((resolve, reject) => {
        if (typeof msg !== "string") msg = "";
        prompt(`
            <div class="new-file">
                <h2>${i18n.newFileOrFolder}</h2>
                <p>${msg}</p>
                <div style="padding-bottom: 0" align="center">
                    <input placeholder="${i18n.fileOrFolderName}" value="${path || ""}" id="new_path" type="text" ${path ? "disabled" : ""} />
                </div>
                <div class="padding0" style="font-size:12px;display:flex;flex-direction:row;align-items:baseline;justify-content:center" align="center">
                    <span id="as-file" class="${folder && folder === "true" ? "semitransparent" : "font-bold"}">${i18n.insertAsFile}</span> 
                    <input type="checkbox" style="margin: 0 15px" class="wide" id="is-folder"${folder ? (folder === "true" ? " checked" : "") + " disabled" : ""}> 
                    <span id="as-folder" class="${folder && folder === "true" ? "font-bold" : "semitransparent"}"> ${i18n.insertAsFolder}</span>
                </div>
            </div>`, {
            id: "new_file",
            focusElement: "new_path",
            checkFn: function () {
                if (!Id("new_path").value) {
                    showInfo({ msg: i18n.enterValidFilename });
                    Id("invalid_ok").onclick = () => {
                        showInfo({ msg: "" });
                        Id("new_path") && Id("new_path").focus();
                    };
                    return false;
                }
                return true;
            },
            callback: async () => await newFileCallback(Id("new_path").value, Id("is-folder").checked)
        });

        async function newFileCallback(newPath, isFolder) {
            if (!path && !newPath) return;
            projectLock = true;
            path = path || newPath;
            isFolder = folder || isFolder;
            if (isFolder && !path.endsWith("/")) path += "/"; 
            let mode = await detectModeByFilename(path);
            let contains = mode.includes("json") ? "object" : await getContains(path);
            if (!type) type = isFolder ? "folder" : await getType(path);
            let content = isFolder || mode.includes("json") ? {} : "";
            let size = 0;
            let edit = 0;
            let id = getFreeId(project);
            const file = { id, path, type, contains, content, size, edit, mode };
            
            // Check if filename already exists
            let index = project.indices.pathIndex.get(path);
            if (index !== undefined) {
                let i = 1;
                let tempPath = path;
                if (isFolder) path = path.split("/");
                else path = path.split(".");
                if (path[1] == null) path[1] = "";
                while(project.indices.pathIndex.get(tempPath) != null) tempPath = `${path[0]}(${i++})${isFolder ? "" : "."}${path[1]}`;
                file.path = tempPath;
            }
            project.files.push(file);
            projectLock = false;
            if (project.meta?.name) await api.saveProject(project);
            await setProject(project, id);
            updateStatusBar();
            resolve();
        }
    });
}

/**
 * Adds functionality to change the filenames of the project files
 * 
 * @function renameProjectFile.attach
 * Stores the file select element ands its state into a global variable,
 * removes the <select> element from the DOM and replaces it with an <input> field.
 * Adds an 'onkeydown' listener with the checkKeys function as callback.
 * 
 * @function renameProjectFile.checkKeys
 * Detects if the ENTER or ESC key is pressed.
 * ENTER:  Call rename(), then call restore().
 * ESC: only call restore().
 * 
 * @function renameProjectFile.rename
 * Updates the <select> element and the corresponding project file name entry
 * and saves the project.
 * 
 * @function renameProjectFile.restore
 * Restores the DOM and EventListeners
 * 
 * @returns {void}
 */
const renameProjectFile = {
    isDone: false,
    attachInputElement() {
        const rect = Id("select-file-div").getBoundingClientRect();
        const option = [...dropdown.files.options].find(c => c.dataset.value == dropdown.files.getValue());
        const file = p.files[p.indices.idIndex.get(dropdown.files.getValue())];
        tag({ div: { 
            id: "div-rename", 
            style: `position:absolute;top:${parseInt(rect.top) - parseInt(rect.height)}px;left:${parseInt(rect.left) - 50}px;padding:10px;width:max-content;background:#333;border: #fff 1px solid;color:#fff;text-align: right;z-index:10`, 
            children: [{
                text: " New Filename: " 
            }, { 
                input: { 
                    type: "text",
                    id: "text-input",
                    style: "padding: 10px",
                    value: file.path,
                    placeholder: file.path 
                }
            }, { br: {} }, {
                    button: {
                        id: "btn-ok",
                        text: "Ok"
                    }
                }]
            }, parent: document.body
        });
        this.listenToKeys = this.listenToKeys.bind(this);
        this.rename = this.rename.bind(this);
        Id("div-rename").onblur = e => this.listenToKeys(e);
        Id("text-input").onkeydown = e => this.listenToKeys(e);
        Id("btn-ok").onclick = () => this.rename();
        Id("text-input").focus();
        this.option = option;
        this.id = option.dataset.value;
        this.textInput = Id("text-input");
        this.file = file;

    },
    listenToKeys(e) {
        if(e.type === "blur" && Id("div-rename")) return this.restore();
        if (e.type === "keydown") {
            if (e.key === "Escape") return this.restore();
            if (e.key === "Enter") {
                e.preventDefault();
                this.rename();
            }
        }
    },
    rename() {
        const id = this.id;
        const name = this.textInput.value.split(this.textInput.value.includes("\\") ? "\\" : "/").pop();
        const text = this.textInput.value;
        this.option.textContent = name;
        this.option.dataset.value = id;
        this.file.path = text;
        saveProject();
        this.restore();
        dropdown.update.files();
    },
    restore(restore) {
        if (this.isDone === true) return;
        this.isDone = true;
        if (Id("div-rename")) Id("div-rename").remove();
        this.id = null;
        this.textInput = null;
        this.file = null;
        this.option = null;
        setTimeout(() => renameProjectFile.isDone = false, 200);
    }
};

async function getSessionForFile(file, id) {
    let { path, content, contains, mode } = file;
    content = jsonStringify(content); 
    const modes = Object.values(modelist);
    if (!mode) mode = sessions.mode.get(id) || await detectModeByFilename(path);
    if (!modes.includes(mode)) mode = "ace/mode/text";
    let session = sessions.session.get(id) || ace.createEditSession(content || "");
    if (!sessions.session.has(id)) {
        session.setUseWorker(false);
        session.setUseSoftTabs(true);
        session.setTabSize(4);
        session.setMode(mode);
        setTimeout(() => {
            session.on("change", () => {
                markDirty();
                updateStatusBar();
                scheduleAuto();
            });
        }, 300);
    }
    sessions.session.set(id, session);
    sessions.mode.set(id, mode);
    dropdown.mode.setValue(mode);
    return session;
}
/* </PROJECT FILES HANDLING> */

/* <CUSTOM DROPDOWNS> */
function createDropdown(index, parentId, callback) {
    const options = { index, elements: [] };
    return new Select({ parentId, callback, options });
}

function createDropdowns() {
    dropdown.project = createDropdown(i18n.selectProject, "select-project-div", loadProjectByName);
    dropdown.files = createDropdown(i18n.selectProjectFile, "select-file-div", selectFile);
    dropdown.i18n = createDropdown(i18n.selectLanguage, "select-i18n", switchLanguage);
    dropdown.theme = createDropdown(i18n.selectTheme, "ace-theme", changeTheme);
    dropdown.mode = createDropdown(i18n.selectMode, "ace-mode", changeMode);
    dropdown.ace = createDropdown(i18n.editorOptions, "ace-options", onAceMenu);
    dropdown.update = {
        ace: function() {
            const value = dropdown.ace.getValue() || null;
            const options = { index: i18n.editorOptions, elements: [{ text: i18n.shortcuts, value: "shortcuts" }, { text: i18n.settings, value: "settings" }, { text: i18n.commands, value: "commands" }, { text: i18n.search, value: "find" }, { text: i18n.findAndReplace, value: "replace" }, { text: i18n.fold, value: "fold" }, { text: i18n.unfold, value: "unfold" }, { text: i18n.autoIndent, value: "indent" }, { text: i18n.autoComplete, value: "autocomplete" }]};
            dropdown.ace.clearOptions();
            dropdown.ace.addOptions(options);
            dropdown.ace.setValue(value);
        },
        project: function(update) {
            let previous = p?.meta?.name || null;
            switch (update) {
                case "sort":
                    if (!dropdown.project.options?.length) return;
                    const items = dropdown.project.options.filter(e => e.dataset.value).map(e => ({ text: e.textContent, value: e.dataset.value })).sort(sortByText);
                    const options = { index: i18n.selectProject, elements: [...items] };
                    dropdown.project.clearOptions();
                    dropdown.project.addOptions(options);
                    break;
                default:
                    api.listProjects().then(({ list, folderStats }) => {
                        if (!list.length) return;
                        const options = { index: i18n.selectProject, elements: [...list.map(e => ({ value: e.name, text: e.name.replace(/_/g, " ") }))]};
                        dropdown.project.clearOptions();
                        dropdown.project.addOptions(options);
                        Id("info-projects-size").textContent = `${folderStats.totalFiles} ${i18n.projects} (${folderStats.totalSizeHuman})`;
                    });
                    break;
            }
            dropdown.project.setValue(previous);
        },

        files: function (active) {
            if (!p || !p.files || p.files.length === 0) return;
            let tmpFiles = [];
            const entry = p.files[p.indices.typeIndex.get("entry")?.[0] ] || null;
            if (entry) tmpFiles.push({ text: entry.path.split("/").pop() || entry.path, value: `${entry.id}`, title: entry.path });
            tmpFiles.push(...p.files.map(f => f.type === "entry" ? null : { text: f.path.split("/").pop() || f.path, value: `${f.id}`, title: f.path }).filter(Boolean).sort(sortByText));
            const options = { index: i18n.selectProjectFile, elements: [...tmpFiles]};
            dropdown.files.clearOptions();
            dropdown.files.addOptions(options);
            if (typeof active === "string" && active.length) dropdown.files.setValue(active);
            else if (typeof activeFile === "string" && activeFile.length) dropdown.files.setValue(activeFile);
        },

        i18n: function (e) {
            const options = { groups: [i18n.availableLanguages, i18n.manageLanguages], elements: [], index: i18n.selectLanguage };
            each((e || [...i18n.Available]).sort(sortByString), l => options.elements.push({ value: l, text: l, group: 0 }));
            options.elements.push({ value: "new", text: "[" + i18n.addNewLanguage + "]", group: 1 });
            options.elements.push({ value: "edit", text: "[" + i18n.editLanguage + "]", group: 1 });
            options.elements.push({ value: "remove", text: "[" + i18n.removeLanguage + "]", group: 1 });
            dropdown.i18n.clearOptions();
            dropdown.i18n.addOptions(options);
            dropdown.i18n.setValue(i18n.Active);
            projectLock = false;
        },

        theme: function () {
            const currentTheme = editor.getTheme();
            const options = { index: i18n.selectTheme, groups: [i18n.lightThemes, i18n.darkThemes], elements: [...themelist.map(e => ({ value: e.theme, text: e.caption, group: e.isDark ? 1 : 0 }))]};
            dropdown.theme.clearOptions();
            dropdown.theme.addOptions(options);
            dropdown.theme.setValue(currentTheme);
        },

        mode: function () {
            const currentMode = editor.session.getMode().$id;
            const options = { index: i18n.selectMode , elements: [...Object.keys(modelist).map(e => ({ value: modelist[e], text: e }))]};
            dropdown.mode.clearOptions();
            dropdown.mode.addOptions(options);
            dropdown.mode.setValue(currentMode);
        }
    }
}

/* </CUSTOM DROPDOWNS> */

async function refreshPreview(project = p) {
    const created = await createHtml(project);
    await api.refreshPreview(created);
}

function setTitle() {
    let title = document.title.split(" - ");
    if (title.length > 1) title = title.pop();
    document.title = (p.meta.name || i18n.unnamed).replace(/_/g, " ") + " - " + title;
    api.setPreviewTitle((p.meta.name || i18n.unnamed).replace(/_/g, " ") + " - " + i18n.preview);
}

function updateInfo() {
    if (!(typeof activeFile === "string" && activeFile.length)) return;
    const index = p.indices.idIndex.get(activeFile);
    const created = p?.meta?.ctime ? new Date(p.meta.ctime) : null;
    const modified = p?.files[index].edit ? new Date(p?.files[index].edit) : null;
    const current = p.files.length ? p.files[index].content : null;
    Id("info-created").textContent = i18n.projectCreated + (created ? ` ${i18n.on} ${created.toLocaleDateString()} ${i18n.at} ${created.toLocaleTimeString()}` : ": —");
    Id("info-edited").textContent = i18n.lastModified + (modified ? ` ${i18n.on} ${modified.toLocaleDateString()} ${i18n.at} ${modified.toLocaleTimeString()}` : ": —");
    Id("info-file-size").textContent = `${i18n.fileSize}: ${current ? getSize(current) : "—"}`;
    Id("info-project-size").textContent = `${i18n.projectSize}: ${p ? getSize(p) : "—"}`;
}

async function openExtern() {
    const html = await api.getSrcdoc();
    open(URL.createObjectURL(new Blob([html], {type: "text/html"})), "project-window");
}

function escapeSrcdoc(html) {
    if (!html) return "";
    return html
        // Important: & first
        .replace(/&/g, "&amp;")
        // then Quotes
        .replace(/"/g, "&quot;")
        // then < >
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        // Control characters
        .replace(/\n/g, "&#10;")
        .replace(/\r/g, "&#13;")
        .replace(/\t/g, "&#9;");
}

function replaceIframes(doc, project, basePath = "", visited = new Set()) {
    if (!doc || !doc.querySelectorAll) return doc;
    const iframes = doc.querySelectorAll("iframe[src]");
    iframes.forEach(iframe => {
        let src = iframe.getAttribute("src");
        if (!src) return;
        // Ignore external
        if (/^(https?:|\/\/|data:|blob:)/i.test(src)) return;
        src = pathUtils.removeQueryHash(src);
        const resolved = pathUtils.resolveRelativePath(src, basePath);
        if (visited.has(resolved)) {
            iframe.removeAttribute("src");
            iframe.setAttribute("srcdoc", "<!-- cyclic iframe prevented -->");
            return;
        }
        const id = project.indices.pathIndex.get(resolved);
        if (id === undefined) return;
        const file = project.files[id];
        if (!(file.path.endsWith("htm") || file.path.endsWith("html") || file.type === "entry" || file.type === "site")) return;
        visited.add(resolved);
        // Parse child HTML
        let childDoc = new DOMParser().parseFromString(file.content, "text/html");
        // Recursion
        replaceIframes(childDoc, project, resolved, visited);
        let iframeHTML = "<!DOCTYPE html>\n" + childDoc.documentElement.outerHTML;
        iframeHTML = replaceContent(iframeHTML, { project, filePath: resolved });
        iframe.removeAttribute("src");
        iframe.setAttribute("srcdoc", escapeSrcdoc(iframeHTML));
    });
    return doc;
}

/* <HTML RENDERING> */

function replaceContent(source, arg) {
    let uris = new Map(), dataUris, filePath;
    // If arg is a dataUriContainer, read all dataURIs from arg.files
    if (arg && arg.constructor === Object && arg.dataUriContainer !== undefined && arg.filePath !== undefined) {
        dataUris = arg.dataUriContainer;
        filePath = arg.filePath;
        // If arg is array like [ [path, dataURI], [path, dataURI],...];
        if (Array.isArray(dataUris) && dataUris.length && Array.isArray(dataUris[0]) && dataUris[0].length >= 2) {
            uris = new Map(dataUris.map(([path, uri]) => [path, uri]));
        } else if (dataUris.files) uris = new Map(dataUris.files.filter(e => e.contains === "datauri").map(e => [pathUtils.normalize(e.path), e.content]));
    }
    // If there is no arg at all, read the dataURIs from the current project's files
    else uris = new Map(p.files.filter(e => e.contains === "datauri").map(e => [pathUtils.normalize(e.path), e.content]));
    if (!uris.size) return source;
    const getUri = link => {
        if (!link || pathUtils.isExternal(link)) return null;
        const direct = pathUtils.normalize(pathUtils.removeQueryHash(link));
        if (uris.has(direct)) return uris.get(direct);
        const resolved = pathUtils.resolveRelativePath(link, filePath);
        return uris.has(resolved) ? uris.get(resolved) : null;
    };


    // Replace src, href
    if (setting("replaceSrcHref")) {
        source = source.replace(/(href|src|poster|data|action)=(["'])([^"']+)\2/gi, (m, attr, quote, link) => {
            const uri = getUri(link);
            return uri ? `${attr}=${quote}${uri}${quote}` : m;
        });
    }

    // Replace links in scripts. Attention! Use with care, this can easily lead to errors! That's why the default setting is "disabled".
    if (setting("replaceJsLinks")) {
        source = source.replace(/(["'])([^"']+)\1/gi, (m, quote, link) => {
            const uri = getUri(link);
            return uri ? `${quote}${uri}${quote}` : m;
        });
    }

    // Replace url()
    if (setting("replaceUrl")) {
        source = source.replace(/url\((['"]?)([^'")]+)\1\)/gi, (m, quote, link ) => {
            const uri = getUri(link);
            return uri ? `url(${quote}${uri}${quote})` : m;
        });
    }
    // Replace  @import
    if (setting("replaceImport")) {
        source = source.replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")]+)\1\s*\)?/gi, (m, quote, link) => {
            const uri = getUri(link);
            return uri ? `@import ${quote}${uri}${quote}` :  m;
        });
    }
    // Replace srcset()
    if (setting("replaceSrcset")) {
        source = source.replace(/srcset=["']([^"']+)["']/gi, (m, links) => {
            const parts = links.split(',').map(part => {
                const [urlPart, size] = part.trim().split(/\s+/, 2);
                const uri = getUri(urlPart);
                return uri ? `${uri}${size ? ' ' + size : ''}` : part.trim();
            });
            return `srcset="${parts.join(', ')}"`;
        });
    }
    // Replace meta urls
    if (setting("replaceMeta")) {
        source = source.replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["']\d+;\s*url=([^"']+)["']/gi, (m, url) => {
            const uri = getUri(url);
            return uri ? m.replace(url, uri) : m;
        });
    }
    return source;
}

async function getFolderFiles(folder) {
    const files = [];
    for (const f of folder) {
        let folderContent = f.content;
        folderContent = jsonParse(folderContent);
        if (typeof folderContent === "object") {
            for (const [path, content] of Object.entries(folderContent)) {
                if (typeof content === "object") {
                    files.push(...await getFolderFiles([{ path: `${f.path.endsWith("/") ? `${f.path}${path}` : `${f.path}/`}${path}`, content }]));
                    continue;
                }
                const type = await getType(path, content);
                const contains = await getContains(path, content);
                files.push({ path: `${f.path.endsWith("/") ? f.path : `${f.path}/`}${path}`, type, contains, content });
            }
        }
    }
    return files;
}

async function createHtml(pr = p) {
    if (!pr.indices) await rebuildIndices(pr);
    const { typeIndex, containsIndex } = pr.indices;
    const files = pr.files;
    const assetsObj = {};
    const uriFiles = [];
    const assetFiles = [];

    const htmlIndex = typeIndex.get("entry")?.[0];
    if (!Number.isFinite(htmlIndex)) return console.warn("No HTML document found! Rendering of project \"" + pr.meta.name + "\" aborted!");
    const entryHtml = files[htmlIndex].content;
    const _basePath_ = files[htmlIndex].path;
    const _rootUrl_ = pr.meta.rootUrl || "";
    const _siteRoot_ = pr.meta.siteRoot || "";

    const htmlFiles = typeIndex.get("site")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const jsFiles = typeIndex.get("script")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const moduleFiles = typeIndex.get("module")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const cssFiles = typeIndex.get("stylesheet")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const workerFiles = typeIndex.get("worker")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const imageFiles = typeIndex.get("image")?.map(f => [pr.files[f].path, pr.files[f].content, files[f].type, files[f].contains]) || [];
    const fontFiles = typeIndex.get("font")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const binaryFiles = containsIndex.get("bytearray")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const shaderFiles = typeIndex.get("shader")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const jsonFiles = typeIndex.get("json")?.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]) || [];
    const folder = typeIndex.get("folder")?.map(f => files[f]) || [];
    const folderFiles = await getFolderFiles(folder);
    
    //const knownAssetTypes = new Set(allowedFileTypes);
    //const otherFiles = files.filter(file => !knownAssetTypes.has(file.type)).map(file => [file.path, file.content, file.type, file.contains]);
    const otherFiles = typeIndex.get("other")?.map(file => [file.path, file.content, file.type, file.contains]) || [];
    const typeTable = {
        site: htmlFiles,
        script: jsFiles,
        module: moduleFiles,
        worker: workerFiles,
        shader: shaderFiles,
        json: jsonFiles,
        stylesheet: cssFiles,
        image: imageFiles,
        font: fontFiles,
        application: binaryFiles,
        video: binaryFiles,
        audio: binaryFiles
    };
    each(folderFiles, file => {
        const assetFile = [file.path, file.content, file.type, file.contains];
        (typeTable[file.type] ? typeTable[file.type] : otherFiles).push(assetFile);
        file.contains === "datauri" && uriFiles.push(assetFile);
    });
    
    // Collect assets
    assetFiles.push(
        ...htmlFiles,
        ...jsFiles,
        ...moduleFiles,
        ...cssFiles,
        ...imageFiles,
        ...fontFiles,
        ...binaryFiles,
        ...shaderFiles,
        ...jsonFiles,
        ...workerFiles,
        ...otherFiles
    );
    // Collect dataURIs as replacement for src, href, srcset, poster...
    const dataUriIndices = containsIndex.get("datauri");
    if (dataUriIndices?.length) uriFiles.push(...dataUriIndices.map(f => [files[f].path, files[f].content, files[f].type, files[f].contains]));
    
    const htm = replaceContent(entryHtml, { dataUriContainer: uriFiles, filePath: _basePath_ });
    const assets = [...new Set(assetFiles.filter(Boolean))];

    if (assets && assets.length) {
        for (let [key, content, type, contains] of assets) {
            key = pathUtils.normalize(key);
            if (contains === "text") {
                if (type === "site") {
                    const h = (new DOMParser()).parseFromString(content, "text/html");
                    content = "<!DOCTYPE html>" + replaceIframes(h, pr, key).documentElement.outerHTML;
                }
                content = replaceContent(content, { dataUriContainer: uriFiles, filePath: key });
            }
            assetsObj[key] = { content, type, contains };
        }
    }

    let html = (new DOMParser()).parseFromString(htm, "text/html");

    html.head.querySelector("title")?.remove();
    tag({ title: { text: pr.meta.name.replace(/_/g, " ") }, parent: html.head });

    if (!html.head.querySelector("meta[name=viewport]")) {
        tag({ meta: { name: "viewport", content: "width=device-width, initial-scale=1.0" }, parent: html.head });
    }

    if (!html.head.querySelector("meta[charset]")) {
        tag({ meta: { charset: "utf-8" },  prepend: html.head });
    }

    const _html_ = "<!DOCTYPE html>" + replaceIframes(html, pr, _basePath_).documentElement.outerHTML;
    const _assets_ = assetsObj || {};
    return { _html_, _assets_, _basePath_, _rootUrl_, _siteRoot_ };
}
/* </HTML RENDERING>*/


function wireUI() {
    /**
     * @hint
     * Run the EventListener of any Element:
     * Element.dispatchEvent(new Event("{event type}"));
     * @example  Id("btn-new-project").dispatchEvent(new Event("click"));
     */
    each(document.getElementsByTagName("legend"), e => e.addEventListener("click", e => e.target.parentElement.classList.toggle("collapsed")));
    Id("info-projects-size")        .addEventListener("click", renderOverview);
    Id("toggle-dev-tools")          .addEventListener("click", toggleDevTools);
    Id("toggle-preview-dev-tools")  .addEventListener("click", toggleDevTools);
    Id("btn-open-folder")           .addEventListener("click", importFolder);
    Id("btn-open-files")            .addEventListener("click", importFiles);
    Id("btn-delete-file")           .addEventListener("click", deleteFile);
    Id("btn-new-file")              .addEventListener("click", newFile);
    Id("btn-new-project")           .addEventListener("click", newProject);
    Id("btn-delete-project")        .addEventListener("click", deleteProject);
    Id("btn-load-website")          .addEventListener("click", loadWebsite);
    Id("btn-export-json")           .addEventListener("click", exportJson);
    Id("btn-export-zip")            .addEventListener("click", exportZip);
    Id("btn-export-html")           .addEventListener("click", exportHtml);
    Id("btn-minify")                .addEventListener("click", () => transformActive("minify"));
    Id("btn-beautify")              .addEventListener("click", () => transformActive("beautify"));
    Id("btn-strip-comments")        .addEventListener("click", () => transformActive("strip"));
    Id("btn-undo")                  .addEventListener("click", () => editor.undo());
    Id("btn-redo")                  .addEventListener("click", () => editor.redo());
    Id("btn-fold")                  .addEventListener("click", () => editor.session.foldAll());
    Id("btn-unfold")                .addEventListener("click", () => editor.session.unfold());
    
    Id("render")                    .addEventListener("click", async () => await refreshPreview());
    
    Id("chk-auto")                  .addEventListener("change", checkAuto);
    Id("auto-complete")             .addEventListener("change", () => onAceMenu("autocomplete"));
    Id("auto-indent")               .addEventListener("change", () => onAceMenu("indent"));
    Id("select-file-div")           .addEventListener("dblclick", e => renameProjectFile.attachInputElement(e));
    Id("select-project-div")        .addEventListener("dblclick", startRenameProject);
    Id("page-head")                 .addEventListener("dblclick", () => Id("main").requestFullscreen());
    
}



async function toggleDevTools() {
    const state = await api.devToolsIsOpen();
    this.id.includes("preview") ? state.preview ? api.hidePreviewDevtools() : api.showPreviewDevtools() : state.app ? api.hideAppDevtools() : api.showAppDevtools();
}

/**
 * Loads a website by prompting the user for download configuration options.
 * 
 * This function displays a form to collect website download parameters including:
 * - Site URL
 * - Recursive download option
 * - Use index option
 * - Site depth
 * - Concurrency level
 * - Dynamic wait time
 * 
 * After the user submits the form, it sends the website import request to the API
 * and automatically loads the resulting project upon successful completion.
 * 
 * @async
 * @function loadWebsite
 * @returns {Promise<void>} Resolves after the website import process completes or user cancels
 * 
 * @throws {Error} Logs error if project cannot be loaded after successful import
 * 
 * @description
 * - Retrieves and validates the URL from the website-url-input element
 * - Normalizes the URL (removes trailing slashes, adds https:// if missing)
 * - Displays an interactive form with download options
 * - Calls importWebsite() with collected parameters
 * - Automatically loads the imported project by hostname on success
 */
async function loadWebsite() {
    const finish = name => {
        if (Id("info_ok")) Id("info_ok").onclick = async () => {
            showInfo({ msg: "" });
            DOWNLOAD_ABORTING = false;
            dropdown.update.project();
            contextMenu = await createContextmenu();
            const pr = await api.loadProject(name);
            const files = [];
            for (const path of [...new Set(pr.files.map(f => f.path))]) files.push(pr.files.find(f => f.path === path));
            pr.files = files;
            await api.saveProject(pr);
            loadProjectByName(name);
        };
    };
    const args = await new Promise((resolve, reject) => {
        let parent = tag({ div: { style: "width: 600px", children: [{ h2: { text: i18n.downloadWebsite }}, { p: { html: i18n.enterTheNeededData }}, { div: { id: "choice" }}]}});
        const choice = parent.querySelector("#choice");

        tag({ label: { for: "site-url", text: i18n.siteUrl, children: [{ input: { type: "text", id: "site-url", class: "site-input 0" }}]}, parent: choice });
        tag({ label: { for: "site-r", text: i18n.recursive, title: i18n.titleRecursive, children: [{ input: { type: "checkbox", id: "site-r", class: "site-input 1", checked: true }}]}, parent: choice });
        tag({ label: { for: "site-u", text: i18n.useIndex, title: i18n.titleUseIndex, children: [{ input: { type: "checkbox", id: "site-u", class: "site-input 2" }}]}, parent: choice });
        tag({ label: { for: "site-d", text: i18n.siteDepth, title: i18n.titleSiteDepth, children: [{ input: { type: "number", id: "site-d", class: "site-input 3", value: 1 }}]}, parent: choice });
        tag({ label: { for: "site-cc", text: i18n.concurrency,  title: i18n.titleConcurrency, children: [{ input: { type: "number", id: "site-cc", class: "site-input 4", value: 12 }}]}, parent: choice });
        tag({ label: { for: "site-dwt", text: i18n.dynamicWaitTime,  title: i18n.titleDynamicWaitTime, children: [{ input: { type: "number", id: "site-dwt", class: "site-input 5", value: 1500 }}]}, parent: choice });
        tag({ div: { class: "flex-space-evenly", children: [{ button: { id: "start-download", class: "site-button", html: i18n.startDownload }}, { button: { id: "cancel-site", class: "site-button", html: i18n.cancel }}]}, parent });

        showInfo({ msg: parent, autofocus: Id("site-url") });

        parent.querySelector("#cancel-site").addEventListener("click", () => resolve(null));
        parent.querySelector("#start-download").addEventListener("click", function() {
            const els = [...document.querySelectorAll(".site-input")].sort((a, b) => a.className < b.classsName ? -1 : a.className > b.classsName ? 1 : 0);
            let ok = 1;
            // Check for valid data
            for (let i = 0; i < els.length; i++) {
                const el = els[i];
                if (el.type !== "checkbox" && !el.value) {
                    el.classList.add("blink");
                    el.focus();
                    setTimeout(() => el.classList.remove("blink"), 1100);
                    ok = 0;
                    break;
                }
            }
            if (ok === 0) return;
            const args = { url: Id("site-url").value.trim(), f: p.meta.name };
            each(document.querySelectorAll(".site-input"), el => {
                if (el.type === "checkbox") el.checked && (args[el.id.slice(5)] = true);
                else args[el.id.slice(5)] = el.value;
            });
            resolve(args);
        });
        setTimeout(() => new History("site-url"), 0);
    });
    if (!args) return showInfo({ msg: "" });
    const url = args.url;
    args.header = `<div style="padding:20px"><h2>Website Download</h2><center>${url}</center>`;
    //await saveBeforeImport();
    const msg = await importWebsite(url, args);
    if (msg && typeof msg === "object") {
        if (msg.aborted) showInfo({ msg: `<h2>${i18n.aborted}</h2><br><br>${i18n.downloadOfUrlAbortedByUser.replace(/%url%/, url)}.<br><br><center><button id='info_ok'> Ok </button></center>` });
        await finish(msg.name);
    }
}

async function saveBeforeImport() {
    if (!p) return;
    if (dropdown.project.getValue()?.trim()) {
        return await saveProject();
    }
    document.body.append(inputProjectName);
    inputProjectName.classList.add("blink");
    inputProjectName.focus();
    await new Promise(resolve => {
        let timeout;
        let resolved = false;
        const cleanup = () => { if (resolved) return; resolved = true; inputProjectName.removeEventListener("keydown", onKey); inputProjectName.remove(); resolve(); };
        const onKey = (e) => {
            clearTimeout(timeout);
            if (e.key === "Enter") { e.preventDefault(); cleanup(); }
            else if (e.key === "Escape") {
                inputProjectName.removeEventListener("keydown", onKey);
                inputProjectName.remove(); 
                resolve();
            } else timeout = setTimeout(cleanup, 2000);
        };
        inputProjectName.addEventListener("keydown", onKey);
        timeout = setTimeout(cleanup, 3000);
    });
    inputProjectName.classList.remove("blink");
    if ((inputProjectName.value || "").trim()) await saveProject();
}

async function pickSavePath(savename) {
    const name = await api.showSaveDialog({ defaultPath: savename });
    return name;
}

async function renderOverview(renew) {
    this.blur();
    if (!global.overview || renew) {
        const { list } = await api.listProjects();
        const tbl = tag({ table: { style: "width: 100%", children: [{ tr: { children: [{ th: { text: i18n.name } }, { th: { text: i18n.size } }, { th: { text: i18n.created } }, { th: { text: i18n.modified } }] } }] } });
        let size = 0;
        for (const it of list) {
            size += it.size;
            tag({ tr: { 
                html: `<td style="cursor:pointer" onclick="blurContainer(false);Id('overview').remove();loadProjectByName('${it.name}').then(()=>selectFile(0))" title="${i18n.titleClickToOpenProject}">${it.name.replace(/_/g, " ")}</td>
                <td align="right">${getSize(it.size)}</td>
                <td align="right">${new Date(it.ctime).toLocaleString()}</td>
                <td align="right">${new Date(it.mtime).toLocaleString()}</td>`
            }, parent: tbl })
        }
        tag({ tr: { html: `<td colspan=4>${i18n.projects} ${i18n.inTotal}: ${list.length} (${getSize(size)})</td>` }, parent: tbl });
        global.overview = tag({ div: { class: "overview-container", children: [{ h2: { id: "overlayTitle", style: "text-align:center;border-bottom:#ddd 2px solid;padding-bottom:10px", text: `${i18n.projectsInWorkFolder}` } }, tbl] } });
    }
    blurContainer(true);
    const modal = createModal(global.overview, { id: "overview", canCancel: false });
    document.body.append(modal);
    Id("overview_ok").onclick = () => (blurContainer(false), modal.remove());
    bindEsc(() => { blurContainer(false); modal.remove(); });
}

async function transformActive(kind) {
    if (!(typeof activeFile === "string" && activeFile.length)) return;
    const file = p.files[p.indices.idIndex.get(activeFile)];
    let mode = await detectModeByFilename(file.path);
    let tool = null;
    mode = mode.split("/").pop();
    if (!["html", "javascript", "css"].includes(mode)) return prompt(i18n.errorTransformActiveMode, { canCancel: false });
    if (kind === "beautify") {
        const beautifyTools = { html: ["JS-Beautify", "HTML-Minifier-Terser"], javascript: ["Terser", "JS-Beautify"], css: ["Clean-CSS", "JS-Beautify"] };
        const title = `${i18n.formatter} ${i18n.for} ${{ html: "HTML", css: "CSS", javascript: "Javascript" }[mode]}`;
        const buttons = beautifyTools[mode];
        const { response } = await api.showMessageBox({ title, message: i18n.chooseBeautifier, buttons, defaultId: 0 });
        tool = beautifyTools[mode][response].toLowerCase();
    }
    const text = editor.getSelectedText() || editor.getValue();
    const isSelection = editor.getValue().length > text.length;
    const result = await api[{ minify: "transformMinify", beautify: "transformBeautify", strip: "transformStrip" }[kind]](mode, text, tool);
    if (isSelection) editor.session.replace(editor.selection.getRange(), result);
    else editor.setValue(result);
    setTimeout(() => editor.clearSelection(), 0);
}

function arrayBufferToString(buffer) {
    return String.fromCharCode.apply(null, new Uint8Array(buffer));
}

function stringToArrayBuffer(str, type = 8) {
    const buffer = new ArrayBuffer(type === 8 ? str.length : str.length * 2);
    const bufView = global.readAs.endsWith("8") ? new Uint8Array(buffer) : new Uint16Array(buffer);
    for (var i = 0, strLen = str.length; i < strLen; i++) bufView[i] = str.charCodeAt(i);
    return buffer;
}



/*  <CLOUD9's ACE EDITOR> */
function changeTheme(theme) {
    editor.setTheme(theme);
    localStorage.editorTheme = theme;
    // To keep the editor toolbar in ace style, its style classes
    // need to be set manually each time, the ace theme changes.
    setTimeout(keepAceStyle, 50);
}

function changeMode(mode) {
    if (typeof activeFile === "string" && activeFile.length) {
        if (p.files[p.indices.idIndex.get(activeFile)].mode !== mode) {
            markDirty();
            scheduleAuto();
        }
        p.files[p.indices.idIndex.get(activeFile)].mode = mode;
        sessions.mode.set(activeFile, mode);
    } else sessions.mode.set(String(p.indices.idIndex.get(dropdown.files.getValue())), mode);
    editor.session.setMode(mode);
}

function updateStatusBar() {
    const selection = editor.getSelectionRange();
    if (!selection || selection.isEmpty()) {
        const pos = editor.getCursorPosition();
        statusBar.textContent = `Row: ${pos.row} Col: ${pos.column}`;
    } else {
        const start = selection.start, end = selection.end;
        const text = editor.session.getTextRange(selection);
        const bytes = new TextEncoder().encode(text).length;
        statusBar.textContent = `From ${start.row}:${start.column} to ${end.row}:${end.column} (${bytes} ${i18n.chars})`;
    }
}

/**
 * Handles menu selections for the Ace editor.
 * @param {Event} e - The event object from the menu selection
 * @param {HTMLElement} e.target - The target element with a value property
 * @param {string} e.target.value - The selected menu option: "autocomplete", "shortcuts", "settings" or "commands"
 * @returns {void}
 * @description Executes corresponding Ace editor commands based on the selected menu option.
 * For autocomplete, toggles the live autocompletion feature and updates a visual indicator.
 * Resets the target value to an empty string after handling the selection.
 */
function onAceMenu(e) {
    const chosenCommand = typeof e === "string" ? e : e.target.value;
    const command = {
        autocomplete: editor.getOption("enableLiveAutocompletion") ? "disableLiveAutocompletion" : "enableLiveAutocompletion",
        shortcuts: "showKeyboardShortcuts",
        settings: "showSettingsMenu",
        commands: "openCommandPalette",
        find: "find",
        replace: "replace",
        fold: "foldall",
        unfold: "unfoldall",
        indent: editor.getOption("enableAutoIndent") ? "disableAutoIndent" : "enableAutoIndent"
    }[chosenCommand];
    editor.execCommand(command);
    setTimeout(() => dropdown.ace.setValue(), 2000);
    if (typeof e === "string" && e === "autocomplete") return editor.getOption("enableLiveAutocompletion");
}

function getEvalValue(v) {
    let g;
    try {
        g = eval(v);
    } catch(err) {
        g = err;
    }
    if (g?.constructor !== Function) return g;
    return g.toString();
}

export { i18n, getType, getContains, getEvalValue, detectModeByFilename, currentProject, global, checkAuto, scheduleAuto, markDirty, markClean, each, jszipSource, showInfo, bindEsc, showForm, jsonParse, deleteProject,
    newFile, deleteFile, newProject, loadProjectByName, saveProject, exportHtml, exportJson, exportZip,
    loadWebsite, onAceMenu, openExtern, dropdown, p, pickSavePath, replaceContent, createHtml, blurContainer,
    prompt, confirm, setProject, pathIndex, typeIndex, newProjectObject, startRenameProject, rebuildIndices };
