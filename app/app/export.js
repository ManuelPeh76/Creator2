/**
 * @name Creator2
 * @module Export
 * 
 * @author ManuelPeh
 * @file export.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

import { i18n, currentProject, jszipSource, createHtml, showForm, showInfo, pickSavePath } from "../renderer.js";
import { tag } from "./tag.js";

const api = window.api;

async function exportJson() {
    const project = structuredClone(currentProject());
    if (project.indices) delete project.indices;
    const result = await api.saveFile(project.meta.name.replace(/ /g, "_") + ".json", JSON.stringify(project, null, 2)) || {};
    return result.ok ? { ok: true, filePath: result.filePath } : result.canceled ? { canceled: true } : { error: result.error };
}


async function exportHtml(pr) {
    if (pr instanceof Event) pr = currentProject();
    if (!pr.meta.name) return;
    const result = await api.saveFile(pr.meta.name.replace(/ /g, "_") + ".html", await api.createPreview(await createHtml(pr)));
    return result.ok ? { ok: true, filePath: result.filePath } : result.canceled ? { canceled: true } : { error: result.error };
}

async function exportZip() {
    const promises = [];
    const both = i18n.both[0].toUpperCase() + i18n.both.slice(1);

    const script = tag({ script: { src: jszipSource, onload: async () => {

        const zip = new JSZip();
        const err = [];

        const callback = async ({ folderPath, choice }) => {
            showInfo({ msg: `<div><h2>${i18n.zipExport}</h2><p>${i18n.creatingZip}, ${i18n.oneMomentPlease}...</p><div></div></div>` });
            const targetPath = folderPath;
            const { list } = await api.listProjects();
            for (const f of list) {
                const project = await api.loadProject(f.name);
                if (!project) continue;
                promises.push(await new Promise(async resolve => {
                    showInfo({ msg: `<div><h2>${i18n.zipExport}</h2><p>Preparing...</p><br><div>Collecting data for '${f.name.replace(/_/g, " ")}'</div>`, fixWidth: 500 });
                    try {
                        if (choice.includes('json')) zip.file(`json/${f.name}.json`, JSON.stringify(project, null, 2));
                        if (choice.includes("html")) {
                            const html = await api.createPreview(await createHtml(project));
                            zip.file(`html/${f.name}.html`, html);
                        }
                    } catch(e) { err.push(`"${f.name}":<br>${e.toString()}`); }
                    resolve();
                }));
            }
            await Promise.all(promises);
            const content = await zip.generateAsync({
                type: "uint8Array",
                compression: "DEFLATE",
                compressionOptions: { level: 6 }
            }, function (data) {
                showInfo({ msg: `<div><h2>${i18n.zipExport}</h2><p>${i18n.buildingZipArchive} (${Math.floor(data.percent)} %)</p><br><div>${i18n.compressing} ${data.currentFile?.substring(data.currentFile.lastIndexOf("/") + 1).split(".")[0].replace(/_/g, " ")}</div>`, fixWidth: 500 });
            });
            const localDate = new Date(Date.now()).toLocaleString();
            const date = localDate.split(",")[0].split(".").map(e => e < 10 ? "0" + e : e).join("") +  "_" + localDate.split(",")[1].split(":").map(e => e.trim()).join("");
            const filePath = `export_${choice.includes("json") ? "json_" : ""}${choice.includes("json") && choice.includes("html") ? "and_" : ""}${choice.includes("html") ? "html_" : ""}${date}.zip`;
            await api.saveFile(filePath, content, folderPath);
            showInfo({ msg: i18n.zipFinishMessage.replace(/%err%/, err.length ? i18n.errorsHappened.replace(/%err%/, err.join("<br><br>")) : "") });
            document.getElementById("zip_ok").onclick = () => showInfo({ msg: "" });
            return { ok: true, filePath: `${folderPath}${folderPath.includes("\\") ? "\\" : "/"}${filePath}` };
        };

        const abort = () => showInfo({ msg: "" });

        const form = [[{
            type: "radio",
            id: "export-json",
            name: "export-name",
            class: "export-btn",
            value: `${i18n.as} JSON`
        }, {
            type: "radio",
            id: "export-html",
            name: "export-name",
            class: "export-btn",
            value: `${i18n.as} HTML`
        }, {
            type: "radio",
            id: "export-jsonhtml",
            name: "export-name",
            class: "export-btn",
            value: both
        }, {
            type: "space"
        }, {
            type: "space",
            text: "Choose a target folder"
        }, {
            type: "button",
            id: "dir-btn",
            class: "dir-btn",
            value: `${i18n.browse}...`,
            callback: async () => {
                const folder = await api.setCustomFolder();
                if (folder) document.getElementById("folder-text").textContent = folder;
            }
        }, {
            type: "html",
            id: "folder-text",
            style: "display:inline-block;padding-left:5px;font-size:12px;width:100px",
            value: ""
        }, {
            type: "space"
        }], [{
            type: "button",
            id: "dir-btn-ok",
            class: "result-btn",
            value: i18n.ok,
            callback: () => {
                const folderText = document.getElementById("folder-text");
                const choice = document.querySelector(".export-btn:checked").id.split("-")[1];
                const dirBtn = document.getElementById("dir-btn");
                const folderPath = folderText.textContent;
                if (!folderPath) {
                    dirBtn.classList.add("blink");
                    setTimeout(() => dirBtn.classList.remove("blink"), 1500);
                    return;
                }
                callback({ folderPath, choice });
            }
        }, {
            type: "button",
            id: "dir-btn-cancel",
            class: "result-btn",
            value: i18n.cancel,
            callback: abort
        }]];

        showForm(i18n.zipExport, i18n.howProjectsShouldBeExported, form, null, null, 500);

    }}, parent: document.body });
}

export { exportJson, exportHtml, exportZip };
