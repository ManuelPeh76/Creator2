import { sizeof } from "./sizeof.js";

export function formatSize(obj) {
    let size = obj, b = "B";
    if (typeof size !== "number") size = sizeof(obj);
    if (size > 1024) size /= 1024, b = "kB";
    if (size > 1024) size /= 1024, b = "MB";
    if (size > 1024) size /= 1024, b = "GB";
    return `${size.toFixed(2)} ${b}`;
}