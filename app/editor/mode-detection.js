export async function detectModeByFilename(name, { api, modelist }) {
    const modes = new Map(Object.keys(modelist).map(m => [m.toLowerCase(), modelist[m]]));
    let mode = await api.getMimetype(name);
    if (!mode) return name.includes(".") ? "ace/mode/text" : "ace/mode/json";
    if (modes.has(mode.split("/")[1])) return modes.get(mode.split("/")[1]);
    else if (modes.has(mode.split("/")[0])) return modes.get(mode.split("/")[0]);
    if (mode.includes("image/") || mode.includes("font")) mode = "text";
    else mode = mode?.split("/")[1];
    return modes.has(mode) ? modes.get(mode) : "ace/mode/text";
}