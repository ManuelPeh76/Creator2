import { i18n, newProject, saveProject, deleteProject, newFile, deleteFile, openExtern, exportJson, exportHtml, exportZip, loadWebsite, onAceMenu, checkAuto } from "../renderer.js";
import { importFiles, importFolder } from "../app/import.js";
import { showSettings } from "../settings/settings.js";

const contextmenuEntries = function() {
    return [
        ["separator"],
        [i18n.file, "menu_file", [
            [i18n.newFileFolder, "new_file", "", "", newFile],
            [i18n.deleteProjectFile, "remove_file", "", "", deleteFile],
        ]],
        [i18n.project, "menu_project", [
            [i18n.newProject, "new_project", "", "", newProject, "n"],
            [i18n.saveProject, "save_project", "", "", saveProject, "F6"],
            [i18n.loadProject, "load_project", "", "", importFiles, "F7"],
            [i18n.deleteProjectFile, "delete_project", "", "", deleteProject, "d"],
            [i18n.openExtern, "open_extern", "", "", openExtern, "o"],
        ]],
        [i18n.import, "menu_import", [
            [i18n.importWebsite, "download_from_url", "", "", loadWebsite],
            [i18n.importFiles, "upload_files", "", "", importFiles],
            [i18n.importFolder, "upload_folder", "", "", importFolder]
        ]],
        [i18n.export, "menu_export", [
            [i18n.exportJson, "export_json", "", "", exportJson, "j"],
            [i18n.exportHtml, "export_html", "", "", exportHtml, "h"],
            [i18n.exportZip, "export_zip", "", "", exportZip, "z"]
        ]],
        ["Ace Editor", "menu_ace", [
            [i18n.shortcuts, "show-keyboard-shortcuts", "", "", () => onAceMenu("shortcuts"), "k"],
            [i18n.settings, "show-settings-menu", "", "", () => onAceMenu("settings"), "s"],
            [i18n.commands, "open-command-pallete", "", "", () => onAceMenu("commands"), "c"],
            [i18n.search, "find", "", "", () => onAceMenu("find"), "f"],
            [i18n.findAndReplace, "replace", "", "", () => onAceMenu("replace"), "h"],
            [i18n.autoComplete, "toggle-autocompletion", "", "", () => onAceMenu("autocomplete"), "a"],
            [i18n.autoIndent, "toggle-autoindent", "", "", () => onAceMenu("indent"), "i"]
        ]],
        ["separator"],
        [i18n.chkAuto, "chck-auto", "", "", () => { document.getElementById("chk-auto").checked = !document.getElementById("chk-auto").checked; checkAuto(document.getElementById("chk-auto").checked ? true : false); }, "ö"],
        [i18n.appSettings, "settings", "", "", showSettings]
    ];
};

export { contextmenuEntries };