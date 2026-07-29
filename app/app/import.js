/**
 * @name Creator2
 * @module Import
 * 
 * @author ManuelPeh
 * @file import.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

import { startRenameProject, i18n, detectModeByFilename, prompt, currentProject, bindEsc, each, jszipSource, showInfo, showForm, dropdown, blurContainer, setProject, markDirty, markClean, scheduleAuto, newProjectObject } from "../renderer.js";
import { pathUtils } from "./path-utils.js";
import { getFreeId, getType, getContains, Id, sortByText, jsonParse, posix, clearSlashes } from "../common/helpers.js";
import { findMimetype } from "../common/mimetypes.js";
import { sizeof } from "../common/sizeof.js";
import { tag } from "./tag.js";

const { sanitizePath } = pathUtils;

/**
 * Handle imported files or folders.
 * If `isFolder` is true, all files become content of a new folder of the current project
 * Otherwise, all files will be treated properly, depending on file extension.
 * 
 * @function handleImportedFiles(filePaths,isFolder=null)
 * @param filePaths(Array<String>|null)  The path of the files to handle.
 * @param isFolder(Boolean, optional): Whether the input is a folder. Defaults to null.
 * 
 */
async function processFilenameList(filePaths, isFolder = null) {
    if (!filePaths) return;
    if (!(typeof filePaths === "object" && filePaths.files)) return;
    let zipFiles, jsonFiles, elseFiles, pr;
    if (isFolder) {
        pr = await fileImport(filePaths, newProjectObject());
        const name = pathUtils.basename(filePaths.folder);
        pr.meta.name =  name[0].toUpperCase() + name.slice(1);
    } else {
        const files = filePaths.files;
        zipFiles = files.filter(f => f && f.endsWith(".zip"));
        jsonFiles = files.filter(f => f && f.endsWith(".json"));
        elseFiles = files.filter(f => f && !(f.endsWith(".zip") || f.endsWith(".json")));
        if (zipFiles.length) await zipImport.load(zipFiles);
        if (jsonFiles.length) await projectImport(jsonFiles, null, true);
        if (elseFiles.length) pr = await fileImport({ files: elseFiles, folder: "./" });
    }
    if (pr) {
        await window.api.saveProject(pr);
        await setProject(pr);
    }
    if (zipFiles?.length || jsonFiles?.length) dropdown.update.project();
    else dropdown.update.files();
}
 
async function importFolder() {
    const folderContent = await api.getFolderContent();
    if (!(folderContent && folderContent.files && folderContent.folder)) return;
    folderContent.files = posix(folderContent.files);
    folderContent.folder = posix(folderContent.folder);
    await processFilenameList(folderContent, true);
}

async function importFiles() {
    const fileList = await api.getFilePaths();
    if (!(fileList && fileList.files)) return;
    await processFilenameList(posix(fileList));
}

/**
 * @namespace zipImport
 * 
 * Object for importing projects from ZIP files
 *
 * @property {Function} load - Loads and processes ZIP files containing project data
 * @param {FileList} files - List of files to import (expects a list of local path/s or a single path)
 * @returns {Promise<void>}
 *
 * @property {Function} chooseFromProjects - Creates a form dialog for user to select projects from ZIP
 * @param {string} zipfile - Name of the ZIP file being imported
 * @param {array} arr - Array of project names found in the ZIP file
 * @returns {Promise<array>} Array of project names selected by the user for import, or null if the import was cancelled
 *
 * @property {Function} processNewProjects - Processes and imports selected projects from ZIP
 * @param {string|array} projects - Project data array or stringified project data array
 * @param {JSZip} [zip] - JSZip instance containing the ZIP file data
 * @returns {Promise<[number, number]>} Array containing [number of successfully added projects, total number of projects to add]
 *
 * @description Handles the complete ZIP file import workflow including file loading,
 * project selection via UI form, and project processing/import with progress tracking.
 * @dependencies JSZip, tag, each, jsonParse, showInfo, showForm, bindEsc, projectImport
 */

const zipImport = {
    async load(files) {
        if (!files?.length) return;
        const unzipProjects = async () => {
            let addTotal = 0, totalTotal = 0;
            if (!Array.isArray(files)) files = [files];
            for (const filePath of files) {
                const zip = await JSZip().loadAsync(await api.loadFile(filePath, ""));
                const zipEntries = [];
                each(Object.keys(zip.files).filter(f => f.endsWith(".json")), filename => {
                    zipEntries.push(clearSlashes(filename).split("/").pop().replace(".json", ""));
                });
                const zipFilename = clearSlashes(filePath).split("/").pop();
                const entries = await zipImport.chooseFromProjects(zipFilename, zipEntries);
                if (entries) {
                    const [added, total] = await zipImport.processNewProjects(entries, zip);
                    addTotal += added; totalTotal += total;
                }
            }
            return [addTotal, totalTotal, files.length];
        };
        if (!window.JSZip) tag({ script: { src: jszipSource, onload: async () => { zipImport.finish(await unzipProjects()); }}, parent: document.body });
        else zipImport.finish(await unzipProjects());
    },

    finish(arr) {
        const [added, total, fileLength] = arr;
        let out = tag({ div: { children: [{ h2: { html: i18n.zipImport }}, { p: { text: i18n.zipImportSuccess.replace(/%amount%/, added).replace(/%total%/, total).replace(/%zipfile%/, `${fileLength} ${fileLength == 1 ? i18n.zipFile : i18n.zipFiles}`)}}, { div: { class: "flex-space-evenly", children: [{ button: { onclick: () => showInfo({ msg: "" }), text: " Ok " }}]}}]}});
        showInfo({ msg: out });
        bindEsc(() => showInfo({ msg: "" }));
    },

    chooseFromProjects(zipFilename, fileList) {
        return new Promise((resolve, reject) => {
            let importForm = [[{
                type: "checkbox",
                id: "import-all",
                checked: 1,
                value: i18n.importAll,
                callback: function () {
                    each(document.querySelectorAll(".import-project"), element => element.checked = this.checked);
                }
            }]];
            importForm.push([{
                type: "details",
                details: "start",
                value: i18n.showProjects
            }]);
            each(fileList, (name, i) => importForm.push([{
                type: "checkbox",
                class: "import-project",
                id: "import_" + i,
                checked: 1,
                value: (i + 1) + ". " + name
            }]));
            importForm.push([{
                type: "details",
                details: "end"
            }]);
            importForm.push([{
                type: "button",
                class: "import-button",
                value: i18n.import,
                id: "import",
                resolver: true,
                callback: () => {
                    const toImport = [];
                    each(document.querySelectorAll(".import-project:checked"), element => toImport.push(fileList[Number(element.id.split("_")[1])]));
                    return toImport.length ? resolve(toImport) : (showInfo({ msg: "" }), false);
                }
            }, {
                type: "button",
                class: "import-button",
                value: i18n.cancel,
                id: "cancel-import",
                callback: () => showInfo({ msg: "" })
            }]);
            showForm(i18n.import, i18n.chooseProjectsToImport.replace(/%zipfile%/, zipFilename || `(${i18n.unknown})`), importForm, null, resolve);
            document.querySelector(".info-modal").style.height = "100dvh";
            document.querySelector(".info-modal > div").style.maxHeight = "95dvh";
        });
    },

    async processNewProjects(projects = null, zip = null) {
        if (projects == null || zip == null) return;
        if (typeof projects === "string") projects = jsonParse(projects);
        let length, percent, count, arr = [];
        const promises = [];
        length = projects.length;
        percent = 100 / length;
        count = percent;
        zip.file(/\.json/).forEach(entry => {
            promises.push(new Promise(resolve => {
                entry.async("string").then(content => {
                    showInfo({ msg: `<div><h2>${i18n.zipImport}</h2><p>${i18n.unpackingZip} (${Math.round(count)}%)</p><div></div></div>` });
                    count += percent;
                    arr.push(jsonParse(content));
                    resolve();
                });
            }));
        });
        await Promise.allSettled(promises);
        const num = await projectImport(arr, true);
        return [num, arr.length];
    }
};

/**
 * @function projectImport
 * 
 * Import projects from a list of files, project objects, or stringified project objects.
 * The function reads the content of each file or project, parses it as JSON, and checks if it has the required structure.
 * It compares project names against the existing ones, renames them if neceessary.
 * 
 * @param {array|string|object|File} fileList One of: - A list of files from the File API
 *                                                    - An array consisting of file paths
 *                                                    - A project object
 *                                                    - A stringified project object
 * @param {Boolean} onlyReturn  Set to true, the message in the end of the import process will not be shown. Defaults to false.
 * @param {Boolean} isFilePath  Set to true, the function will treat the input as an array of file paths. Defaults to false.
 * @return {number} The number of added projects
 * 
 */
async function projectImport(fileList, onlyReturn = false, isFilePath = false) {

    const list = await api.listProjects();
    const existingNames = new Set((list.list || []).map(x => x.name));
    const selected = dropdown.project.getValue();
    const importedNames = [];
    const failed = [];
    const options = {};
    const promises = [];

    let failedMsg = "";
    let optionsLength;

    options.index = dropdown.project.options.find(e => e.dataset.index != undefined).textContent;
    options.elements = dropdown.project.options.filter(option => option.dataset.value && !option.dataset.index).map(option => ({ text: option.textContent, value: option.dataset.value, title: option.title || null })) || [];
    optionsLength = options.elements.length;

    return await new Promise(async (resolve, reject) => {
        let failedMsg = "";
        for (const file of fileList) {

            promises.push(new Promise(async (res, rej) => {

                let obj;
                let content;
                let filename;
                let outProject = { meta: {}, files: []};

                if (isFilePath && file.constructor === String) {

                    content = await api.loadFile(file);
                    if (content?.error) {
                        failed.push(file);
                        rej();
                    }
                    filename = file;

                } else if (file.constructor === File) {

                    const Reader = new FileReader();
                    content = await new Promise(res => {
                        Reader.onload = () => res(Reader.result);
                        Reader.onerror = () => res({ error: Reader.error });
                        Reader.readAsText(file);
                    });
                    if (content?.error) {
                        failed.push(file);
                        failedMsg += `<br>- ${file.name}: ${content.error}`;
                        rej();
                    }
                    filename = file.name;

                } else content = file;

                try {
                    obj = typeof content === "string" ? jsonParse(content) : content;
                    if (typeof obj === "object" && obj.meta && obj.meta.name && Array.isArray(obj.files)) {
                        filename = filename || obj.meta.name;
                        outProject = obj;
                    } else if (obj && obj.hasOwnProperty("html") && obj.hasOwnProperty("css") && obj.hasOwnProperty("js")) {
                        outProject = { meta: { rootUrl: "", siteRoot: "", name: obj.name, saved: true, ctime: obj.created || Date.now(), mtime: obj.lastEdit || 0 }};
                        // Support for legacy format
                        let index = 0, files = [], id = 0;
                        files.push({ id: id++, path: pathUtils.normalize("index.html"), type: "entry", contains: "text", content: obj.html || "", size: sizeof(obj.html || ""), edit: 0, mode: "ace/mode/html" });
                        files.push({ id: id++, path: pathUtils.normalize("script.js"), type: "script", contains: "text", content: obj.js || "", size: sizeof(obj.js || ""), edit: 0, mode: "ace/mode/javascript" });
                        files.push({ id: id++, path: pathUtils.normalize("styles.css"), type: "stylesheet", contains: "text", content: obj.css || "", size: sizeof(obj.css || ""), edit: 0, mode: "ace/mode/css" });
                        obj.images = jsonParse(obj.images);
                        obj.assets = jsonParse(obj.assets);
                        if (obj.images && obj.images.constructor === Object) {
                            for (const [key, content] of Object.entries(obj.images)) {
                                const path = pathUtils.normalize(key);
                                const type = "image";
                                const contains = await getContains(key);
                                const mode = await detectModeByFilename(key);
                                files.push({ id: id++, path, type, contains, content, size: sizeof(content), edit: 0, mode });
                            }
                        }
                        if (obj.assets && obj.assets.constructor === Object) {
                            for (const [key, content] of Object.entries(obj.assets)) {
                                const path = pathUtils.normalize(key);
                                const type = await getType(key);
                                const contains = await getContains(key);
                                const mode = await detectModeByFilename(key);
                                files.push({ id: id++, path, type, contains, content, size: sizeof(content), edit: 0, mode });
                            }
                        }
                        outProject.files = files;
                    }
                    if (!outProject.meta) outProject.meta = {};
                    let baseName = (outProject.meta && outProject.meta.name && String(outProject.meta.name).trim()) || (filename?.replace(/\.[^/.]+$/, "").replace(/ /g, "_")) || `import_${Date.now()}`;
                    let name = baseName;
                    let c = 1;
                    while (existingNames.has(name)) name = `${baseName}(${c++})`;
                    outProject.meta.name = pathUtils.normalize(name);
                    outProject.meta.saved = true;
                    if (!isFinite(outProject.meta.mtime)) outProject.meta.mtime = 0;
                    if (!isFinite(outProject.meta.ctime)) outProject.meta.ctime = Date.now();
                    // Add the project to the project select element
                    options.elements.push({ value: name, text: clearSlashes(name).split("/").pop().replace(/_/g, " ")});
                    await api.saveProject(outProject);
                    existingNames.add(name);
                    importedNames.push(name);
                    res();
                } catch (e) {
                    failed.push(file);
                    failedMsg += `<br>- ${filename || i18n.unknown}: ${e.message || e.toString()}`;
                    rej("Import JSON parse/convert failed for ", filename || "unnamed file", e);
                }
            }));
        }
        await Promise.allSettled(promises);

        options.elements = options.elements.sort(sortByText);
        dropdown.project.clearOptions();
        dropdown.project.addOptions(options);
        if (selected) dropdown.project.setValue(selected);

        // Let the user choose to retry failed imports
        const fl = failed.length;
        if (fl) {
            const retry = await new Promise(res => {
                let out = tag({ div: { children: [{ h2: { html: `${i18n.project} ${i18n.import}` }}, { p: { 
                    html: i18n.importErrorMessages.replace(/%error%/, failedMsg) + i18n.projectImportFailMsg
                        .replace(/%this%/, fl === 1 ? i18n.this : i18n.these)
                        .replace(/%fl%/, fl)
                        .replace(/%project_s%/g, fl === 1 ? i18n.project : i18n.projects)
                        .replace(/%projectlist%/, `<ul><li>${failed.join("</li><li>")}</li></ul>`)
                }}, { div: { class: "flex-space-evenly", children: [{ button: { id: "import-fail-yes", text: i18n.yes }}, { button: { id: "import-fail-no", text: i18n.no }}]}}]}});
                showInfo({ msg: out });
                Id("import-fail-yes").onclick = () => res(1);
                Id("import-fail-no").onclick = () => res(0);
                bindEsc(() => res(0));
            });
            showInfo({ msg: "" });
            // If "yes" was chosen, retry the import of all failed files
            if (retry) await projectImport(failed, true, true);
        }
        if (!onlyReturn) {
            const l = importedNames.length;
            prompt(`<h2>Project Import</h2><div>${l} ${l === 1 ? i18n.project : i18n.projects}<div align=left><ul><li>${importedNames.join("</li><li>")}</li></ul></div><br> ${i18n.successfullyImported}!${failedMsg}</div>`, { canCancel: false });
        }
        resolve(options.elements.length - optionsLength);
    });
}

/**
 * Import files and add them to the current project.
 * It will read each file, determine its type based on its extension,
 * and add it to the appropriate entry in the project's file list.
 * 
 * @function fileImport(files)
 * @param files (Array<String>) The paths of the files to import.
 * 
 */

async function fileImport(filePaths, pr) {
    if (!filePaths || !filePaths.files) return;
    if (!pr) pr = currentProject() || newProjectObject();
    return await new Promise(async (rs, rj) => {
        blurContainer();
        let folder = filePaths.folder || "";
        if (folder && !folder.endsWith("/")) folder += "/";
        const fileList = filePaths.files;
        const basePath = folder ? posix(folder).split("/").filter(Boolean).pop() + "/" : pr?.siteRoot || "";
        const fLength = fileList.length;
        const emptyEntry = newProjectObject().files[0].content;
        const promises = [];
        pr.meta.siteRoot = basePath;
        let x, id;
        try {
            for (let i = 0; i < fileList.length; i++) {
                const file = fileList[i];
                promises.push(await new Promise(async (resolve, reject) => {
                    try {
                        let id = getFreeId(pr);
                        let content = await api.readFile(file);
                        const path = pathUtils.resolveRelativePath(file.replace(folder, ""), basePath);
                        const ending = path.split(".").pop().toLowerCase();
                        const mime = findMimetype(path) || "text/plain";
                        content = jsonParse(content);
                        let type = await getType(path, content);
                        const contains = await getContains(path, content);
                        const mode = await detectModeByFilename(path) || "ace/mode/text";
                        if (ending === "html" || ending === "htm") {
                            // If the project's entry file is empty save the first HTML file as entry file
                            let entryIndex = pr.files.findIndex(e => e.type === "entry");
                            const entry = pr.files[entryIndex] || null;
                            if (entry && entry.content === emptyEntry) {
                                type = "entry";
                                id = entry.id;
                                pr.files.splice(entryIndex, 1);
                            }
                        }
                        pr.files.push({ id, path, type, contains, content, size: sizeof(content), edit: 0, mode });
                        resolve();
                    } catch(err) {
                        reject(console.error(file, err));
                    }
                }));
            }
        } catch(err) {
            rj(err?.message || err.toString());
        }
        const timeout = setTimeout(() => rj({ error: "Promise Timeout in fileImport." }), 20000);
        const result = await Promise.allSettled(promises);
        clearTimeout(timeout);
        let msg = "";
        showInfo({ msg: `<div><h2>${i18n.newProjectFiles}</h2><p>${msg}${fLength} ${fLength == 1 ? i18n.file : i18n.files} ${i18n.added}.</p><div><button id="add-files-close">${i18n.ok}</button></div></div>` });
        Id("add-files-close").onclick = () => {
            showInfo({ msg: "" });
            rs(pr);
        };
    });
}

async function importWebsite(url, args) {
    return api.importWebsite(url, args);
}

export { importFolder, importFiles, importWebsite };