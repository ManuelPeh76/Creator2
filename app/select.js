/**
 * @name Creator2
 * @module Select
 * 
 * @author ManuelPeh
 * @file select.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

const selectMarkup = `<button class="dropdown-toggle" type="button"><span class="label"></span><span class="arrow"><svg xmlns="http: //www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6l6 -6"/></svg></span></button><dropdown class="dropdown-menu"></dropdown>`;
const selectStyle = `.dropdown { position: relative; padding: 0 8px; font-family: system-ui,sans-serif; }.dropdown-toggle { width: 100%; padding: 7px 1px 6px 10px; background: #1e1e1e; color: #eaeaea; border: 1px solid #333; cursor: pointer; display: flex; justify-content: space-between; align-items: center; border-top-color: #999; border-left-color: #777; border-bottom-color: black; border-right-color: #444; border-style: ridge; box-shadow: 2px 2px 2px #000; }.dropdown-toggle:focus { outline: none }.dropdown-menu { position: absolute; top: 100%; left: 0; right: 0; width: max-content; max-width:  200px; max-height: 75vh; font-size: 12px; overflow: auto; background: #222; border: 1px solid #999; border-top: none; border-radius: 5px; display: none; z-index: 1000 }.dropdown.open .dropdown-menu { display: block; }.dropdown-menu item { display: block; white-space: nowrap; padding: 3px 20px; position: relative; left: 0; cursor: pointer }.dropdown-menu item:hover, .dropdown-menu item.active { background: #444 } .dropdown-menu item.selected { background: #666 } .dropdown-menu item.disabled, .dropdown-menu group.disabled { opacity: 0.5; cursor: default; pointer-events: none; }.dropdown .label { white-space: nowrap; overflow: hidden } group { padding: 5px; font-style: italic; color: #aa3 } .dropdown-menu item { font-style: normal; display: block; color: #fff } .hidden-select { position: absolute; opacity: 0; pointer-events: none; width: 0; height: 0; } .dropdown.invalid .dropdown-toggle { border-color: #e53935; } .dropdown.invalid .dropdown-toggle:focus { box-shadow: 0 0 0 1px #e53935; }`;

/**
 * @param {Object } options
 * @param {string } [options.parentId='select-container'] - ID of the container element where dropdown is rendered.
 * @param {boolean } [options.observe] - If you wish to replace an existing <select> element, set this to true. The original <select> will be hidden and kept updated, so native validy checks will still work.
 * @param {boolean } [options.multiple] - If true, multiple selections can be made.
 * @param {function(string): void } [options.callback=() => { } ] - Called with the selected value when option changes.
 * @param {Object } [options.options=null] - Initial options set (see addOptions docs).
 */
export class Select {

    constructor({ parentId = "select-container", callback = () => { }, multiple = false, observe = true, options = null }) {

        let parent = document.getElementById(parentId) || document.createElement("span");
        let selectSource = null;
        // Check, if parent is a <select> element, if it is, we do not remove, but hide it.
        //  Advantage: 'required' and native validity checks will keep on working.
        if (parent instanceof HTMLSelectElement) {
            selectSource = parent;
            parentId = "_select_" + parentId;
            const wrapper = document.createElement("div");
            selectSource.parentNode.insertBefore(wrapper, selectSource.nextSibling);
            selectSource.classList.add("hidden-select");
            parent = wrapper;
            this.originalSelect = selectSource;
            this.required = selectSource.required || false;
            multiple = multiple || selectSource.multiple;
        }
        // Always keep the original select element up to date,
        // so that 'submit' and native checks for vality will work properly.
        if (observe && this.originalSelect) this.observeSelectChanges();

        this.multiple = multiple;
        this.selectedValues = new Set();
        this.parentId = parentId;
        this.callback = callback;
        this.dropdown = parent;
        this.dropdown.classList = "dropdown";
        this.dropdown.id = parentId;
        this.dropdown.innerHTML = selectMarkup;
        this.toggle = this.dropdown.querySelector(".dropdown-toggle");
        this.label = this.dropdown.querySelector(".label");
        this.menu = this.dropdown.querySelector(".dropdown-menu");
        this.options = [];
        this.activeIndex = -1;
        this.close = this.close.bind(this);
        this.bindListeners();
        this.ensureStyle();

        if (options) this.addOptions(options);
        // If this replaces a <select> element, keep the original options
        else if (this.originalSelect) {
            const parsed = this.parseSelect(this.originalSelect);
            this.addOptions(parsed);
            // Keep checked value
            const selected = this.originalSelect.querySelector("option:checked");
            if (selected) this.setValue(selected.value);
        }
        return this;
    }
    updateMultipleLabel() {
        if (!this.multiple) return;
        let selectedTexts = this.options.filter(e => e.classList.contains("selected")).map(e => e.textContent);
        if (selectedTexts.length === 0) {
            this.label.textContent = this.placeholder || "Bitte wählen…";
            this.label.dataset.value = "";
            return;
        }
        this.label.textContent = selectedTexts.join(", ");
        this.label.dataset.value = [...this.selectedValues].join(",");
    }
    syncMultipleToSelect() {
        if (!this.originalSelect) return;
        for (const option of this.originalSelect.options) {
            option.selected = this.selectedValues.has(option.value);
        }
        // Ensure that "require" triggers correctly
        this.originalSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
    toggleOption(option) {
        if (option.classList.contains("disabled")) return;
        if (option.dataset.index !== undefined) return;

        const value = option.dataset.value;
        if (this.selectedValues.has(value)) {
            // remove
            this.selectedValues.delete(value);
            option.classList.remove("selected");
        } else {
            // add
            this.selectedValues.add(value);
            option.classList.add("selected");
        }
        // update label
        this.updateMultipleLabel();
        this.syncMultipleToSelect();
    }
    observeSelectChanges() {
        if (!this.originalSelect) return;
        this.observer = new MutationObserver((mutations) => {
            let needsRefresh = false;
            for (const mutation of mutations) {
                if (["childList", "attributes"].includes(mutation.type)) needsRefresh = true;
            }
            if (needsRefresh) this.refreshFromSelect();
        });
        this.observer.observe(this.originalSelect, { childList: true, attributes: true, subtree: true });
    }
    refreshFromSelect() {
        this.clearItems();
        const parsed = this.parseSelect(this.originalSelect);
        this.addOptions(parsed);
        const selected = this.originalSelect.value;
        if (selected) this.setValue(selected);
    }
    validate() {
        if (!this.required) return true;
        const valid = this.getValue();
        this.dropdown.classList.toggle("invalid", !valid);
        if (valid !== "" && valid !== null) return true;
        return !!valid;
    }
    create(el, tag) {
        const item = document.createElement(tag);
        if (typeof el === "string") return (item.textContent = el, tag === "item" && (item.dataset.index = "_"), item);
        if (el.value || isFinite(el.value)) item.dataset.value = `${el.value}`;
        else if (tag === "item") item.dataset.index = "_";
        if (el.text?.length) item.textContent = el.text;
        if (el.title?.length) item.title = el.title;
        if (el.disabled) item.classList.add("disabled");
        return item;
    }
    ensureStyle() {
        if (!document.getElementById("select-style")) {
            const style = document.createElement("style");
            style.id = "select-style";
            style.textContent = selectStyle;
            document.head.append(style);
        }
    }
    open(index) {
        this.dropdown.classList.add("open");
        if (index) this.activeIndex = index;
        if (this.options[this.activeIndex]) {
            this.options[this.activeIndex].scrollIntoView({ behavior: "instant", block: "center" });
            this.updateActive();
        }
        document.addEventListener("click", this.boundOutsideClick, true);
    }
    close() {
        this.dropdown.classList.remove("open");
        document.removeEventListener("click", this.boundOutsideClick, true);
    }
    toggleOpen() {
        if (this.dropdown.classList.contains("open")) this.close();
        else {
            this.activeIndex = this.options.findIndex(e => e.dataset.value == this.label.dataset.value || 0);
            this.updateActive();
            this.open();
        }
    }
    parseSelect(selectEl) {
        // Translate all <option> and <optgroup> contents from the original <select> to the class format
        const result = { index: null, elements: [], groups: [] };
        let groupIndex = -1;
        for (const node of selectEl.children) {
            // ---------- OPTION without groups ----------
            if (node.tagName === "OPTION") {
                const entry = {
                    value: node.value,
                    text: node.textContent
                };
                if (node.disabled) entry.disabled = node.disabled;
                if (node.title) entry.title = node.title;
                // Is it the index?
                if (this.isIndexOption(node.value) && !result.index) result.index = entry.text;
                else result.elements.push(entry);
            }
            // ---------- OPTGROUP ----------
            if (node.tagName === "OPTGROUP") {
                groupIndex++;
                result.groups.push({ text: node.label });
                const groupDisabled = node.disabled;
                for (const option of node.children) {
                    const entry = {
                        value: option.value,
                        text: option.textContent,
                        group: groupIndex
                    };
                    if (option.disabled || groupDisabled) entry.disabled = true;
                    if (option.title) entry.title = option.title;
                    if (this.isIndexOption(option.value) && !result.index) result.index = entry.text;
                    else result.elements.push(entry);
                }
            }
        }
        return result;
    }
    isIndexOption(value) {
        return (
            value === undefined ||
            value === null ||
            value === "" ||
            value === -1 ||
            value === "_"
        );
    }
    getValue() {
        //const option = this.options.find(e => e.dataset.value === this.label.dataset.value);
        //if (option) return option.dataset.value;
        //else return null;
        return this.label.dataset.value;
    }
    setValue(id = null) {
        if (this.isIndexOption(id)) id = null;
        const el = this.options.find(e => id == null ? !e.hasAttribute("data-value") : e.dataset.value == id || e.textContent == id);
        if (!el) return;
        this.label.textContent = el.textContent;
        this.label.dataset.value = el.dataset.value || null;
        if (el.title) this.label.title = el.title;
        this.activeIndex = this.options.indexOf(el);
        this.updateActive();
        if (this.originalSelect) this.originalSelect.value = el.dataset.value;
    
    }
    updateActive() {
        this.options.forEach((li, i) => li.classList.toggle("active", i === this.activeIndex));
    }
    selectOption(option) {
        if (this.multiple) {
            this.toggleOption(option);
            return;
        }
        if (this.label.dataset.value === option.dataset.value) return;
        if (option.disabled) return;
        this.close();
        this.activeIndex = this.options.indexOf(option);
        this.label.textContent = option.textContent;
        this.label.dataset.value = option.dataset.value;
        if (option.title) this.label.title = option.title;
        this.updateActive();
        // If the original <select...> element exists, update it as well
        if (this.originalSelect) {
            this.originalSelect.value = option.dataset.value;
            if (this.originalSelect.checkValidity()) this.dropdown.classList.remove("invalid");
        }
        if (typeof this.callback === "function") this.callback(option.dataset.value);
    }
    clearOptions() {
        for (let option of this.options) option.remove();
        this.options = [];
        for (let group of [...this.dropdown.querySelectorAll("group")]) group.remove();
        this.activeIndex = -1;
    }
    addOption(option) {
        if (option.dataset.disabled === "true") option.classList.add("disabled");
        this.options.push(option);
        this.menu.append(option);
        if (option.dataset.value?.length) option.addEventListener("click", () => this.selectOption(option));
    }
    addOptions(options) {
        const groups = [];
        const newItems = [];
        newItems.push(options.index ? this.create(options.index, "item") : this.create("Please choose...", "item"));
        if (options.groups) options.groups.forEach((group, i) => {
            groups[i] = this.create(group, "group");
        });
        for (const option of options.elements) {
            const entry = this.create(option, "item");
            if (entry.dataset?.value?.length) entry.addEventListener("click", () => this.selectOption(entry));
            newItems.push(entry);
            if (typeof option.group !== "undefined") {
                groups[option.group].append(entry);
            }
        }
        this.options = this.options || [];
        this.options.push(...newItems);
        if (groups.length) this.menu.append(...groups);
        else this.menu.append(...newItems);
        if (!this.label.textContent) {
            this.label.textContent = newItems[0].textContent;
            this.label.dataset.value = newItems[0].dataset.value;
            if (newItems[0].title) this.label.title = newItems[0].title; 
        }
    }
    alterOptionText(option, text) {
        let temp, oldText;
        if (option instanceof Element) {
            temp = this.options.find(e => e === option);
            if (temp) option = temp.dataset.value;
        }
        if (typeof option === "string" || (isFinite(option) && String(parseInt(option)) !== "NaN")) {
            const entry = this.options.find(e => e.textContent == option || e.dataset.value == option);
            if (entry) {
                oldText = entry.textContent;
                entry.textContent = text;
            }
        } else {
            console.error("First argument must be of type string or an instance of Element.");
        }
        if (oldText && this.label.textContent == oldText) this.label.textContent = text;
    }
    alterOption(option, values) {
        let { text, value } = values;
        let temp, oldValue;
        if (option instanceof Element) {
            temp = this.options.find(e => e === option);
            if (temp) option = parseInt(temp.dataset.value);
        }
        if (typeof option === "string" || (isFinite(option) && String(parseInt(option)) !== "NaN")) {
            const entry = this.options.find(e => e.textContent == option || e.dataset.value == option);
            if (entry) {
                this.label.dataset.value = value;
                this.label.textContent = text;
                entry.dataset.value = value;
                entry.textContent = text;
            }
        } else {
            console.error("First argument must be of type string or an instance of Element.");
        }
    }
    removeOption(option) {
        const el = this.options.find(e => e === option);
        if (!el) return false;
        this.options.splice(el, 1);
        this.menu.removeChild(el);
        el.remove();
    }
    handleOutsideClick = e => {
        if (!this.dropdown.contains(e.target)) this.close();
    }
    handleKeyDown(e) {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!this.dropdown.classList.contains("open")) {
                this.activeIndex = this.options.findIndex(e => e.dataset.value === this.label.dataset.value || this.label.dataset.index === "_");
                this.open(this.activeIndex >= 0 ? this.activeIndex : 0);
            }
            this.moveIndex(1);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            this.moveIndex(-1);
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (this.activeIndex > 0) {
                this.selectOption(this.options[this.activeIndex]);
            }
        } else if (e.key === "Escape") this.close();
    }
    moveIndex(direction) {
        // navigate through the dropdown using ArrowUp and ArrowDown keys
        let newIndex = this.activeIndex + direction;
        // Check, if there will be still any valid option in the moving direction. If not, don't move.
        while (this.options[newIndex] && (this.options[newIndex].classList.contains("disabled") || this.options[newIndex].dataset.index !== undefined)) newIndex += direction;

        // Check, if newIndex is still within bounds, and it is not the index (which cannot be chosen).
        if (newIndex < 0 || newIndex >= this.options.length) return;
        if (this.options[newIndex].dataset.index) return;
        this.activeIndex = newIndex;
        this.updateActive();
        this.options[this.activeIndex].scrollIntoView({ behavior: "smooth", block: "center" });
    }

    bindListeners() {
        this.boundToggleClick = e => { e.stopPropagation(); this.toggleOpen(); };
        this.boundOutsideClick = this.handleOutsideClick.bind(this);
        this.boundKeyDown = e => this.handleKeyDown(e);
        this.toggle.addEventListener("keydown", this.boundKeyDown);
        this.toggle.addEventListener("click", this.boundToggleClick);
        if (this.originalSelect) {
            this.originalSelect.addEventListener("invalid", () => this.dropdown.classList.add("invalid"));
            this.originalSelect.addEventListener("change", () => {
                if (this.originalSelect.checkValidity()) this.dropdown.classList.remove("invalid");
            });
        }
    }
    destroy() {
        // --- Stop MutationObserver ---
        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }
        // --- Remove Document Listener ---
        if (this.boundOutsideClick)  document.removeEventListener("click", this.boundOutsideClick);
        // --- Remove Toggle Listener ---
        if (this.toggle) {
            this.toggle.removeEventListener("click", this.boundToggleClick);
            this.toggle.removeEventListener("keydown", this.boundKeydown);
        }
        // --- Remove Custom Dropdown ---
        if (this.dropdown && this.dropdown.parentNode) this.dropdown.remove();
        // --- Restore Original Select ---
        if (this.originalSelect) this.originalSelect.classList.remove("hidden-select");
        // --- Cleanup References ---
        this.options = [];
        this.selectedValues?.clear();
    }
}