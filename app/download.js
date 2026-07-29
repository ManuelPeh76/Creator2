/**
 * @name Creator2
 * @module Downloader
 * 
 * @author ManuelPeh
 * @file download.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 */

(async function() {

    "use strict";

    const fs = require("fs");
    const path = require('path');
    const puppeteer = require('puppeteer');
    const { sizeof } = require("../common/sizeof");
    const { findMimetype } = require("../common/mimetypes");
    const { getType, getContains } = require("../common/helpers");

    const args = process.argv.slice(2);

    let TARGET_URL = await getValidTarget(args[0]);
    if (!TARGET_URL) process.exit(2);

    const concArg           = args.find(arg => arg.startsWith('--concurrency=') || arg.startsWith('-cc='));
    const depthArg          = args.find(arg => arg.startsWith('--depth=') || arg.startsWith('-d='));
    const dynArg            = args.find(arg => arg.startsWith('--dyn_wait_time=') || arg.startsWith('-dwt='));
    const folderArg         = args.find(arg => arg.startsWith('--folder=') || arg.startsWith('-f='));
    const headerArg         = args.find(arg => arg.startsWith('--header=') || arg.startsWith('-h='));
    const RECURSIVE         = args.includes('--recursive') || args.includes('-r');
    const USE_INDEX         = args.includes('--use-index') || args.includes('-u');
    const TARGET_DIR        = path.join(process.cwd(), "projects");
    const OUTPUT_FILE       = new URL(TARGET_URL).hostname;
    const HEADER            = headerArg ? headerArg.substring(headerArg.indexOf("=") + 1).replace(/^["']|["']$/g, '') : "";
    const MAX_DEPTH         = depthArg ? parseInt(depthArg.split('=')[1], 10) : Infinity;
    const CONCURRENCY       = concArg ? parseInt(concArg.split('=')[1], 10) : 8;
    const DYNAMIC_WAIT_TIME = dynArg ? parseInt(dynArg.split('=')[1], 10) : 3000;
    const HTTP_STATUS_CODES = { 100: "Continue", 101: "Switching Protocols", 102: "Processing", 103: "Early Hints", 200: "OK", 201: "Created", 202: "Accepted", 203: "Non-Authoritative Information", 204: "No Content", 205: "Reset Content", 206: "Partial Content", 207: "Multi-Status", 208: "Already Reported", 226: "IM Used", 300: "Multiple Choices", 301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 305: "Use Proxy", 307: "Temporary Redirect", 308: "Permanent Redirect", 400: "Bad Request", 401: "Unauthorized", 402: "Payment Required", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 406: "Not Acceptable", 407: "Proxy Authentication Required", 408: "Request Timeout", 409: "Conflict", 410: "Gone", 411: "Length Required", 412: "Precondition Failed", 413: "Payload Too Large", 414: "URI Too Long", 415: "Unsupported Media Type", 416: "Range Not Satisfiable", 417: "Expectation Failed", 418: "I'm a Teapot", 421: "Misdirected Request", 422: "Unprocessable Content", 423: "Locked", 424: "Failed Dependency", 425: "Too Early", 426: "Upgrade Required", 428: "Precondition Required", 429: "Too Many Requests", 431: "Request Header Fields Too Large", 451: "Unavailable For Legal Reasons", 500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout", 505: "HTTP Version Not Supported", 506: "Variant Also Negotiates", 507: "Insufficient Storage", 508: "Loop Detected", 510: "Not Extended", 511: "Network Authentication Required" };
    const START_TIME = Date.now();
    
    const Controller = new AbortController();
    const resourceMap = new Map();
    const visited = new Set();
    const sitemap = new Set();
    const failed = new Set();
    const tasks = [];
    const logs = [];

    let BROWSER = null;
    let limit = pLimit(CONCURRENCY);
    let FILES = [];
    let FILES_SET = new Set();
    let ID = 1;
    let resourceMapSize = 0;
    let visitedSize = 0;

    process.on("message", async msg => {
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "abort") {
            tasks.length = 0;
            Controller.abort();
        }
    });

    Controller.signal.addEventListener("abort", async () => {
        try {
            await BROWSER?.close();
        } catch {}
    });

    async function getValidTarget(url) {
        let response;
        try { 
            response = await fetch(url, { method: "HEAD" });
            if (response.ok) return stripSearch(response.url || url);
        } catch {
            try {
                response = await fetch("https://" + url, { method: "HEAD" });
                if (response.ok) return stripSearch(response.url || `https://${url}`);
            } catch {
                try {
                    response = await fetch("http://" + url, { method: "HEAD" });
                    if (response.ok) return stripSearch(response.url || `http://${url}`);
                } catch {
                    return false;
                }
            }
        }
    }

    function sanitize(p) {
        return p.replace(/[<>"/\\|?*\x00-\x1F]/g, '_').replace(/_+/g, '_');
    }

    function log(msg) {
        process.send(msg);
    }

    function stripSearch(url) {
        try {
            const u = new URL(url);
            u.search = '';
            u.hash = '';
            return u.href;
        } catch {
            return url;
        }
    }

    function normalizeUrl(raw, base = TARGET_URL) {
        try {
            const u = new URL(raw, base);
            u.search = '';
            u.hash = '';
            u.pathname = u.pathname.replace(/\/{2,}/g, '/');
            if (u.pathname !== '/' ) {
                u.pathname = u.pathname.replace(/\/+$/,'');
                if (u.pathname.startsWith("/")) u.pathname = u.pathname.slice(1);
            }
            return u.href;
        } catch {
            return raw;
        }
    }

    function shouldIgnoreUrl(url) {
        if (!url) return true;
        const norm = normalizeUrl(url, TARGET_URL);
        if (!norm) return true;
        if (FILES_SET.has(url) || FILES_SET.has(norm)) return true;
        if (norm.startsWith('data:') || norm.startsWith('blob:') || norm.startsWith('about:') || norm.startsWith('chrome:') || norm.startsWith('javascript:') || norm.startsWith('filesystem:')) return true;
        if (visited.has(norm) || resourceMap.has(norm) || failed.has(norm)) return true;
        if (!isSameDomain(norm, TARGET_URL)) return true;
        try {
            if (new URL(norm, TARGET_URL).origin === "null") return true;
        } catch {
            return true;
        }
        return false;
    }

    function getSize(obj) {
        let size = obj, b = "B";
        if (typeof size !== "number") size = sizeof(obj);
        if (size > 1024) size /= 1024, b = "kB";
        if (size > 1024) size /= 1024, b = "MB";
        if (size > 1024) size /= 1024, b = "GB";
        return `${size.toFixed(2)} ${b}`;
    }

    function reportProgress(msg) {
        const total = visited.size + resourceMap.size + logs.length;
        const err = logs.length;
        const fin = ["", "", "", ""];
        let size, date, time, footer;
        if (msg === "finished") {
            const size = getSize(FILES);
            const time = parseInt((Date.now() - START_TIME) / 1000, 10);
            footer = `<div align="center"><button id="info_ok"> %i18n.ok% </button></div></div>`;
            fin[0] = ` data-summary="${[...visited].join("\n")}"`;
            fin[1] = ` data-summary="${[...resourceMap].map(r => r[0].trim()).join("\n")}"`;
            fin[2] = ` data-summary="${[...logs].map(log => log.error.trim()).join("\n")}"`;
            fin[3] = `<div>🏁 %i18n.overallSize%: ${size}.🕧 %i18n.finishedIn% ${time} %i18n.seconds%.</div>`;
        } else footer = `<div align="center"><button onclick="window.api.abortWebsiteDownload()">%i18n.cancel%</button></div></div>`;
        log(`${HEADER}<br><br><p>🏠 <span${fin[0]}>%i18n.pages%: ${visited.size}</span> | 📃 <span${fin[1]}>%i18n.assets%: ${resourceMap.size}</span> | ❌ <span${fin[2]}>%i18n.errors%: ${logs.length}</span></p>${fin[3]}${footer}`);
    }

    function sortUrls(urls) {
        return [...urls].sort((a, b) => {
            const [pathA, pathB] = [new URL(a).pathname, new URL(b).pathname];
            const [partsA, partsB] = [pathA.split('/').filter(Boolean), pathB.split('/').filter(Boolean)];
            const len = Math.max(partsA.length, partsB.length);
            for (let i = 0; i < len; i++) {
                const [segA, segB] = [partsA[i] || '', partsB[i] || ''];
                if (!segA && segB) return -1;
                if (!segB && segA) return 1;
                const cmp = segA.localeCompare(segB);
                if (cmp !== 0) return cmp;
            }
            return 0;
        });
    }

    async function getFolderSize(arr) {
        let total = sizeof(arr);
        let b = "Bytes";
        total > 1024 && (total /= 1024, b = "kB");
        total > 1024 && (total /= 1024, b = "MB");
        total > 1024 && (total /= 1024, b = "GB");
        return `${total.toFixed(2)} ${b}`;
    }

    async function autoScroll(page) {
        const abortHandler = async () => {
            try { await page.evaluate(() => window.__CREATOR_ABORT__ = true); } catch {}
        };
        Controller.signal.addEventListener("abort", abortHandler, { once: true });
        try {
            await page.evaluate(async () => {
                return new Promise((resolve, reject) => {
                    let totalHeight = 0;
                    const scrollHeight = document.body.scrollHeight;
                    const distance = scrollHeight / 20;
                    const timer = setInterval(() => {
                        if(window.__CREATOR_ABORT__) {
                            clearInterval(timer);
                            reject("aborted");
                            return;
                        }
                        window.scrollBy(0, distance);
                        totalHeight += distance;
                        if (totalHeight >= scrollHeight) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, 50);
                });
            });
        } finally {
            Controller.signal.removeEventListener("abort", abortHandler);    
        }
    }

    function pLimit(concurrency) {
        const queue = [];
        let active = 0;
        const next = () => {
            if (Controller.signal.aborted) {
                queue.length = 0;
                return;
            }
            if (queue.length === 0 || active >= concurrency) return;
            const { fn, resolve, reject } = queue.shift();
            active += 1;
            fn().then(resolve).catch(reject).finally(() => {
                active -= 1;
                next();
            });
        };
        return fn => new Promise((resolve, reject) => {
            queue.push({ fn, resolve, reject });
            next();
        });
    }

    function getTargetRootPath() {
        const target = new URL(TARGET_URL);
        let rootPath = target.pathname.replace(/\/{2,}/g, "/");
        if (!rootPath || rootPath === "/") return "";
        if (path.posix.extname(rootPath)) rootPath = path.posix.dirname(rootPath);
        else if (!rootPath.endsWith("/")) rootPath += "/";
        return rootPath.replace(/^\/+|\/+$/g, "");
    }

    function stripTargetRoot(projectPath) {
        const root = getTargetRootPath();
        if (!root) return projectPath;
        if (projectPath === root) return "index.html";
        if (projectPath === root + ".html") return "index.html";
        if (projectPath.startsWith(root + "/")) return projectPath.slice(root.length + 1) || "index.html";
        return projectPath;
    }

    function getResourceKey(resourceUrl, baseUrl = TARGET_URL) {
        return normalizeUrl(new URL(resourceUrl, baseUrl).href);
    }

    function getLocalPath(resourceUrl, baseUrl = TARGET_URL) {
        const u = new URL(resourceUrl, baseUrl);
        let pathname = u.pathname.replace(/\/{2,}/g, '/');
        const endsWithSlash = resourceUrl.endsWith('/') || u.pathname.endsWith('/');
        pathname = pathname.replace(/^\/+|\/+$/g, '');
        if (!pathname) pathname = 'index.html';
        else {
            if (endsWithSlash) pathname = path.posix.join(pathname, 'index.html');
            else if (!path.extname(pathname)) {
                if (USE_INDEX) pathname = path.posix.join(pathname, 'index.html');
                else pathname = pathname + '.html';
            }
        }
        const projectPath = pathname.split('/').map(sanitize).join('/');
        return stripTargetRoot(projectPath);
    }

    async function dynamicPageRequest(request, depth) {
        Controller.signal.throwIfAborted();
        const url = request.url();
        const type = request.resourceType();
        try {
            const parsedUrl = new URL(url);
            const href = normalizeUrl(parsedUrl.href);
            if (shouldIgnoreUrl(href)) return;
            let resourcePath = parsedUrl.pathname;
            if (href.endsWith(".html") || href.endsWith(".htm") || !path.extname(resourcePath)) {
                sitemap.add(href);
                if (Controller.signal.aborted) return;
                tasks.push(limit(() => crawl(href, depth + 1, 1)));
            } else if (href.endsWith(".css")) {
                if (Controller.signal.aborted) return;
                tasks.push(limit(async () => {
                    if (Controller.signal.aborted) return;
                    await downloadResource(href, url);
                    const cssPath = getLocalPath(href, url);
                    const cssContent = FILES.find(p => p.path === cssPath)?.content;
                    if (!cssContent) return;
                    const urls = await extractCssResources(cssContent, href);
                    if (Controller.signal.aborted) return;
                    for (let u of [...urls]) if (!Controller.signal.aborted) tasks.push(limit(async () => await downloadResource(u, href)));
                }));
            } else if (!Controller.signal.aborted) tasks.push(limit(async () => await downloadResource(href, url)));
        } catch (err) {
            const error = `Error fetching dynamic resource ${url.split("/").pop()}: ${err.message || err.toString()}`;
            failed.add(url);
            logs.push({ url, error });
        }
    }

    async function downloadResource(url, baseUrl) {
        url = stripSearch(url);
        if (shouldIgnoreUrl(url)) return;
        const loc = getLocalPath(url, baseUrl);
        const mapKey = getResourceKey(url, baseUrl);
        if (FILES_SET.has(loc)) {
            resourceMap.set(mapKey, loc);
            return;
        }
        let filename = url.split("/").pop();
        let ext = filename.split(".").pop();
        if (!filename || !filename.includes(".")) filename = "index.html";
        if (!ext) ext = "html";
        const mime = findMimetype(filename) || "application/octet-stream";
        const type = await getType(filename);
        const contains = await getContains(filename);
        const mode = "ace/mode/" + ({ html: "html", htm: "html", css: "css", js: "javascript", ts: "typescript", json: "json", xml: "xml" }[ext] || "text");
        let content;
        try {
            await new Promise(async (resolve, reject) => {
                const req = await fetch(url, { signal: Controller.signal });
                Controller.signal.throwIfAborted();
                const arrayBuf = await req.arrayBuffer();
                Controller.signal.throwIfAborted();
                const buf = Buffer.from(arrayBuf);
                if (contains === "text") content = buf.toString('utf8');
                else if (contains === "datauri") content = `data:${mime};base64,${buf.toString('base64')}`;
                else if(contains === "bytearray") content = buf.toString('base64');
                FILES.push({ id: `${ID++}`, path: loc, type, contains, content, size: sizeof(content), edit: 0, mode });
                FILES_SET.add(loc);
                resourceMap.set(mapKey, loc);
                reportProgress();
                resolve();                      
            });
        } catch (e) {
            failed.add(url);
            logs.push({ url, error: e.message || e.toString() });
        }
    }

    function isSameDomain(urlA, urlB) {
        try {
            const a = new URL(urlA);
            const b = new URL(urlB);
            return a.hostname === b.hostname;
        } catch {
            return false;
        }
    }

    function makeRel(full, baseUrl) {
        const fromPath = getLocalPath(baseUrl, TARGET_URL);
        const fromDir = path.posix.dirname(fromPath);
        const toRel = resourceMap.get(full);
        if (!toRel) return null;
        let rel = path.posix.relative(fromDir, toRel);
        if (!rel.startsWith('.')) rel = './' + rel;
        return rel;
    };

    function adjustLinks(html, baseUrl) {
        html = replaceLinks(html, baseUrl);
        html = replaceSourcesets(html, baseUrl);
        html = replaceCssUrls(html, baseUrl);
        html = replaceMetaUrls(html, baseUrl);
        return html;
    }

    function replaceLinks(html, baseUrl) {
        return html.replace(/(href|src)=["']([^"']+)["']/g, (m, attr, link) => {
            try {
                const full = getResourceKey(link, baseUrl);
                if (!isSameDomain(full, TARGET_URL)) return m;
                if (resourceMap.has(full)) return `${attr}="${makeRel(full, baseUrl)}"`;
                if (link.startsWith('/')) {
                    const local = getLocalPath(link, baseUrl);
                    return `${attr}="${makeRel(getResourceKey(link, baseUrl), baseUrl) || local}"`;
                }
            } catch {}
            return m;
        });
    }

    function replaceSourcesets(html, baseUrl) {
        return html.replace(/srcset=["']([^"']+)["']/g, (m, links) => {
            const parts = links.split(',').map(part => {
                const [urlPart, size] = part.trim().split(/\s+/, 2);
                try {
                    const full = getResourceKey(urlPart, baseUrl);
                    if (!isSameDomain(full, TARGET_URL)) return part.trim();
                    if (resourceMap.has(full)) {
                        return `${makeRel(full, baseUrl)}${size ? ' ' + size : ''}`;
                    }
                } catch {}
                return part.trim();
            });
            return `srcset="${parts.join(', ')}"`;
        });
    }

    function replaceCssUrls(html, baseUrl) {
        return html.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, quote, link) => {
            try {
                const full = getResourceKey(link, baseUrl);
                if (!isSameDomain(full, TARGET_URL)) return m;
                if (resourceMap.has(full)) return `url(${quote}${makeRel(full, baseUrl)}${quote})`;
            } catch {}
            return m;
        });
    }

    function replaceMetaUrls(html, baseUrl) {
        return html.replace(/<meta[^>]+http-equiv=["']refresh["'][^>]+content=["']\d+;\s*url=([^"']+)["']/gi, (m, url) => {
            try {
                const full = getResourceKey(url, baseUrl);
                if (!isSameDomain(full, TARGET_URL)) return m;
                if (resourceMap.has(full)) return m.replace(url, makeRel(full, baseUrl));
            } catch {}
            return m;
        });
    }

    async function extractCssResources(css, baseUrl) {
        let match;
        let urls = new Set();
        const urlRegex = /url\((['"]?)([^'")]+)\1\)/gi;
        const importRegex = /@import\s+(['"]?)([^'"]+)\1;?/gi;
        try {
            for (match of css.matchAll(urlRegex)) urls.add(new URL(match[2].trim(), baseUrl).href);
            for (match of css.matchAll(importRegex)) urls.add(new URL(match[2].trim(), baseUrl).href);
        } catch {}
        urls = [...urls].filter(u => !shouldIgnoreUrl(u)).map(u => stripSearch(u));
        return urls;
    }

    async function handleManifest(manifestUrl, baseUrl) {
        Controller.signal.throwIfAborted();
        try {

            const res = await fetch(manifestUrl, { signal: Controller.signal });

            if (!res.ok) {
                const msg = `Manifest fetch failed with code ${res.status}: ${HTTP_STATUS_CODES[res.status]}`;
                logs.push({ url: manifestUrl, error: msg });
                return;
            }

            const manifest = await res.json();

            if (manifest.icons && Array.isArray(manifest.icons)) {
                for (const icon of manifest.icons) {
                    Controller.signal.throwIfAborted();
                    if (icon.src) {
                        const iconUrl = new URL(icon.src, manifestUrl).href;
                        if (!shouldIgnoreUrl(iconUrl)) {
                            if (Controller.signal.aborted) return;
                            tasks.push(limit(async () => await downloadResource(iconUrl, baseUrl)));
                        }
                    }
                }
            }

            if (manifest.start_url) {
                const startUrl = new URL(manifest.start_url, manifestUrl).href;
                if (!shouldIgnoreUrl(startUrl)) {
                    if (Controller.signal.aborted) return;
                    tasks.push(limit(() => crawl(startUrl, 1, 1)));
                }
            }

            if (manifest.splash_pages && Array.isArray(manifest.splash_pages)) {
                for (const page of manifest.splash_pages) {
                    if (page.src) {
                        const splashUrl = new URL(page.src, manifestUrl).href;
                        if (!shouldIgnoreUrl(splashUrl)) {
                            if (Controller.signal.aborted) return;
                            tasks.push(limit(async () => await downloadResource(splashUrl, baseUrl)));
                        }
                    }
                }
            }

        } catch (e) {
            logs.push({ url: manifestUrl, error: `Manifest error: ${e.message || e.toString()}` });
        }
    }

    function pageEvaluate() {
        const urls = new Set();
        let link;
        [...document.querySelectorAll('link[rel~="icon"], link[rel~="apple-touch-icon"], link[rel="manifest"]')].forEach(link => urls.add(link.href));
        [...document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')].forEach(meta => urls.add(meta.content));
        [...document.querySelectorAll('[src], [href], [data-src], [data-href], [srcset], [poster]')].forEach(el => {
            try {
                if (el.srcset) urls.add(...(el.srcset.split(',').map(e => e.trim().split(' ')[0])));
                else (link = el.src || el.href || el.dataset.src || el.dataset.href || el.poster) && urls.add(link);
            } catch {}
        });
        const regex = /url\((['"]?)([^'")]+)\1\)/g;
        const style = [...document.querySelectorAll('style')];
        for (const s of style) if (s.textContent) for (const match of s.textContent.matchAll(regex)) try {
            urls.add(new URL(match[2], location.origin).href);
        } catch {}
        return [...urls];
    }

    async function crawl(uri, depth, recursive = null) {
        Controller.signal.throwIfAborted();
        if (!RECURSIVE && depth) return;
        if (RECURSIVE && depth > MAX_DEPTH) return;
        let url = normalizeUrl(uri);
        if (shouldIgnoreUrl(url)) return;
        visited.add(url);
        sitemap.add(url);
        reportProgress();
        const page = await BROWSER.newPage();
        page.on('request', request => dynamicPageRequest(request, depth));
        try {
            let resUrls, manifestLinks;
            const abortPromise = new Promise((_, reject) => {
                Controller.signal.addEventListener("abort", () => reject(new Error("Aborted")), { once: true });
            });
            await Promise.race([page.goto(url, { waitUntil: "networkidle2" }), abortPromise]);
            if (!Controller.signal.aborted) await autoScroll(page);
            if (!Controller.signal.aborted) await new Promise(r => setTimeout(r, DYNAMIC_WAIT_TIME));
            if (!Controller.signal.aborted) resUrls = await page.evaluate(pageEvaluate);
            if (!Controller.signal.aborted) manifestLinks = await page.evaluate(() => [...document.querySelectorAll('link[rel="manifest"]')].map(link => link.href).filter(Boolean));
            if (!Controller.signal.aborted) try { await page.close(); } catch {}

            async function finish() {
                let response = await fetch(url);
                let ok = 1, file;
                if (!response.ok) {
                    response = await fetch(uri);
                    if (!response.ok) {
                        const error = `Error while trying to fetch ${url}. Status ${response.status}: ${HTTP_STATUS_CODES[response.status]}`;
                        logs.push({ url, error });
                        ok = 0;
                    }
                }
                if (ok) {
                    const html = await response.text();
                    const content = adjustLinks(html, url);
                    const localPath = getLocalPath(url, TARGET_URL);
                    let type = recursive || depth ? "site" : "entry";
                    const id = type === "site" ? ID++ : 0;
                    const path = localPath;
                    if (Controller.signal.aborted) {
                        if (type === "entry") return { id: `${id}`, path, type, contains: "text", content, size: sizeof(content), edit: 0, mode: "ace/mode/html" };
                        return null;
                    }
                    if (!FILES_SET.has(localPath)) {
                        file = { id: `${id}`, path, type, contains: "text", content, size: sizeof(content), edit: 0, mode: "ace/mode/html" };
                        if (type === "site") {
                            FILES.push(file);
                            FILES_SET.add(localPath);
                        } else return file;
                    }
                }
            }

            const resolvedUrls = resUrls.map(u => !shouldIgnoreUrl(u) ? u : null).filter(Boolean);
            for (const raw of resolvedUrls) {
                let res = normalizeUrl(raw);
                try { res = new URL(res, url).href; }
                catch { continue; }
                const extname = path.extname(new URL(raw, url).pathname);
                if (shouldIgnoreUrl(res)) continue;
                if (res.endsWith('.html') || res.endsWith('.htm') || !extname) {
                    if (!RECURSIVE) continue;
                    if (Controller.signal.aborted) return;
                    if (depth < MAX_DEPTH) tasks.push(limit(() => crawl(res, depth + 1, 1)));
                } else {
                    if (!Controller.signal.aborted) {
                        try {
                            if (res.endsWith(".css")) {
                                if (Controller.signal.aborted) return;
                                tasks.push(limit(async () => {
                                    await downloadResource(res, url, "css");
                                    const cssPath = getLocalPath(res, url);
                                    const cssContent = FILES.find(f => f.path === cssPath)?.content;
                                    if (!cssContent) return;
                                    const urls = await extractCssResources(cssContent, res);
                                    for (let u of urls) if (!shouldIgnoreUrl(u) && !Controller.signal.aborted) tasks.push(limit(async () => await downloadResource(u, res)));
                                }));
                            } else {
                                if (Controller.signal.aborted) return;
                                tasks.push(limit(async () => await downloadResource(res, url)));
                            }
                        } catch(e) {
                            const error = e.message || e.toString();
                            logs.push({ url: res, error });
                        }
                    }
                }
            }
            for (const manifestUrl of manifestLinks) await handleManifest(manifestUrl, url);
            return await finish();

        } catch (e) {
            logs.push({ url, error: e.message || e.toString() });
        }
    }

    (async function main() {
        BROWSER = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        const entry = await crawl(TARGET_URL, 0);
        while (visitedSize < visited.size || resourceMapSize < resourceMap.size) {
            if (Controller.signal.aborted) break;
            visitedSize = visited.size;
            resourceMapSize = resourceMap.size;
            await Promise.allSettled(tasks);
        }
        if (!Controller.signal.aborted) await BROWSER.close();
        let id = -1;
        const root = new URL(TARGET_URL);
        let files;
        if (entry) files = [entry, ...FILES].map(f => { id++; return { id, ...f }; } );
        else files = [...FILES].map(f => { id++; return { ...f }; } );
        const project = { meta: { name: OUTPUT_FILE, rootUrl: root.origin, siteRoot: root.pathname === "/" ? "./" : root.pathname, saved: true, ctime: Date.now(), mtime: 0 }, files: structuredClone(files) };
        await fs.promises.writeFile(path.join(TARGET_DIR, OUTPUT_FILE + ".json"), JSON.stringify(project, null, 4));
        if (Controller.signal.aborted) {
            process.send({ aborted: true, files: files.length, url: TARGET_URL, name: OUTPUT_FILE });
            return;
        }
        reportProgress("finished");
        const result = { finished: true, files: files.length, url: TARGET_URL, name: OUTPUT_FILE };
        let map = sortUrls(sitemap);
        result.sitemap = [...map, ...sortUrls([...resourceMap].map(r => r[0]))];
        if ([...logs].length || [...failed].length) result.errors = { Errors: [...logs], Failed_Downloads: [...failed] };
        process.send(result);
    })();
})();
