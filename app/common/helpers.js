/**
 * @name Creator2
 * @module Helpers
 * 
 * @author ManuelPeh
 * @file helpers.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

import { findMimetype } from "./mimetypes.js";

let fn, oldKeyDown;
const Id = id => document.getElementById(id);
const jsonParse = str => { let json; try { json = JSON.parse(str); } catch { json = str; } return json; };
const jsonStringify = obj => obj && (Array.isArray(obj) || obj.constructor === Object) ? JSON.stringify(obj, null, 2) : obj;
const addDelegatedListener = (parent, type, child, callback) => parent.addEventListener(type, event => event.target.matches(child) && callback.call(event.target, event));
const each = (i, c) => { if (!i) return; try { i.constructor === Object ? Object.entries(i).forEach(([k, v], n) => c(k, v, n)) : [...i].forEach((k, n) => c(k, n)) } catch (e) { console.error(e) } };
const sortByName = (a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0;
const sortByValue = (a, b) => (a.dataset?.value || a.value).toLowerCase() < (b.dataset?.value || b.value).toLowerCase() ? -1 : (a.dataset?.value || a.value).toLowerCase() > (b.dataset?.value || b.value).toLowerCase() ? 1 : 0;
const sortByString = (a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
const sortByText = (a, b) => a.text.toLowerCase() < b.text.toLowerCase() ? -1 : a.text.toLowerCase() > b.text.toLowerCase() ? 1 : 0;
const sortByTextContent = (a, b) => a.textContent.toLowerCase() < b.textContent.toLowerCase() ? -1 : a.textContent.toLowerCase() > b.textContent.toLowerCase() ? 1 : 0;
const params = (() => { if(typeof window === "undefined") return;const q={};new URLSearchParams(window.location.search).entries().forEach(e => q[e[0]] = q[e[0]] ? typeof q[e[0]] === "string" ? [q[e[0]], e[1]] : [...q[e[0]], e[1]] : e[1]);return q;})();
const escFn = e => { if (e.key === "Escape") { fn && fn(); fn = null; document.onkeydown = oldKeyDown; oldKeyDown = null; }};
const bindEsc = f => { if (typeof f !== "function") return; fn = f; oldKeyDown = document.onkeydown || null; document.onkeydown = escFn; };
const hexStringToAscii = hex => hex.split(" ").map(h => String.fromCharCode(parseInt(h, 16))).join("").replace(/[\x00-\x1F\x7F]/g, ".");
const shortenLogUrl = url => url.startsWith("data:") ? "Data-URL" : url.startsWith("blob:") ? "Blob-URL" : url.length > 50 ? `'${url.substring(0, 47) + "..."}'` : `'${url}'`;
const posix = path => Array.isArray(path) ? path.map(p => p.replace(/\\/g, "/")) : typeof path === "string" ? path.replace(/\\/g, "/") : path;
const clearSlashes = path => posix(path).split("/").filter(Boolean).join("/");

async function getType(path) {
    if (path.endsWith("/")) return "folder";
    const mime = await findMimetype(path);
    if (!mime) return "other";
    if (mime.includes("image")) return "image";
    if (mime.includes("font")) return "font";
    if (mime.includes("html")) return "site";
    if (mime.includes("javascript")) return "script";
    if (mime.includes("module")) return "module";
    if (mime.includes("css")) return "stylesheet";
    if (mime.includes("application")) return "application";
    if (mime.includes("video")) return "video";
    if (mime.includes("audio")) return "audio";
    if (mime.includes("json")) return "json";
    if (mime.includes("plain") && (
        path.endsWith(".glsl") || 
        path.endsWith(".vert") || 
        path.endsWith(".frag")  || 
        path.endsWith(".geom")
    )) return "shader";
    if (mime.includes("text")) return mime.split("/")[1];
    return "text";
}

async function getContains(path) {
    if (path.endsWith("/")) return "object";
    const mime = await findMimetype(path);
    if (!mime) return "text";
    if (mime.includes("json")) return "object";
    if (mime.includes("image") || mime.includes("font")) return "datauri";
    if (mime.includes("application") || mime.includes("video") || mime.includes("audio")) return "bytearray";
    return "text";
}

function base64ToUint8Array(base64) {
    let binary;
    try {
        binary = atob(base64);
    } catch {}
    if (!binary) return base64;
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function uint8ArrayToBase64(uint8Array) {
    // Node.js
    if (typeof Buffer !== "undefined") return Buffer.from(uint8Array).toString("base64");
    // Browser
    let binary = "";
    for (const byte of uint8Array) binary += String.fromCharCode(byte);
    return btoa(binary);
}

function getFreeId(pr) {
    let x, id;
    for (const file of pr.files) if (file.id && file.id > x) x = file.id;
    const ids = new Array(x).fill(0);
    for (let i = 0; i < pr.files.length; i++) ids[pr.files[i].id] = 1;
    id = ids.findIndex(e => !e);
    if (!~id) id = pr.files.length;
    return `${id}`;
}

export { addDelegatedListener, base64ToUint8Array, uint8ArrayToBase64, bindEsc, clearSlashes, each, getFreeId, getType, getContains, hexStringToAscii, Id, jsonParse, jsonStringify, params, posix, shortenLogUrl, sortByName, sortByValue, sortByString, sortByText, sortByTextContent };