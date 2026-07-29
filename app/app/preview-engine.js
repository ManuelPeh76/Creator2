/**
 * @name Creator2
 * @module Preview_Engine
 * 
 * @author ManuelPeh
 * 
 * @file preview-engine.js
 * @abstract Virtual Browser Runtime Layer
 * 
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 *
 */

import { findMimetype } from "../common/mimetypes.js";
import { jsonStringify, base64ToUint8Array, getType, getContains, shortenLogUrl } from "../common/helpers.js";
import { sizeof } from "../common/sizeof.js"; 

const _CR_ = window.__CreatorRuntime__;
const debug = window.__CreatorDebug__;

const RESOLVER_RESOURCE = "resource";
const RESOLVER_MODULE = "module";
const RESOLVER_DOCUMENT = "document";

let activeRenderId = 0;
let Iframe = null;
let observerDebounce = null;
let hadStartup = null;

function log() {
    if (!window.debug) return;
    for (const arg of [...arguments]) console.log(arg);
}

async function renderDocument(html, path) {
    const t = performance.now();
    Iframe = await resetPreviewIframe();
    const renderId = ++activeRenderId;
    const basePath = normalizeProjectPath(path);
    log("[Prewiew Engine] Rendering Document");
    const parsed = (new DOMParser()).parseFromString(html, "text/html");
    blockExecutableScripts(parsed);
    // Rewrite Elements: First pass
    rewriteElements(parsed, basePath);
    
    Iframe.onload = async () => {
        if (renderId !== activeRenderId) return;
        const doc = Iframe.contentDocument;
        const win = Iframe.contentWindow;
        await installRuntimeHooks(win, doc, basePath, renderId);
    };
    Iframe.srcdoc = "<!doctype html>\n" + parsed.documentElement.outerHTML;
    log("[Preview Engine] Document rendered in " + (performance.now() - t).toFixed(1) + "ms.");
}

async function installRuntimeHooks(win, doc, basePath, renderId = activeRenderId) {
    const t = performance.now();
    log("[Preview Engine] Installing runtime hooks.");
    if (renderId !== activeRenderId) return;
    ensureBaseTag(doc, basePath);
    interceptHistory(win);
    overrideWorker(basePath, win);
    overrideFetch(basePath, win);
    overrideXHR(basePath, win);
    overrideJQueryAjax(basePath, win);
    interceptElementProp(win, basePath);
    interceptMarkupInsertion(win, basePath);
    interceptCSSOM(win, basePath);
    interceptLinks(doc, basePath);
    interceptScriptSrc(win, basePath);
    interceptIframeSrc(win, basePath, renderId);
    interceptAudioSrc(win, basePath);
    interceptVideoSrc(win, basePath);
    interceptImageSrc(win, basePath);
    interceptFormSubmit(win, basePath);
    interceptAudioConstructor(win, basePath);
    try { await executeScripts(doc.documentElement, doc); } catch(e) { console.error(e); }
    if (renderId !== activeRenderId) return;
    // Rewrite Elements: Second pass!
    rewriteElements(doc, basePath);
    runBlockedScripts(doc);
    if (renderId !== activeRenderId) return;
    triggerDomEvents(win);
    observe(doc, basePath, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src", "srcdoc", "href", "poster", "data", "action", "srcset", "style"]
    }, renderId);
    log(`[Preview Engine] Observer active.`, `[Preview Engine] Runtime hooks installed in ${(performance.now() - t).toFixed(1)}ms.`);
}

function interceptHistory(win) {
    const history = win.history;
    if (!history || history.__creatorHistoryRuntime__) return;
    history.__creatorHistoryRuntime__ = true;

    for (const method of ["pushState", "replaceState"]) {
        const original = history[method];
        if (typeof original !== "function") continue;

        history[method] = function(state, title, url) {
            try {
                return original.call(this, state, title, url);
            } catch (error) {
                const isVirtualHistoryError = error?.name === "SecurityError" || /insecure|origin|URL|scheme|hierarchical/i.test(error?.message || "");
                if (!isVirtualHistoryError) throw error;
                // Some imported SPAs update their URL state from inside srcdoc/blob/file
                // contexts. Browsers can reject that with a SecurityError. In Creator's
                // virtual runtime this must not crash the project, so keep the requested
                // URL as virtual state and swallow only this history-navigation failure.
                this.__creatorVirtualUrl__ = String(url || "");
                log(`[Preview Engine] history.${method} virtualized: ${url}`, error);
                return null;
            }
        };
    }
}

function observe(doc, base, args, renderId = activeRenderId) {
    const pending = new Set();
    const observer = new MutationObserver(mutations => {
        if (renderId !== activeRenderId) return observer.disconnect();
        for (const mutation of mutations) {
            if (mutation.type === "attributes") {
                pending.add(mutation.target);
                continue;
            }
            for (const node of mutation.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) pending.add(node);
            }
        }
        if (!pending.size) return;
        if (observerDebounce) clearTimeout(observerDebounce);
        observerDebounce = setTimeout(() => {
            if (renderId !== activeRenderId) return observer.disconnect();
            for (const node of pending) rewriteElements(doc, base, node);
            log(`[Preview Engine] Observer detected ${pending.size} attribute change${pending.size === 1 ? "" : "s"}.`);
            pending.clear();
        }, 300);
    });
    observer.observe(doc, args);
}

function triggerDomEvents(win) {
    const doc = win.document;
    const events = [["DOMContentLoaded", true], ["load", false]];

    function safeCall(fn, ev) {
        try {
            fn();
        } catch (error) {
            log(`[Preview Engine][Error] '${ev}' event handler failed.`, error);
        }
    }

    for (const [event, bubbles] of events) {
        log(`[Preview Engine] Event '${event}' triggered.`);
        safeCall(() => win.dispatchEvent(new win.Event(event, { bubbles })), event);
        safeCall(() => typeof win[`on${event.toLowerCase()}`] === "function" && win[`on${event.toLowerCase()}`](), `on${event.toLowerCase()}`);
    }
}

function findPropertyDescriptor(win, proto, property) {
    let desc = null;
    while (proto && !(desc = win.Object.getOwnPropertyDescriptor(proto, property))) {
        proto = win.Object.getPrototypeOf(proto);
    }
    return desc;
}

function buildAssetIndex(assets = _CR_._assets_) {
    if (!hadStartup) {
        log("#######################################\n#      Creator2's Preview Engine      #\n#                                     #\n# ©2026 by Manuel Pelzer, MIT License #\n#######################################\n");
        hadStartup = true;
    } else log(`\n------------- [ New Document ] -------------`);
    const t = performance.now();
    const map = new Map();
    Object.entries(assets).forEach(([path, asset]) => {
        let { content, type, contains } = asset;
        const resolved = normalizeProjectPath(path);
        if (contains === "bytearray") {
            content = base64ToUint8Array(content);
            if (typeof content === "string") contains = "text";
        }
        map.set(resolved, { content, type, contains });
    });
    log(`\n[Preview Engine] Built Asset Index (${map.size} entr${map.size !== 1 ? "ies" : "y"}) in ${(performance.now() - t).toFixed(1)}ms.`);
    return map;
}

function resolveAsset(path) {
    if (!path) return null;
    if (isExternalUrl(path)) return null;
    path = normalizeProjectPath(path);
    if (_CR_._assetIndex_.has(path)) return path;
    // Directory index fallback
    if (path.endsWith("/")) {
      const indexPath = path + "index.html";
      if (_CR_._assetIndex_.has(indexPath)) return indexPath;
    }
    // Try implicit index
    const implicit = path + "/index.html";
    if (_CR_._assetIndex_.has(implicit)) return implicit;
    return null;
}

function overrideFetch(base, win) {
    const originalFetch = win.fetch;
    win.fetch = async function (input, init = {}) {
        const t = performance.now();
        const method = (init.method || "GET").toUpperCase();
        const url = input?.href || input?.url || input;
        const resolved = resolveRequestPath(url, base);
        const path = resolveAsset(resolved);
        debug.requests.push("Fetch: " + url);
        let response = null;
        if (path && _CR_._assetIndex_.has(path)) {
            log(`[Preview Engine] Fetch request '${url}' found in assets.`);
            const { content, type, contains } = _CR_._assetIndex_.get(path);
            const mime = init.headers?.["Content-Type"] || findMimetype(path);
            // HEAD support  
            if (method === "HEAD") {
                return new win.Response(null, { status: 200, headers: { "Content-Type": mime }});
            }
            let body;
            if (contains === "bytearray") body = content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength);
            else if (contains === "datauri") body = await (await originalFetch(content)).arrayBuffer();
            else body = content;
            return new win.Response(body, { status: 200, headers: { "Content-Type": mime }});
        }
        return originalFetch.call(this, input, init);
    };
}

function overrideXHR(base, win) {
    const originalXHR = win.XMLHttpRequest;
    function _XHR() {
      this._xhr = new originalXHR();
      this.responseType = "";
      this.onreadystatechange = null;
      this.onload = null;
      this.onloadend = null;
      this.onprogress = null;
      this.onerror = null;
      this.readyState = 0;
      this.status = 0;
      this._this = this;
    }
    _XHR.prototype.open = function (method, url) {
        this._method = method.toUpperCase();
        this.__url = url;
        this._url = resolveRequestPath(url, base);
        this.readyState = 1;
        debug.requests.push("XMLHttpRequest: " + url);
    };
    _XHR.prototype.setRequestHeader = function(name, value) {
        if (!this._headers) this._headers = {};
        this._headers[name] = value;
    };
    _XHR.prototype.getAllResponseHeaders = function() {
        if (this._headersString) return this._headersString;
        return "Content-Type: " + (this._mime || "text/plain") + "\r\n";
    };
    _XHR.prototype.getResponseHeader = function(name) {
        if (!name) return null;
        name = name.toLowerCase();
        if (name === "content-type") return this._mime || "text/plain";
        return null;
    };
    _XHR.prototype.send = async function () {
        const t = performance.now();
        let content, type, contains;
        let path = resolveAsset(this._url);
        if (path) {
            let obj = _CR_._assetIndex_.get(path);
            content = obj.content;
            type = obj.type;
            contains = obj.contains;
            const mime = findMimetype(path);
            this._mime = mime;
            this._headersString = `Content-Type: ${mime}\r\n`;
            setTimeout(async () => {
                this.readyState = 4;
                this.status = 200;
                if (this._method === "HEAD") this.response = null;
                else {
                    let data;
                    if (contains === "bytearray") data = content.buffer;
                    else if (typeof content === "string" && content.startsWith("data:")) {
                        const r = await fetch(content);
                        data = await r.arrayBuffer();
                    } else data = content;
                    if (this.responseType === "arraybuffer") {
                        this.response = data;
                    } else if (this.responseType === "blob") {
                        this.response = new Blob([data], { type: mime });
                    } else {
                        this.responseText = typeof data === "string" ? data : typeof data === "object" ? jsonStringify(data) : new TextDecoder().decode(data);
                        this.response = this.responseType === "json" ? JSON.parse(this.responseText) : this.responseText;
                    }
                }
                this._trigger("readystatechange");
                this._trigger("progress");
                this._trigger("load");
                this._trigger("loadend");
            }, 0);
            log(`[Preview Engine] XHR API request '${this.__url}' processed in ${(performance.now() - t).toFixed(1)}ms.`);
            return;
        }
        const xhr = this._xhr;
        xhr.open(this._method, isExternalUrl(this.__url) ? this.__url : this._url);
        xhr.responseType = this.responseType;
        xhr.onreadystatechange = this.onreadystatechange;
        xhr.onerror = this.onerror;
        xhr.onprogress = this.onprogress;
        xhr.onloadend = this.onloadend;
        if (this._headers) for (const k in this._headers) xhr.setRequestHeader(k, this._headers[k]);
        xhr.send();
    };
    _XHR.prototype._trigger = function (type) {
        if (this[`on${type}`]) this[`on${type}`].call(this);
    };
    win.XMLHttpRequest = _XHR;
}

function overrideWorker(base, win) {
    const OriginalWorker = win.Worker;
    win.Worker = function(url, options) {
        if (url.startsWith("data:") || url.startsWith("blob:")) return new OriginalWorker(url, options);
        const t = performance.now();
        const cachedUrl = _CR_._blobCache[url];
        if (cachedUrl) return new OriginalWorker(cachedUrl, options);
        const asset = resolveAsset(resolveRequestPath(url, base));
        if (asset) {
            let { content, type, contains } = _CR_._assetIndex_.get(asset);
            if (contains === "bytearray") content = new TextDecoder().decode(content);
            const needsSelfWrapper = !content.includes("globalThis");
            const wrappedSource = needsSelfWrapper ? `/* creator worker wrapper */\nconst self = globalThis;\n\n${content}\n/* end worker */\n` : content;
            const blob = new Blob([wrappedSource], { type: "application/javascript" });
            const blobUrl = URL.createObjectURL(blob);
            _CR_._blobCache_[url] = blobUrl;
            _CR_._blobMeta_.set(blobUrl, { basePath: url });
            debug.blobs.push(`Worker: ${url} => ${blobUrl}`);
            log(`[Preview Engine] New Worker for URL '${url}' created in ${(performance.now() - t).toFixed(1)}ms.`);
            return new OriginalWorker(blobUrl, options);
        }
        return new OriginalWorker(url, options);
    };
}

function overrideJQueryAjax(base, win) {
    if (!win.jQuery || !win.jQuery.ajax) return;
    const originalAjax = win.jQuery.ajax;
    const map = _CR_._assetIndex_;

    function runScript(code) {
        if (win.jQuery.globalEval) win.jQuery.globalEval(code);
        else (0, win.eval)(code);
    }
    
    win.jQuery.ajax = win.$.ajax = function (options) {
        const t = performance.now();
        if (typeof options === "string") options = { url: options };
        const dataType = (options.dataType || "").toLowerCase();
        // Nur script / jsonp behandeln
        if (dataType !== "script" && dataType !== "jsonp") return originalAjax.call(this, options);
        const resolved = resolveRequestPath(options.url, base);
        const path = resolveAsset(resolved);
        debug.requests.push(`Ajax: ${options.url} => ${path}`);
        if (!path) return originalAjax.call(this, options);
        const { content, type, contains } = map.get(path);
        setTimeout(() => {
          try {
            let code;
            if (type === "script") runScript(content);
            else code = JSON.parse(content);
            if (options.success) {
              options.success.call(win, code, "success", null);
            }
          } catch (err) {
            if (options.error) {
              options.error.call(win, null, "error", err);
            }
          }
        }, 0);
        log(`[Preview Engine] Ajax request ${shortenLogUrl(path)} processed in ${(performance.now() - t).toFixed(1)}ms.`);
        return { readyState: 4, status: 200, abort() {} };
      };
}

function getAssetEntry(path) {
    const assetPath = resolveAsset(path);
    return assetPath ? { path: assetPath, asset: _CR_._assetIndex_.get(assetPath) } : null;
}

function runBlockedScripts(doc) {
    const scripts = [...doc.querySelectorAll('script[type="creator-blocked"]')];
    if (scripts.length) log(`[Preview Engine] Executing ${scripts.length} blocked script${scripts.length !== 1 ? "s" : ""}.`);
    for (const oldScript of scripts) {
        const script = doc.createElement("script");
        if (oldScript.dataset.creatorType) script.setAttribute("type", oldScript.dataset.creatorType || "text/javascript");
        if (oldScript.src) script.setAttribute("src", oldScript.getAttribute("src"));
        else script.textContent = oldScript.textContent;
        oldScript.replaceWith(script);
    }
}

function blockExecutableScripts(doc) {
    const scripts = [...doc.querySelectorAll("script")];
    if (scripts.length) log(`[Preview Engine] Blocking the execution of ${scripts.length} script${scripts.length !== 1 ? "s" : ""}.`);
    for (const script of scripts) {
        if (script.dataset.creatorRuntime) continue;
        script.dataset.creatorType = script.getAttribute("type") || "text/javascript";
        script.setAttribute("type", "creator-blocked");
    }
}

async function resetPreviewIframe() {
    log("[Preview Engine] Creating fresh preview.");
    const blobs = Object.values(_CR_._blobCache_);
    if (blobs.length) log(`[Preview Engine] Cleaning ${blobs.length} Blob${blobs.length !== 1 ? "s" : ""}.`);
    blobs.forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
    });
    _CR_._blobCache_ = {};
    _CR_._blobMeta_ = new Map();
    const oldIframe = window.iframe;
    if (oldIframe?.contentWindow) {
        try { oldIframe.contentWindow.stop(); } catch {}
    }
    const newIframe = oldIframe.cloneNode(false);
    oldIframe.replaceWith(newIframe);
    window.iframe = newIframe;
    return newIframe;

}

function ensureBaseTag(doc, basePath){
    
    let base = doc.head.querySelector("base");
    if (!base){
        base = doc.createElement("base");
        doc.head.prepend(base);
    }
    let dir = basePath.split("/").slice(0, -1).join("/");
    if (dir) dir += "/";
    base.setAttribute("href", dir || "./");
    log(`[Preview Engine] The base path is '${dir || "./"}'.`);
}

function rewriteElements(doc, base, node) {
    
    const t = performance.now();
    let count = 0;
    const attributes = ["src", "srcdoc", "href", "poster", "data", "action"];
    const selector = attributes.map(attr => `[${attr}]`).join(",");
    const elements = [];
    const ownerDoc = doc.nodeType === Node.DOCUMENT_NODE ? doc : doc.ownerDocument;
    if (node) {
        if (node.matches?.(selector)) elements.push(node);
        if (node.querySelectorAll) elements.push(...node.querySelectorAll(selector));
    }
    else {
        if (doc.matches?.(selector)) elements.push(doc);
        elements.push(...doc.querySelectorAll(selector));
    }
    for (const el of elements){
        for (const attr of attributes) {
            if (el && el.tagName === "BASE") continue;
            if (el && !el.hasAttribute(attr)) continue;
            const val = el.getAttribute(attr);
            
            if (val == null || val.startsWith("#") || val.startsWith("?") || isExternalUrl(val) || isBlob(val)) continue;
            if (el.tagName === "IFRAME" && (attr === "src" || attr === "srcdoc")) {
                if (attr === "srcdoc" && el.__creatorManagedSrcdoc__) continue;
                const liveWindow = el.ownerDocument?.defaultView;
                if (liveWindow) attr === "src" ? (el.src = val) : (el.srcdoc = val);
                count++;
                continue;
            }
            const resolved = resolveRequestPath(val, base);
            if (isExternalUrl(resolved) || isBlob(resolved)) continue;
            const resolver = el.tagName === "IFRAME" ? RESOLVER_DOCUMENT : RESOLVER_RESOURCE;
            const resourceUrl = resolveVirtualUrl(val, { base, resolver });
            if (!resourceUrl || resourceUrl === val) continue;
            if (resolved !== val) log(`[Preview Engine] ${attr === "src" || attr === "href" ? "Resolving relative path" : `Rewriting '${attr}' attribute`} of <${el.tagName.toLowerCase()}> element\n                 from ${shortenLogUrl(val)} to ${shortenLogUrl(resolved)}.`);
            count++;
            if (el.tagName === "SCRIPT" && attr === "src"){
                const newScript = ownerDoc.createElement("script");
                for (const oldAttr of el.attributes) newScript.setAttribute(oldAttr.name, oldAttr.value);
                newScript.src = resourceUrl;
                el.replaceWith(newScript);
            } else el.setAttribute(attr, resourceUrl);
        }
    }
    const svgImages = doc.querySelectorAll("image");
    svgImages.forEach(el => {
        let  attr = "xlink:href";
        let src = el.getAttribute(attr);
        if (!src) {
            attr = "href";
            src = el.getAttributeNS("http://www.w3.org/1999/xlink", attr);
        }
        if (!src || isExternalUrl(src) || isBlob(src)) return;
        const resolved = resolveVirtualUrl(src, { base, resolver: RESOLVER_RESOURCE });
        if (resolved && resolved !== src) {
            count++;
            el.setAttribute(attr, resolved);
            el.setAttributeNS("http://www.w3.org/1999/xlink", "href", resolved);
        }
    });
    count += rewriteSrcsets(doc, base);
    count += rewriteInlineStyles(doc, base);
    for (const style of doc.querySelectorAll("style")) {
        const oldValue = style.textContent;
        const newValue = rewriteCssUrls(oldValue, base).css;
        if (newValue !== oldValue) {
            count++;
            style.textContent = newValue;
        }
    }
    if (count && !node) log(`[Preview Engine] Element rewriting done. Summary: ${count} source${count !== 1 ? "s" : ""} rewritten in ${(performance.now() - t).toFixed(1)}ms.`);
}

function rewriteSrcsets(doc, base) {
    let srcsetCount = 0, count = 0;
    for (const el of doc.querySelectorAll("[srcset]")) {
        const oldValue = el.getAttribute("srcset");
        const { value: newValue, count: rewritten } = rewriteSrcsetValue(oldValue, base);
        count += rewritten;
        if (newValue !== oldValue) el.setAttribute("srcset", newValue);
        srcsetCount++;
    }
    if (srcsetCount && count) log(`[Preview Engine] ${count} source${count !== 1 ? "s" : ""} rewritten in ${srcsetCount} source set${srcsetCount !== 1 ? "s" : ""}.`);
    return count;
}

function rewriteSrcsetValue(srcset, base) {
    let count = 0;
    if (!srcset) return { value: srcset, count };
    const value = String(srcset).split(",").map(part => {
        const [urlPart, size] = part.trim().split(/\s+/, 2);
        const resourceUrl = resolveVirtualUrl(urlPart, { base, resolver: RESOLVER_RESOURCE });
        return resourceUrl && resourceUrl !== urlPart ? (count++, `${resourceUrl}${size ? ` ${size}` : ""}`) : part.trim();
    }).join(", ");
    return { value, count };
}

function rewriteInlineStyles(doc, base) {
    let count = 0;
    for (const el of doc.querySelectorAll("[style]")) {
        const oldValue = el.getAttribute("style");
        const newValue = rewriteCssUrls(oldValue, base).css;
        if (newValue !== oldValue) {
            el.setAttribute("style", newValue);
            count++;
        }
    }
    if (count) log(`[Preview Engine] ${count} style attribute${count !== 1 ? "s" : ""} rewritten.`);
    return count;
}

function rewriteCssUrls(css, base) {
    if (!css) return css;
    css = String(css);
    let count = 0;

    css = css.replace(/@import\s+(url\(\s*)?(['"]?)([^'")\s;]+)\2(\s*\))?/gi, (m, prefix = "", quote = "", link, suffix = "") => {
        if (isExternalUrl(link)) return m;
        const resourceUrl = resolveVirtualUrl(link, { base, resolver: RESOLVER_RESOURCE });
        if (!resourceUrl || resourceUrl === link) return m;
        count++;
        return `@import ${prefix || ""}${quote}${resourceUrl}${quote}${suffix || ""}`;
    });

    css = css.replace(/url\((['"]?)([^'")]+)\1\)/gi, (m, quote, link) => {
        if (isExternalUrl(link)) return m;
        const resourceUrl = resolveVirtualUrl(link, { base, resolver: RESOLVER_RESOURCE });
        return resourceUrl && resourceUrl !== link ? (count++, `url(${quote}${resourceUrl}${quote})`) : m;
    });

    if (count) log(`[Preview Engine] ${count} CSS URL${count !== 1 ? "s" : ""} rewritten.`);
    
    return { css, count };
}

function rewriteHtmlMarkup(win, html, base, innerDesc) {
    if (typeof html !== "string" || !html) return html;
    if (!innerDesc?.set || !innerDesc?.get) return html;
    if (!/\b(?:src|srcdoc|href|poster|data|action|srcset|style)\s*=|<style[\s>]/i.test(html)) return html;
    const template = win.document.createElement("template");
    innerDesc.set.call(template, html);
    rewriteElements(template.content, base);
    return innerDesc.get.call(template);
}

function interceptMarkupInsertion(win, base) {
    const proto = win.Element?.prototype;
    if (!proto || proto.__creatorMarkupRuntime__) return;
    proto.__creatorMarkupRuntime__ = true;

    const innerDesc = findPropertyDescriptor(win, proto, "innerHTML");
    const outerDesc = findPropertyDescriptor(win, proto, "outerHTML");
    const originalInsertAdjacentHTML = proto.insertAdjacentHTML;

    const contextualBase = element => element?.__creatorBasePath__ || base;

    if (innerDesc?.set && innerDesc?.get) {
        win.Object.defineProperty(proto, "innerHTML", {
            set(html) {
                return innerDesc.set.call(this, rewriteHtmlMarkup(win, html, contextualBase(this), innerDesc));
            },
            get() {
                return innerDesc.get.call(this);
            }
        });
    }

    if (outerDesc?.set && outerDesc?.get) {
        win.Object.defineProperty(proto, "outerHTML", {
            set(html) {
                return outerDesc.set.call(this, rewriteHtmlMarkup(win, html, contextualBase(this), innerDesc));
            },
            get() {
                return outerDesc.get.call(this);
            }
        });
    }

    if (typeof originalInsertAdjacentHTML === "function") {
        proto.insertAdjacentHTML = function(position, html) {
            return originalInsertAdjacentHTML.call(this, position, rewriteHtmlMarkup(win, html, contextualBase(this), innerDesc));
        };
    }
}

function isScript(entry) {
    const { type, contains } = entry.asset;
    return contains === "text" && type === "script" && !isModule(entry);
}

function isStylesheet(entry) {
    const { type, contains } = entry.asset;
    return contains === "text" && type === "stylesheet";
}

function isModule(entry) {
    let { content, contains, type } = entry.asset;
    const path = entry.path;
    if (contains === "text" && type === "module") return true;
    if (typeof content !== "string") return false;
    if (path.includes(".") && path.split(".").pop() === "mjs") return true;
    return (
        /\bimport\s*[\w*\s{},]+\s+from\s+['"`]/.test(content) ||
        /\bimport\s*\(\s*['"`]/.test(content) ||
        /\bimport\s*\(\s*`/.test(content) ||
        /\bexport\b\s*(\bdefault\b)/.test(content) ||
        /\bexport\b\s*\{/.test(content)
    );
}

function rewriteModuleSpecifiers(entry){
    let { content, contains, type } = entry.asset;
    let basePath = entry.path;
    if (!content || contains  !== "text") return content;

    const rewrite = specifier => {
        if (isBlob(specifier)) return specifier;
        if (!specifier || isExternalUrl(specifier)) return specifier;
        const resourceUrl = resolveVirtualUrl(specifier, { base: basePath, resolver: RESOLVER_MODULE });
        log(`[Preview Engine] Module specifier '${specifier}' rewritten.`);
        debug.modules.push(`${specifier} => ${resourceUrl}`);
        return resourceUrl || specifier;
    };

    // -----------------------------
    // dynamic import()
    // -----------------------------
    content = content.replace(/import\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g, (m, q, specifier) => {
        return `import(${q}${rewrite(specifier)}${q})`;
    });
    // -----------------------------
    // import ... from ...
    // -----------------------------
    content = content.replace(/\bimport\b\s+([\w*\s{},]+)\s+\bfrom\b\s*(['"`])([^'"`]+)\2/g, (m, bindings, q, specifier) => {
        return `import ${bindings} from ${q}${rewrite(specifier)}${q}`;
    });
    // -----------------------------
    // import "..."
    // -----------------------------
    content = content.replace(/\bimport\s+(['"`])([^'"`]+)\1/g, (m, q, specifier) => {
        return `import ${q}${rewrite(specifier)}${q}`;
    });
    // -----------------------------
    // export ... from ...
    // -----------------------------
    content = content.replace(/\bexport\b\s*([^\s]*?)\s*\bfrom\b\s*(['"`])([^'"`]+)\2/g, (m, bindings, q, specifier) => {
        return `export ${bindings} from ${q}${rewrite(specifier)}${q}`;
    });

    return content;
}

function resolveVirtualUrl(path, options = {}) {
    const { base, resolver = RESOLVER_RESOURCE } = options;
    if (path == null || typeof path !== "string" || !path.trim()) return path;
    if (isExternalUrl(path)) return path;
    if (/^blob:/i.test(path)) return path; 
    const resolved = resolveRequestPath(path, base);
    if (!resolved) return path;
    if (resolver === RESOLVER_MODULE) return getModuleUrl(resolved) || path;
    if (resolver === RESOLVER_DOCUMENT) return getDocumentUrl(resolved) || path;
    return getAssetUrl(resolved) || path;
}

function getAssetUrl(path){
    path = normalizeProjectPath(path);
    const entry = getAssetEntry(path);
    if (!entry) return null;
    path = entry.path;
    const cached = _CR_._blobCache_[path];
    if (cached) return cached;
    const blob = createResourceBlob(entry);
    _CR_._blobCache_[path] = blob;
    log(`[Preview Engine] Asset '${path}' cached.`);
    return blob;
}

function getDocumentUrl(path){
    path = normalizeProjectPath(path);
    const entry = getAssetEntry(path);
    if (!entry) return null;
    path = entry.path;
    const cacheKey = "__document__:" + path;
    const cached = _CR_._blobCache_[cacheKey];
    if (cached) return cached;
    const url = createResourceBlob(entry);
    _CR_._blobCache_[cacheKey] = url;
    log(`[Preview Engine] Document '${path}' cached.`);
    return url;
}

function getModuleUrl(path){
    path = normalizeProjectPath(path);
    const entry = getAssetEntry(path);
    if (!entry) return null;
    path = entry.path;
    const cached = _CR_._blobCache_[path];
    if (cached) return cached;
    const placeholderBlob = new Blob([""],{ type: "text/javascript" });
    const placeholderUrl = URL.createObjectURL(placeholderBlob);
    _CR_._blobCache_[path] = placeholderUrl;
    if (_CR_._processingModules_.has(path)) {
        log(`[Preview Engine] Circular module dependency for '${path}' detected.`);
        return _CR_._blobCache_[path];
    }
    _CR_._processingModules_.add(path);
    try {
        const finalUrl = createResourceBlob(entry);
        _CR_._blobCache_[path] = finalUrl;
        URL.revokeObjectURL(placeholderUrl);
        log(`[Preview Engine] Module '${path}' cached.`);
        return finalUrl;
    }
    catch (err) {
        const msg = `[Preview Engine][Error] Creating module '${path}' failed.`;
        log(msg, err);
        debug.errors.push([msg, err]);
        return null;
    }
    finally {
        _CR_._processingModules_.delete(path);
    }
}

function createResourceBlob(entry){
    let { content, contains, type } = entry.asset;
    const path = entry.path;
    if (contains === "datauri") return content;
    let finalContent = content;
    if (isModule(entry)) finalContent = rewriteModuleSpecifiers(entry);
    else if (isStylesheet(entry)) finalContent = rewriteCssUrls(content, path).css;
    const blob = new Blob([finalContent], { type: findMimetype(path) });
    const url = URL.createObjectURL(blob);
    debug.blobs.push(`${path} => ${url}`);
    _CR_._blobMeta_.set(url, { basePath: path });
    return url;
}

function isResolvableResource(value){
    if (value == null) return false;
    if (typeof value !== "string") return false;
    if (!value.trim()) return false;
    if (isExternalUrl(value)) return false;
    return true;
}

function interceptLinks(doc, base){
    doc.addEventListener("click", e => {
        const t = performance.now();
        const link = e.target.closest("a[href]");
        if (!link) return;

        const href = link.getAttribute("href");
        if (!href || isExternalUrl(href) || href.startsWith("#")) return;

        let path;
        if (_CR_._blobMeta_.has(href)) path = _CR_._blobMeta_.get(href).basePath;
        else path = href;

        const key = resolveRequestPath(path, base);
        const entry = getAssetEntry(key);
        if (!entry || !isHtmlAsset(entry.path, entry.asset)) return;

        const { content } = entry.asset;
        log(`\n------------- [ New Document: ${path} ] -------------`);
        e.preventDefault();
        renderDocument(content, entry.path);
    }, true);
}

function interceptFormSubmit(win, base) {    
    const originalSubmit = win.HTMLFormElement.prototype.submit;

    const handleSubmit = function(form, event, t) {
        let action = form.getAttribute("action");
        if (!action) action = base;
        // externe ignorieren
        if (isExternalUrl(action)) return false;
        const resolved = resolveRequestPath(action, base);
        const path = resolveAsset(resolved);
        if (!path) return false;
        // --- Form-Daten einsammeln ---
        const formData = new FormData(form);
        const params = new URLSearchParams();
        for (const [k, v] of formData.entries()) params.append(k, v);
        // Optional: POST/GET unterscheiden
        const method = (form.method || "GET").toUpperCase();
        let targetPath = path;
        if (method === "GET") {
            const query = params.toString();
            if (query) targetPath += "?" + query;
        }
        // HTML laden
        const { content } = _CR_._assetIndex_.get(path);
        if (!content) return false;
        if (event) event.preventDefault();
        renderDocument("<!DOCTYPE html>\n" + content, path);
        log(`[Preview Engine] Processed form submit (action: '${path}') in ${(performance.now() - t).toFixed(1)}ms.`);
        return true;
    };

    win.HTMLFormElement.prototype.submit = function() {
        const submit = handleSubmit(this, null, performance.now()) || originalSubmit.call(this);
        return submit;
    };

    win.document.addEventListener("submit", event => {
        handleSubmit(event.target, event, performance.now());
    }, true);
}

function isHtmlAsset(path, asset) {
    return asset?.type === "site" || asset?.type === "entry" || /\.html?$/i.test(path);
}

function isRewritableLinkRel(rel) {
    if (!rel) return true;
    const values = String(rel).toLowerCase().split(/\s+/);
    return values.some(value => ["stylesheet", "preload", "modulepreload", "prefetch", "icon", "apple-touch-icon", "manifest"].includes(value));
}

function interceptElementSource(win, { ctor, property = "src", label = ctor?.name || "Element", base, resolver = RESOLVER_RESOURCE }) {
    
    if (!ctor?.prototype) return;

    function rewrite(self, url) {
        if (url == null || typeof url !== "string" || !url.trim() || isBlob(url)) return url;
        if (isExternalUrl(url)) return url;
        if (self.tagName === "LINK" && property === "href" && !isRewritableLinkRel(self.rel)) return url;
        const contextualBase = self.__creatorBasePath__ || base;
        if (property === "srcset") return rewriteSrcsetValue(url, contextualBase).value;
        return resolveVirtualUrl(url, { base: contextualBase, resolver}) || url;
    }

    let proto = ctor.prototype;
    let desc = null;

    while (proto && !(desc = win.Object.getOwnPropertyDescriptor(proto, property))) {
        proto = win.Object.getPrototypeOf(proto);
    }

    if (!desc?.set || !desc?.get) return;

    win.Object.defineProperty(ctor.prototype, property, {
        set(url) {
            const t = performance.now();
            if (typeof url === "string" && (isExternalUrl(url) || isBlob(url))) return desc.set.call(this, url);
        
            const newUrl = rewrite(this, url);
            const meta = _CR_._blobMeta_.get(newUrl);
            if (meta?.basePath) this.__creatorBasePath__ = meta.basePath;
            desc.set.call(this, newUrl);
            if (url !== newUrl) log(`[Preview Engine] ${property === "src" || property === "href" ? "Resolving relative path" : `Rewriting '${property}' attribute`} of <${label}> element\n                 from ${shortenLogUrl(url)} to ${shortenLogUrl(newUrl)} in ${(performance.now() - t).toFixed(1)}ms.`);
        },
        get() {
            return desc.get.call(this);
        }
    });
    const originalSetAttribute = ctor.prototype.setAttribute;
    ctor.prototype.setAttribute = function(name, value) {
        if (String(name).toLowerCase() === property.toLowerCase()) {
            const t = performance.now();
            const newValue = rewrite(this, value);
            if (value !== newValue) log(`[Preview Engine] ${property === "src" || property === "href" ? "Resolving relative path" : `Rewriting '${property}' attribute`} of <${label}> element\n                 from ${shortenLogUrl(value)} to ${shortenLogUrl(newValue)} in ${(performance.now() - t).toFixed(1)}ms.`);
            value = newValue;
        }
        return originalSetAttribute.call(this, name, value);
    };
}

function interceptCSSOM(win, base) {
    const sheetProto = win.CSSStyleSheet?.prototype;
    if (sheetProto && !sheetProto.__creatorCssRuntime__) {
        const originalInsertRule = sheetProto.insertRule;
        const originalReplace = sheetProto.replace;
        const originalReplaceSync = sheetProto.replaceSync;

        sheetProto.__creatorCssRuntime__ = true;

        const getSheetBase = sheet => sheet?.ownerNode?.__creatorBasePath__ || base;

        if (typeof originalInsertRule === "function") {
            sheetProto.insertRule = function(rule, index) {
                const styles = rewriteCssUrls(rule, getSheetBase(this));
                if (styles.count) log(`[Preview Engine][CSSOM] CSS rule ${shortenLogUrl(rule)} updated.`);
                return originalInsertRule.call(this, styles.css, index);
            };
        }

        if (typeof originalReplace === "function") {
            sheetProto.replace = function(text) {
                const styles = rewriteCssUrls(text, getSheetBase(this));
                if (styles.count) log(`[Preview Engine][CSSOM] CSS text ${shortenLogUrl(text)} replaced.`);
                return originalReplace.call(this, styles.css);
            };
        }

        if (typeof originalReplaceSync === "function") {
            sheetProto.replaceSync = function(text) {
                const styles = rewriteCssUrls(text, getSheetBase(this));
                if (styles.count) log(`[Preview Engine][CSSOM] CSS text ${shortenLogUrl(text)} synchronously replaced.`);
                return originalReplaceSync.call(this, styles.css);
            };
        }
    }

    const styleProto = win.CSSStyleDeclaration?.prototype;
    if (!styleProto || styleProto.__creatorCssDeclarationRuntime__) return;
    const cssTextDesc = findPropertyDescriptor(win, styleProto, "cssText");
    const originalSetProperty = styleProto.setProperty;
    
    styleProto.__creatorCssDeclarationRuntime__ = true;
    
    if (typeof originalSetProperty === "function") {
        styleProto.setProperty = function(property, value, priority) {
            const styles = rewriteCssUrls(value, base);
            if (styles.count) log(`[Preview Engine][CSSOM] CSS property '${property}' updated.`);
            return originalSetProperty.call(this, property, styles.css, priority);
            
        };
    }
    
    if (cssTextDesc?.set && cssTextDesc?.get) {
        win.Object.defineProperty(styleProto, "cssText", {
            set(value) {
                const styles = rewriteCssUrls(value, base);
                if (styles.count) log(`[Preview Engine][CSSOM] CSS text ${shortenLogUrl(value)} updated.`);
                return cssTextDesc.set.call(this, styles);
            },
            get() {
                return cssTextDesc.get.call(this);
            }
        });
    }
}

function interceptIframeSrc(win, base, renderId = activeRenderId) {
    const ctor = win.HTMLIFrameElement;
    if (!ctor?.prototype || ctor.prototype.__creatorIframeRuntime__) return;
    ctor.prototype.__creatorIframeRuntime__ = true;
    const srcDesc = findPropertyDescriptor(win, ctor.prototype, "src");
    const srcdocDesc = findPropertyDescriptor(win, ctor.prototype, "srcdoc");
    if (!srcDesc?.set || !srcDesc?.get) return;

    async function installIframeHooks(iframe, basePath) {
        if (renderId !== activeRenderId) return;
        try {
            const doc = iframe.contentDocument;
            const childWin = iframe.contentWindow;

            if (!doc || !childWin || doc.__creatorRuntimeInstalled__) return;
            doc.__creatorRuntimeInstalled__ = true;
            await installRuntimeHooks(childWin, doc, basePath, renderId);
        } catch (error) {
            const msg = `[Preview Engine][Error] Could not install iframe hooks.`;
            log(msg, error);
            debug.errors.push([msg, error]);
        }
    }

    function renderIframeDocument(iframe, html, basePath) {
        const t = performance.now();
        if (!html || renderId !== activeRenderId) return false;
        const parsed = (new DOMParser()).parseFromString(html, "text/html");
        blockExecutableScripts(parsed);
        
        rewriteElements(parsed, basePath);
        iframe.__creatorBasePath__ = basePath;

        iframe.addEventListener("load", () => installIframeHooks(iframe, basePath), { once: true });
        if (!srcdocDesc?.set) return false;
        try {
            iframe.__creatorSettingSrcdoc__ = true;
            srcdocDesc.set.call(iframe, "<!doctype html>\n" + parsed.documentElement.outerHTML);
        } finally {
            iframe.__creatorSettingSrcdoc__ = false;
        }
        iframe.__creatorManagedSrcdoc__ = true;
        log(`[Preview Engine] Rendered preview iframe document in ${(performance.now() - t).toFixed(1)}ms.`);
        return true;
    }

    function renderIframeSrc(iframe, url) {
        if (!url || typeof url !== "string" || isExternalUrl(url)) return false;
        const contextualBase = iframe.__creatorBasePath__ || base;
        const resolved = resolveRequestPath(url, contextualBase);
        const entry = getAssetEntry(resolved);
        if (!entry || !isHtmlAsset(entry.path, entry.asset)) return false;
        return renderIframeDocument(iframe, entry.asset.content, entry.path);
    }

    win.Object.defineProperty(ctor.prototype, "src", {
        set(url) {
            const t = performance.now();
            if (!renderIframeSrc(this, url)) {
                const contextualBase = this.__creatorBasePath__ || base;
                const newUrl = resolveVirtualUrl(url, { base: contextualBase, resolver: RESOLVER_DOCUMENT }) || url;
                const meta = _CR_._blobMeta_?.get(newUrl);
                if (meta?.basePath) this.__creatorBasePath__ = meta.basePath;
                this.addEventListener("load", () => installIframeHooks(this, this.__creatorBasePath__ || contextualBase), { once: true });
                srcDesc.set.call(this, newUrl);
                if (url !== newUrl) log(`[Preview Engine] Iframe src set from ${shortenLogUrl(url)} to ${shortenLogUrl(newUrl)} in ${(performance.now() - t).toFixed(1)}ms.`);
            }
        },
        get() {
            return srcDesc.get.call(this);
        }
    });

    if (srcdocDesc?.set && srcdocDesc?.get) {
        win.Object.defineProperty(ctor.prototype, "srcdoc", {
            set(html) {
                const t = performance.now();
                if (this.__creatorSettingSrcdoc__) return srcdocDesc.set.call(this, html);
                const hasRendered = renderIframeDocument(this, html, this.__creatorBasePath__ || base);
                if (hasRendered) log(`[Preview Engine] Iframe srcdoc document set in ${(performance.now() - t).toFixed(1)}ms.`);
                else srcdocDesc.set.call(this, html);
            },
            get() {
                return srcdocDesc.get.call(this);
            }
        });
    }

    const originalSetAttribute = ctor.prototype.setAttribute;
    ctor.prototype.setAttribute = function(name, value) {
        if (String(name).toLowerCase() === "src") {
            this.src = value;
            return;
        }
        if (String(name).toLowerCase() === "srcdoc" && srcdocDesc?.set) {
            this.srcdoc = value;
            return;
        }
        return originalSetAttribute.call(this, name, value);
    };
}

function interceptScriptSrc(win, base) {
    interceptElementSource(win, {
        ctor: win.HTMLScriptElement,
        property: "src",
        label: "Script",
        base
    });
}

function interceptAudioSrc(win, base) {
    interceptElementSource(win, {
        ctor: win.HTMLAudioElement,
        property: "src",
        label: "Audio",
        base
    });
}

function interceptImageSrc(win, base) {
    interceptElementSource(win, {
        ctor: win.HTMLImageElement,
        property: "src",
        label: "Image",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLImageElement,
        property: "srcset",
        label: "Image",
        base
    });
}

function interceptVideoSrc(win, base) {
    interceptElementSource(win, {
        ctor: win.HTMLVideoElement,
        property: "src",
        label: "Video",
        base
    });
}

function interceptElementProp(win, base) {
    interceptElementSource(win, {
        ctor: win.HTMLLinkElement,
        property: "href",
        label: "Link",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLLinkElement,
        property: "src",
        label: "Link",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLSourceElement,
        property: "src",
        label: "Source",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLSourceElement,
        property: "srcset",
        label: "Source",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLTrackElement,
        property: "src",
        label: "Track",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLObjectElement,
        property: "data",
        label: "Object",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLEmbedElement,
        property: "src",
        label: "Embed",
        base
    });
    interceptElementSource(win, {
        ctor: win.HTMLInputElement,
        property: "src",
        label: "Input",
        base
    });
}

function interceptAudioConstructor(win, base) {
    const OriginalAudio = win.Audio;
    win.Audio = function(src) {
        let aSrc = null;
        const t = performance.now();
        if (typeof src === "string" && src && !isExternalUrl(src)) {
            aSrc = resolveVirtualUrl(src, { base, resolver: RESOLVER_RESOURCE });
            debug.requests.push(`${src} => ${aSrc}`);
        }
        log(`[Preview Engine] Audio src set to ${shortenLogUrl(src)} in ${(performance.now() - t).toFixed(1)}ms.`);
        return new OriginalAudio(aSrc || src);
    };
    win.Audio.prototype = OriginalAudio.prototype;
}

async function executeScripts(root, doc){
    const t = performance.now();
    const scripts = [...root.querySelectorAll("script")];
    const loadedScripts = new Set();
    for (let oldScript of scripts){
        if (!oldScript) continue;
        if (oldScript.dataset.creatorRuntime) continue;
        const newScript = doc.createElement("script");
        const waitsForLoad = oldScript.hasAttribute("src");
        const scriptKey = waitsForLoad ? normalizeProjectPath(oldScript.getAttribute("src")) : "";
        if (scriptKey && loadedScripts.has(scriptKey)) {
            oldScript.remove();
            continue;
        }
        if (scriptKey) loadedScripts.add(scriptKey);
        let pendingSrc = null;
        if (waitsForLoad) newScript.async = false;
        for (let attr of oldScript.attributes) {
            if (attr.name === "type" && attr.value === "creator-blocked") continue;
            if (attr.name === "data-creator-type") continue;
            if (attr.name === "src") {
                pendingSrc = attr.value;
                continue;
            }
            newScript.setAttribute(attr.name, attr.value);
        }
        if (oldScript.dataset.creatorType) newScript.setAttribute("type", oldScript.dataset.creatorType);
        if (!oldScript.src) newScript.textContent = oldScript.textContent;
        if (waitsForLoad) {
            const loaded = new Promise(resolve => {
                newScript.addEventListener("load", resolve, { once: true });
                newScript.addEventListener("error", event => {
                    const msg = `[Preview Engine][Error] Script '${oldScript.getAttribute("src")}' failed to load.`;
                    debug.errors.push([msg, event]);
                    log(msg, event);
                    resolve();
                }, { once: true });
            });
            if (pendingSrc !== null) newScript.setAttribute("src", pendingSrc);
            oldScript.replaceWith(newScript);
            await loaded;
            continue;
        }
        oldScript.replaceWith(newScript);
    }
    if (scripts.length) log(`[Preview Engine] ${scripts.length} script${scripts.length !== 1 ? "s" : ""} executed in ${(performance.now() - t).toFixed(1)}ms.`);
}

function normalize(url) {
    if (!url || isBlob(url)) return url;
    url = String(url).trim().replace(/\\/g, "/").split("#")[0].split("?")[0];
    if (url.startsWith("/")) url = url.replace(/^\/+/, "");
    url = url.replace(/\/+/g, "/").replace(/^\.?\//, "");
    return url;
}

function normalizeProjectPath(path) {
    if (!path) return "";
    // IMPORTANT:
    // Never normalize external URLs
    if (isExternalUrl(path) || isBlob(path)) return path;
    // full URL → pathname
    try {
        if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
    } catch {}
    // strip site root
    const root = _CR_._siteRoot_;
    if (root && path.startsWith(root)) path = path.slice(root.length);
    // remove leading slashes
    path = path.replace(/^\/+/, "");
    // collapse duplicate slashes
    path = path.replace(/\/+/g, "/");
    return path;
}

function isExternalUrl(url) {
    if (isBlob(url) && _CR_._blobMeta_.has(url)) return false;
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(String(url || ""));
}

function isBlob(url) {
    return /^blob:/i.test(url);
}

function resolveRequestPath(url, base) {
    if (!url) return "";
    if (isExternalUrl(url) || isBlob(url)) return url;
    const direct = normalizeProjectPath(url);
    if (_CR_._assetIndex_?.has(direct)) return direct;
    const resolved = resolveRelativePath(url, base);
    const normalized = normalizeProjectPath(resolved);
    return normalized;
}

function resolveRelativePath(relative, base) {
    const rawRelative = String(relative || "").trim().replace(/\\/g, "/");
    if (!rawRelative) return "";
    if (isExternalUrl(rawRelative) || isBlob(rawRelative)) return rawRelative;
    if (rawRelative.startsWith("/")) return normalizeProjectPath(rawRelative);
    base = normalize(base);
    relative = normalize(rawRelative);
    const stack = base.split("/");
    if (stack.length) stack.pop();
    relative.split("/").forEach(part => {
        if (part === "..") {
            if (stack.length > 0) stack.pop();
        } else if (part !== "." && part !== "") stack.push(part);
    });
    let result = stack.join("/");
    return result;
}
window.CR = () => _CR_;
export { buildAssetIndex, resetPreviewIframe, renderDocument, getModuleUrl, resolveRequestPath, normalizeProjectPath };
