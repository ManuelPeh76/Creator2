/**
 * @name Creator2
 * @module PathUtilities
 * 
 * @author ManuelPeh
 * @file path-utils.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */


export const pathUtils = {

    normalize(p) {
        if (!p) return "";
        return String(p).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\.?\//, "").trim();
    },

    removeQueryHash(p) {
        p = this.normalize(p);
        return p.split("?")[0].split("#")[0];
    },

    basename(p) {
        p = this.normalize(p);
        return p.split("/").pop();
    },

    dirname(p) {
        p = this.normalize(p);
        return p.split("/").slice(0, -1).join("/");
    },

    isExternal(p) {
        return /^(?:[a-z0-9+.-]{2,}:|\/\/)/i.test(String(p || ""));
    },

    resolveRelativePath(relative, base) {
        const rawRelative = String(relative || "").trim().replace(/\\/g, "/");
        if (!rawRelative) return "";
        if (this.isExternal(rawRelative)) return rawRelative;
        if (rawRelative.startsWith("/")) return this.normalize(this.removeQueryHash(rawRelative));

        base = this.normalize(this.removeQueryHash(base));
        relative = this.normalize(this.removeQueryHash(rawRelative));
        const stack = base.split("/").filter(Boolean);
        if (stack.length) stack.pop();
        relative.split("/").forEach(part => {
            if (part === "..") {
                if (stack.length > 0) stack.pop();
            } else if (part !== "." && part !== "") stack.push(part);
        });
        return stack.join("/");
    },

    normalizeUrlPath(url) {
        try {
            const u = new URL(url);
            let path = u.hostname + u.pathname;
            return this.normalize(path);
        } catch {
            return this.normalize(url);
        }
    },
    resolvePath(src, base) {
        if (!src) return "";
        // absolute URL
        if (this.isExternal(src)) return this.normalizeUrlPath(src);
        src = this.removeQueryHash(src);
        if (/^https?:\/\//i.test(src)) return this.normalizeUrlPath(src);
        // relative URL
        if (base) return this.resolveRelativePath(src, base);
        return this.normalize(src);
    },
    sanitizePath(path) {
        if (!path) return path;
        return path.replace(/\\/g, "/").split("/").filter(Boolean).map(p => p.replace(/[ -,:;?!$#%[\]{}|/]/g, "_")).join("/");
    },
    sanitize(filename) {
        if (!filename) return filename;
        return filename.replace(/[ ,:;?!$#%[\]{}|/]/g, "_");
    }

};
