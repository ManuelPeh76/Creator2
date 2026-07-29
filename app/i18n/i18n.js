/**
 * @module i18n
 * @file i18n.js
 * 
 * @author ManuelPeh
 * @copyright © 2026 By Manuel Pelzer
 * @license MIT
 *
 * 
 * This module manages the application's localization.
 * It provides translations for various languages ​​and enables
 * dynamic switching between languages ​​at runtime.
 *
 * i18n.firstLetterIsLowercase = language string
 * i18n.FirstLetterIsUppercase = i18n methods/functions as listed below
 *
 * @description Internationalization module for multilingual support
 *
 * @function i18n.Set(lang) - Sets the active language and updates the global i18n data
 * @function i18n.Get(lang) - Retrieves the translation object for a specific language
 * @function i18n.ShowAddForm() - Displays a form for adding a new language
 * @function i18n.ShowEditForm() - Displays a form for chosing a custom-added language to edit
 * @function i18n.ShowRemovable() - Displays a form for removing custom-added languages
 *
 * @example
 * Set language to English
 * i18n.Set('en');
 * console.log(i18n.selectProject); // "Select project"
 *
 * @example
 * Retrieve and use the language with own variables
 * const germanTranslations = i18n.get('de');
 * console.log(germanTranslations.save); // "Save"
 *
 * @example
 * Add a new language
 *
 * i18n.ShowAddForm().then(e => {
 *    if (e.value === i18n.cancel) return false; // Cancel button was pressed
 *    const [available, newShort] = e; 
 *    const newLanguage = i18n.Get(newShort);    // Returns an object with the new language strings
 *    i18n.Set(newShort);                        // Activates the new language for use like i18n.string
 * });
 *
 * available = Array - Returns a list of all available languages
 * newShort = String - The short tag of the new language (e.g. "en" for english)
 * 
 */

let locales = {};
let fileList = {};
let available = [];
let resolve;
let _;
// Prepare a <div> element for showing the forms if requested
const div = document.createElement("div");
div.className = "i18n-modal";
div.id = "modal-language";
document.body.append(div);

function htmlChars(str) {
    try {
        return str.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    } catch (e) {
        return str;
    }
}

function cancelLanguageForm(canceled) {
    div.style.opacity = 0;
    setTimeout(() => {
        div.style.display = "none";
        div.innerHTML = "";
    }, 400);
    canceled && resolve && resolve(null);
}

function processLanguageAddForm() {
    let items = document.querySelectorAll(".language-add-input");
    let short =  document.querySelector(".language-add-short").value;
    const lang = {};
    items.forEach(item => {
        lang[item.dataset.key] = item.value || item.placeholder;
    });
    _.Available.add(short);
    api.saveFile(short + ".json", JSON.stringify(lang, null, 2), "localesPath").then(() => getFileList(true));
    const html = `<div style="text-align:center;padding:20px">${locales.addingOfLangSuccessful}<br><br><button id="lang-ok">${locales.ok}</button></div>`;
    div.innerHTML = html;
    document.getElementById("lang-ok").onclick = () => {
        cancelLanguageForm(false);
        resolve([short, { ..._, ...lang }]);
    };
}

function processLanguageEditForm() {
    const items = document.querySelectorAll(".language-edit-input");
    const short = document.querySelector(".short").value;
    const lang = {};
    items.forEach(item => {
        lang[item.dataset.key] = item.value || item.placeholder;
    });
    api.saveFile(short + ".json", JSON.stringify(lang, null, 2), "localesPath");
    const html = `<div style="text-align:center;padding:20px">${locales.editOfLangSuccessful}<br><br><button id="edit-lang-ok">${locales.ok}</button></div>`;
    div.innerHTML = html;
    document.getElementById("edit-lang-ok").onclick = () => {
        cancelLanguageForm(false);
        resolve([short, { ..._, ...lang }]);
    };
}

async function processLanguageRemoveForm() {
    const toRemove = [...document.querySelectorAll(".language-remove")].filter(e => e.checked);
    let removed = [];
    if (toRemove.length) {
        try {
            for (const item of toRemove) {
                removed.push(item.value);
                _.Available.delete(item.value);
                await api.removeFile(`${item.value}.json`, "localesPath");
            };
        } catch {}
        if (!_.Available.has(_.Active)) {
            _.Active = "en";
            locales = await _.Set("en");
        }
        const html = `<div style="text-align:center;padding:20px">${locales.removingOfLangSuccessful}<br><br><button id="edit-lang-ok">${locales.ok}</button></div>`;
        div.innerHTML = html;
        document.getElementById("edit-lang-ok").onclick = () => {
            cancelLanguageForm(false);
            resolve([removed, { ..._, ...locales }]);
        };
    } else {
        cancelLanguageForm(true);
    }
}

async function getFileList(force) {
    if (!force && Object.keys(fileList).length) return fileList;
    const list = await api.listLocales();
    list.forEach((e) => {
        const [name, file] = Object.entries(e)[0];
        _.Available.add(name);
        fileList[name] = file;
    });
    return fileList;
}

_ = {
    Available: new Set(),
    Active: (navigator.language || navigator.userLanguage || navigator.browserLanguage).substring(0, 2),

    async Set(active = _.Active) {
        const list = await getFileList();
        if (!_.Available.has(active)) return (console.error("No such language: " + active), locales);
        try {
            locales = JSON.parse(await api.loadFile(list[active]));
        } catch {
            locales = JSON.parse(await api.loadFile(list.en));
        }
        _.Active = active;
        return { ..._, ...locales };
    },
    async Get(active) {
        const list = await getFileList();
        let result;
        if (!_.Available.has(active)) return (console.error("No such language: " + active), locales);
        try {
            result = JSON.parse(await api.loadFile(list[active]));
        } catch {
            result = null;
        }
        return result;
    },
    ShowAddForm(active) {
        active = active || _.Active;
        return new Promise(res => {
            resolve = res;
            let list = `<style>.i18n-container input[type=text]{height:30px}</style><div class='i18n-container' style="position:relative"><div class='lang-buttons flex-space-evenly' style="z-index:1002;background-color:#7f8e83;position:sticky;left:0;top:0;right:0;width:100%;padding:10px;border-bottom:#000 1px solid;"><input type='button' id='lang-ok' value='${locales.save}'><input type='button' id='lang-cancel' value='${locales.cancel}'></div><div style="margin-top:10px;width:100%;display:flex;flex-direction:column;align-items:center;"><h1>${locales.addNewLanguage}</h1><br><div style="width:100%;border-bottom:#fff8 1px solid;text-align:center;padding-bottom:10px"><label style="display:inline;font-size: 14px;font-weight: bold">${locales.abbreviationOfTheNewLanguage}</label><div style="width:60px;display:inline-block"><input type="text" class="language-add-short" style="font-size:16px"></div></div>`;
            Object.entries(locales).forEach(([key, value]) => {
                list += `<span style="display: block; width: 90%; margin: 4px;"><label style="display: block; margin: 5px 0 0 5px; vertical-align: top; white-space: wrap;">${key}</label><span style="display: block; width:97%; vertical-align: top;"><input type="text" class="language-add-input" data-key="${key}" placeholder="${htmlChars(value)}"></span></span>`;
            });
            list += `</div></div>`;
            div.innerHTML = list;
            div.style.display = "block";
            div.style.opacity = 1;
            document.getElementById("lang-ok").onclick = processLanguageAddForm;
            document.getElementById("lang-cancel").onclick = cancelLanguageForm;
        });
    },
    ShowLangChooseForm() {
        return new Promise(res => {
            resolve = res;
            let list = `<div class="i18n-container"><h1>${locales.editLanguage}</h1><br>`;
            const shorts = [..._.Available].filter(e => e !== "en" && e !== "de");
            if (!shorts.length) {
                list += `<h4 style="padding:20px">${locales.noLanguageToEdit}</h4><div class='lang-buttons flex-space-evenly'><input type='button' id='lang-cancel' value='${locales.cancel}'></div>`;
                div.innerHTML = list;
                div.style.display = "block";
                div.style.opacity = 1;
                document.getElementById("lang-cancel").onclick = cancelLanguageForm;
                return;
            }
            list += `<table style="width: 97%; margin: 4px;"><tr><th width="100%" colspan="2">${locales.selectLanguageToEdit}</th></tr>`;
            shorts.forEach((key, index) => {
                list += `<tr><td align="right" width="20%" style="padding:10px"><input type="radio" data-key="${key}" name="lang-select" value="${htmlChars(locales[key] || key)}"></td><td align="left" width="*">${locales[key] || key}</td></tr>`;
            });
            list += `<tr><td colspan="2" class="lang-buttons flex-space-evenly"><input type="button" id="lang-ok" value="${locales.edit}"><input type="button" id="lang-cancel" value="${locales.cancel}"></td></tr></table>`;
            div.innerHTML = list;
            div.style.display = "block";
            div.style.opacity = 1;
            document.getElementById("lang-ok").onclick = () => {
                const selected = document.querySelector("input[name='lang-select']:checked");
                const key = selected?.dataset.key;
                if (selected) _.ShowEditForm(key);
            };
            document.getElementById("lang-cancel").onclick = cancelLanguageForm;
        });
    },
    ShowEditForm(short) {
        api.loadFile(fileList[short]).then(locale => {
            const lang = JSON.parse(locale);
            let list = `<div class='i18n-container' style="position:relative"><div class='lang-buttons flex-space-evenly' style="z-index:1002;background-color:#7f8e83;position:sticky;left:0;top:0;right:0;width:100%;padding:10px;border-bottom:#000 1px solid;"><input type='button' id='lang-ok' value='${locales.save}'><input type='button' id='lang-cancel' value='${locales.cancel}'></div><div style="margin-top:10px;width:100%;display:flex;flex-direction:column"><h1>${locales.editLanguage}: ${lang[short] || short}</h1><br><input type="hidden" class="short" value="${short}">`;
            Object.entries(lang).forEach(([key, value]) => {
                list += `<div style='display:flex;flex-direction:column;margin:0 10px'><label style='margin:5px 0 0 5px'>${key}</label><div style='width:inherit'><input type='text' class='language-edit-input' data-key='${key}' style='max-width:inherit;margin:0' value='${htmlChars(value)}'></div></div>`;
            });
            list += `</div></div>`;
            div.innerHTML = list;
            div.style.display = "block";
            div.style.opacity = 1;
            document.getElementById("lang-ok").onclick = processLanguageEditForm;
            document.getElementById("lang-cancel").onclick = cancelLanguageForm;
        });
    },
    ShowRemoveForm(active) {
        return new Promise(async res => {
            active = active || _.Active;
            let list;
            resolve = res;
            list = `<div class="i18n-container"><h1>${locales.removeLanguage}</h1><br>`;
            await getFileList();
            const available = [..._.Available].filter(e => e !== "de" && e !== "en");
            if (available.length){
                available.forEach(key => {
                    list += `<div style="margin: 4px; padding: 15px;">${key}<input type="checkbox" class="language-remove" value="${key}"> ${locales.remove}</div>`;
                });
                list += `<div class='lang-buttons flex-space-evenly'><input type='button' id='lang-ok' value='${locales.remove}'><input type='button' id='lang-cancel' value='${locales.cancel}'></div></div>`;
            } else list += `<h4 style="padding:20px">${locales.noLanguageToRemove}</h4><div class='lang-buttons flex-space-evenly'><input type='button' id='lang-cancel' value='${locales.cancel}'></div></div>`;
            div.innerHTML = list;
            div.style.display = "block";
            div.style.opacity = 1;
            if (document.getElementById("lang-ok")) document.getElementById("lang-ok").onclick = processLanguageRemoveForm;
            document.getElementById("lang-cancel").onclick = cancelLanguageForm;
        });
    }
}

export { _ as I18n };