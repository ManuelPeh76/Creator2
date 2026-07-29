/**
 * @name Creator2
 * @exports Settings
 * 
 * @author ManuelPeh
 * @file settings.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

import { i18n, prompt, showInfo } from "../renderer.js";
import { tag } from "../app/tag.js";
import { each } from "../common/helpers.js";

const SETTINGS = {};
let CR_SETTINGS;

async function showSettings() {
    await loadSettings();
    const callback = async () => {
        const items = [...document.querySelectorAll(".setting-input")];
        each(items, item => {
            if (item.type === "checkbox") setting(item.id, !!item.checked);
            else setting(item.id, item.value);
        });
        await saveSettings();
    }
    const precall = () => {
        each(document.querySelectorAll(".setting-input"), el => el.type === "checkbox" && el.dataset?.checked === "true" && (el.checked = true));
    }
    const el = tag({ div: { html: `<h2>${i18n.settings}</h2><br><div id="settings-content"></div>`}});
    const container = el.querySelector("#settings-content");
    let content;
    each(SETTINGS, s => {
        const category = tag({ div: { class: "category", children: [{ h4: { text: s[0].toUpperCase() + s.slice(1) }}]}});
        each(SETTINGS[s], entry => {
            if (typeof entry.value === "boolean") {
                tag({ div: { style: "margin: 0 10px", children: [{ label: { style: "display: flex; gap: 15px;place-items: baseline;", for: entry.key, children: [{ input: { type: "checkbox", id: entry.key, class: "setting-input", data: { checked: entry.value }}}, { span: { text: entry.description }}]}}]}, parent: category});
            } else tag({ div: { children: [{ label: { for: entry.key, children: [{ text: entry.description }, { input: { type: "text", class: "setting-input", value: entry.value, id: entry.key }}]}}]}, parent: category});
        });
        tag({ br: {}, parent: category });
        container.append(category);
    });
    prompt(el, { callback, precall });
}

async function loadSettings() {
    CR_SETTINGS = CR_SETTINGS || await api.loadSettings();
    each(CR_SETTINGS, (a, b) => {
        SETTINGS[a] = b.map(e => ({ key: e.key, value: e.value, description: i18n[e.description] }));
    });
}

async function saveSettings() {
    const settings = structuredClone(SETTINGS);
    each(settings, s => {
        each(settings[s], (t, i) => {
            const el = Object.entries(i18n).find(e => typeof e[1] === "string" && e[1] == t.description);
            settings[s][i].description = el[0];
        });
    });
    CR_SETTINGS = settings;
    await api.saveSettings(settings);
}

function setting(name, value) {
    const settings = Object.keys(SETTINGS);
    for (let i = 0; i < settings.length; i++) {
        const entry = SETTINGS[settings[i]].findIndex(e => e.key === name);
        if (entry > -1) {
            if (typeof value === "undefined") return SETTINGS[settings[i]][entry].value || undefined;
            return (SETTINGS[settings[i]][entry].value = value);
        }
    }
    if (!SETTINGS.custom) SETTINGS.custom = [];
    SETTINGS.custom.push({ key: name, value: value || null, description: null });
     
}

export { SETTINGS, showSettings, setting, saveSettings, loadSettings };