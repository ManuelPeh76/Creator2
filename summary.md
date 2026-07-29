# Creator2 Runtime / Preview Engine – Current Technical Summary

## General Status

The preview runtime is increasingly evolving into a genuine virtual browser/runtime layer.

Currently implemented:

* virtual assets
* asset index system
* Blob URL resource virtualization
* recursive module virtualization
* dynamic ESM resolution
* Worker/XHR/Fetch interception
* iframe/srcdoc runtime
* recursive HTML rewrites
* URL rewriting
* runtime hooks within the iframe
* Blob caching
* recursive module resolution
* circular module handling
* dynamic script support
* classic script support
* asset-based resource resolution

The architecture is now remarkably stable for many real-world projects.

---

# Key Architectural Principles

## 1. Asset-Centric Runtime

The runtime operates on an asset-based model rather than a file-system-based one.

Central structure:

```js
_CR_._assetIndex_
```

Map:

```txt
normalizedPath -> { content, type, contains }
```

The runtime treats the following as virtual project resources:

* HTML
* CSS
* JS
* Modules
* Images
* Fonts
* Audio
* Video
* Binary assets
* Workers
* WASM-like resources

---

## 2. Blob-Based Resource Virtualization

Resources are served at runtime via Blob URLs.

Central pipeline:

```txt
resolveVirtualUrl()
→ getAssetUrl()
→ createResourceBlob()
→ URL.createObjectURL()
```

Blob URLs are cached:

```js
_CR_._blobCache_
```

---

## 3. Blob Metadata System

Key architectural decision:

Context information does NOT belong in the script text,
but rather attached to the blob resource itself.

New structure:

```js
_CR_._blobMeta_
```

Map:

```txt
blobUrl -> { basePath }
```

This allows:

* classic scripts
* ESM modules
* dynamic scripts
* recursive imports

to retain their original context,
without aggressive JS injections or wrappers.

This proved to be significantly more robust than earlier script-injection approaches.

---

# Central Runtime Pipeline

## renderDocument()

Main entry point.

Workflow:

```txt
Parse HTML
→ rewriteElements()
→ blockExecutableScripts()
→ Set iframe.srcdoc
→ iframe.onload
→ installRuntimeHooks()
```

---

## installRuntimeHooks()

Installs all runtime hooks within the iframe.

Currently:

```js
ensureBaseTag()
overrideFetch()
overrideXHR()
overrideJQueryAjax()
overrideWorker()
interceptElementProp()
interceptLinks()
interceptScriptSrc()
interceptIframeSrc()
interceptAudioSrc()
interceptVideoSrc()
interceptImageSrc()
interceptFormSubmit()
interceptAudioConstructor()
executeScripts()
rewriteElements()
runBlockedScripts()
triggerDomEvents()
```

---

# Central Resolver Architecture

Three resolver types exist:

```js
RESOLVER_RESOURCE
RESOLVER_MODULE
RESOLVER_DOCUMENT
```

Resolution is handled centrally via:

```js
resolveVirtualUrl(path, options)
```

This function has become the core component of the runtime. 

---

# Module Architecture

## Dynamic Imports

Supported:

```js
import("./x.js")
import(`./${x}.js`)
```

Dynamic imports are rewritten to:

```js
parent.__CreatorImport__(...)
```

window.**CreatorImport**:

```js
window.__CreatorImport__ = async function(specifier, parentPath) {
    const resolved = normalizeProjectPath(resolveRequestPath(specifier, parentPath)); 
    const blobUrl = getModuleUrl(resolved); 
    if (!blobUrl) throw new Error(`Dynamic module not found: ${resolved}`); 
    return import(blobUrl);
};
```

Key insight:

`import()` is not a standard function call,
but the native JavaScript dynamic import operator.

---

## Recursive Module Virtualization

Core function:

```js
getModuleUrl(path)
```

Features:

* recursive blob generation
* cyclic dependency detection
* placeholder blobs
* module cache
* recursive rewriteModuleSpecifiers() pipeline

New insight:

Blob URLs are immutable.
This necessitates the placeholder/final URL logic.

---

## rewriteModuleSpecifiers()

Supported:

* static imports
* export from
* dynamic import()
* template-string imports
* minified Vite syntax

Example:

```js
import{a as b}from"./x.js";
```

The regex has undergone multiple improvements.

---

# Classic Scripts vs. ESM

Key insight:

Not every script can be wrapped or treated as a module. Problematic cases:

* AMD
* RequireJS
* UMD
* Browserify
* Rollup bundles
* webpack bootstrap
* self-executing bundles

Example:

```js
define("app.ini", [], function() {
```

This made it clear:

Context must NOT be aggressively injected into script text.

The blob metadata solution proved to be significantly more robust.

---

# Dynamic script generation

Important new support:

```js
const tag = document.createElement("script");
tag.src = "...";
```

Static `<script src>` elements were already handled via:

```js
rewriteElements()
```

Dynamic scripts additionally required:

```js
interceptScriptSrc()
```

Integration:

```js
interceptElementSource(win, {
  ctor: win.HTMLScriptElement,
  property: "src",
  label: "Script",
  base
});
```

---

# interceptElementSource()

This function has become a core runtime component.

It intercepts:

* setters
* setAttribute
* dynamic sources
* runtime-generated elements

Currently supports:

* Link
* Script
* Image
* Audio
* Video
* Iframe

---

# Key Browser Insight

`Object.getOwnPropertyDescriptor()` on native DOM classes does not always work directly on the specific prototype.

Solution:

Descriptor lookup via the prototype chain.

---

# Worker System

Workers are virtualized:

```js
overrideWorker()
```

Features:

* Blob-based workers
* self/globalThis wrapper
* Asset resolution

---

# XHR / Fetch

Full asset redirection:

```js
overrideFetch()
overrideXHR()
```

Supports:

* text
* bytearray
* blob
* arraybuffer
* json
* datauri

---

# Current Status of Real-World Projects

Already running:

* Paletton
* Mandelbrot
* many older websites
* complex download projects
* classic browser libraries
* dynamic script loaders
* recursive module structures

Significant progress:

Paletton now works despite:

* dynamic scripts
* complex runtime
* classic libraries
* recursive asset structures

The remaining external error:

```txt
ajaxhttpheaders.appspot.com
```

is external and not relevant to the runtime.

---

# Pending Tasks

## 1. Remaining Vite/ESM Edge Cases

Specifically:

* deeply recursive blob imports
* edge cases in minified bundles
* potentially import.meta.url
* special internal bundler loaders

---

## 2. Further Context Inheritance

The blob metadata system could be extended in the future to support:

* Workers
* iframe documents
* WASM
* preload/modulepreload
* Audio/video sub-contexts

---

## 3. Runtime Stabilization

Key insight:

The runtime should ideally operate in a way that is:

* resource-based
* not script-text-based
* context-oriented
* resolver-centric

This appears to be the most stable long-term direction for Creator2.

---

# Overall Conclusion

Creator2 is increasingly evolving into a:

* virtual runtime system
* asset database
* blob-based browser layer
* recursive resource resolver
* ESM/script virtualization system

The architecture is now significantly more robust than it was initially.

Key insights from the latest development phase:

* The resource context belongs with the resource, not in the script text.
* Dynamic scripts must be handled separately from static rewrites.
* Blob metadata is more robust than aggressive JS injections.
* `resolveVirtualUrl()` has become the central core of the runtime.
* `interceptElementSource()` has become a universal runtime hook.
* The runtime is increasingly approaching the nature of a true virtual browser layer.
