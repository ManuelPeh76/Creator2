/**
 * @name Creator2
 * @class cm
 * 
 * @author ManuelPeh
 * @file contextmenu.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

/**
 @ Contextmenu
 *
 * @param  {string}     item
 * @param  {attribute}  class
 * @param  {array}      submenu
 * @return {Element}    The DOM representation of the contextmenu
 *
 *
 * Created in 2022 by Manuel Pelzer
 * There is no copyright, use and alter as needed
 *
 *
 * How to use
 * ==========
 *
 * const contextMenu = new ContextMenu([
 *
 *   // menu entries:
 *   [entry name, id, className, title text, callback, action key]],
 *   [entry2 name, id, className, title text, callback, action key]],
 *   ["separator"], // Creates a horizontal line between entries
 *
 *   // menu entry with submenu:
 *   [entry3 name, id, [

 *     // submenu array:
 *     [subentry name, id, className, title text, callback, action key]],
 *     ...
 *   ]]
 * ];
 *
 * The callback function of a menu entry will be called, when
 * the contextmenu is open and the action key of that entry is pressed
 *
 */
    import { i18n, currentProject, loadProjectByName, global } from "../renderer.js";
    import { tag } from "../app/tag.js";
    import { each, sortByTextContent } from "../common/helpers.js";

	const toCamelCase = str => str.replace(/-(\w)/g, (e, f) => f.toUpperCase());
	const rect = element => element.getBoundingClientRect();
    const sanitize = str => str.replace(/[([{}\])"'#?^;:,]/g, "_");

	class cm {

        elements = [];
        parents = [];
        actions = {};
		originalArray = null;
		menuElement = null;
        styleElement = null;
		subElements = [];
		isInit = false;

		constructor(arr) {
			this.originalArray = arr;
			this.init();
            return this;
		}

        init() {
			if (!this.originalArray) return;
			this.menuElement = this.createContextMenu(this.originalArray, document.body);
			this.styleElement = tag({ style: { text: this.style() }, parent: document.head });
			this.menuElement.style.top = "-300px";
            this.oncontextmenu = this.events("contextmenu");
            this.oncontextmenuout = this.events("contextmenuout");
            this.onkeys = this.events("keys");
            document.addEventListener("contextmenu", this.oncontextmenu);
			document.addEventListener("keydown", this.onkeys);
			this.isInit = true;
		}

        createContextMenu(arr, parent) {
			const menu = tag({ menu: { class: "cm" }, parent});
			each(arr, args => {
				const child = [0, this.addSeparator, 0, this.addSubItem, this.addItem, this.addItem, this.addItem][args.length].call(this, args);
				args.length > 3 && (parent === document.body ? this.elements.push(child) : this.subElements.push(child));
				menu.append(child);
			});
			return menu;
		}

        showMenu(e) {
            const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
            e.preventDefault();
            const menu = this.menuElement;
            menu.style.visibility = "hidden";
            menu.classList.add("show-cm");
            const menuRect = rect(menu);
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            let x = e.clientX;
            let y = e.clientY;
            if (x + menuRect.width > vw) x -= menuRect.width;            
            if (y + menuRect.height > vh) y -= menuRect.height;
            x = clamp(x, 2, vw - menuRect.width - 2);
            y = clamp(y, 2, vh - menuRect.height - 2);
            menu.style.left = x + "px";
            menu.style.top  = y + "px";
            menu.style.visibility = "";
            this.positionSubmenus();
        }

        positionSubmenus(init) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const overlap = 7;
            this.parents.forEach(submenu => {
                const parentItem = submenu.parentElement;
                if (!parentItem) return;
                const parentRect = rect(parentItem);
                submenu.style.left = "";
                submenu.style.right = "";
                submenu.style.top = "";
                submenu.style.bottom = "";
                // Horizontal
                if (parentRect.right + submenu.offsetWidth <= vw) {
                    submenu.style.left = (parentItem.offsetWidth - overlap) + "px";
                } else {
                    submenu.style.right = (parentItem.offsetWidth - overlap) + "px";
                }
                // Vertical
                let top = 0;
                if (parentRect.top + submenu.offsetHeight > vh) {
                    top = vh - parentRect.top - submenu.offsetHeight - 2;
                }
                //if (top < 0) top = 0;
                submenu.style.top = top + "px";

                if (!init) submenu.style.visibility = "";
            });
        }

        addItem(item) {
			let [content, id, cl, title, onclick, key] = item;
            id = sanitize(id);
            if (cl) cl = sanitize(cl);
			const entry = tag({ entry: { id: `cm_${id}`, class: "cm-item", title, children: [
				{ line: { id, class: "cm-btn " + cl, children: [
					{ i: { class: "cm-i " + id }},
					{ j: { class: "cm-text", html: content }},
					{ k: { class: "cm-key", text: key || "" }}
				]}}
			]}});
            if (onclick && typeof onclick === "function") {
                entry.addEventListener("click", onclick);
                this.actions[entry.id] = onclick;
            }
            return entry;
		}

		addSubItem(item) {
			const [content, cl, arr] = item;
			const parent = tag({ entry: { class: "cm-item submenu", children: [{ line: { class: "cm-btn", children: [{ i: { class: "cm-i " + cl }}, { j: { class: "cm-text", html: content }}]}}]}});
			const subMenu = this.createContextMenu(arr, parent);
			this.parents.push(subMenu);
			parent.append(subMenu);
			return parent;
		}

		addSeparator() {
			return tag({ entry: { class: "cm-separator" }});
		}

        addChild = function(menu, child) {
			let parent;
			(child === null || child === undefined) ? (
				parent = this.menuElement,
				child = menu
			 ) : parent = this.parents[menu];
			const element = this.addItem(child);
			parent.appendChild(element);
			child.length > 3 && (child === menu ? this.elements.push(element) : this.subElements.push(element));
		};

		removeChild = function(menu, item) {
			let parent, child;
			if (typeof menu === "string" && !item && document.getElementById("" + menu)) {
				child = document.getElementById("" + menu);
				if (this.elements.includes(child)) this.elements.splice(this.elements.indexOf(child), 1);
				else this.subElements.splice(this.subElements.indexOf(child), 1);
			} else if (typeof menu === "number" && !item) {
				child = this.elements.length > menu && menu >= 0 ? this.elements[menu] : null;
				if (!child) return;
				this.elements.splice(menu, 1);
			} else {
				child = this.parents.length > menu && menu >= 0 && this.parents[menu].children.length > item && item >= 0 ? this.parents[menu].children[item] : null;
				if (!child) return;
				this.subElements.splice(this.subElements.indexOf(child), 1);
			}
			if (child) {
                if (this.actions[child.id]) child.removeEventListener("click", this.actions[child.id]);
                child.remove();
            }
		};

		destroy = function() {
			const menu = document.querySelector("menu");
            document.removeEventListener("contextmenu", this.oncontextmenu);
			document.removeEventListener("keydown", this.onkeys);
            document.removeEventListener("click", this.oncontextmenuout, true);
            Object.keys(this.actions).forEach(e => document.getElementById(e).removeEventListener("click", this.actions[e]));
			menu && menu.remove();
			this.styleElement.remove();
            this.actions = {};
			this.elements = [];
			this.subElements = [];
			this.parents = [];
			this.menuElement = null;
			this.styleElement = null;
			this.isInit = false;
		};

		events(e) {
			return e === "contextmenu" ? event => this.onContextMenu.call(this, event) :
			e === "contextmenuout" ? event => this.onContextmenuOut.call(this, event) :
			e === "keys" && (event => this.onKey.call(this, event));
		}

        onKey(e) {
			if (!this.menuElement?.classList.contains("show-cm")) return;
			e.preventDefault();
			e.stopPropagation();
            const key = e.key;
            if (key.length > 1) return;
			const element = [...this.menuElement.querySelectorAll(".cm-key")].find(el => el.textContent === key);
            const action = element ? element.closest("entry").id : null;
			if (action && this.actions[action]) this.actions[action]();
			this.menuElement.classList.remove("show-cm");
		}
		onContextMenu(e) {
			e.preventDefault();
			this.showMenu(e);
			document.addEventListener("click", this.oncontextmenuout, true); // <-- CAPTURE
		}

		onContextmenuOut(e) {
            // CHECKS IF THE CONTEXTMENU NEEDS TO BE CLOSED OR NOT
            // composedPath = Array including the whole event path
            if (e.target.classList.contains("disabled")) {
                e.stopPropagation();
                return;
            }
            if (!e.composedPath().includes(this.menuElement) ||
                (e.target.closest("line") && e.target.closest("line").id || !e.target.closest("menu"))) {
				this.menuElement.classList.remove("show-cm");
				document.removeEventListener("click", this.oncontextmenuout, true);
            }
		}

		style() {
			return [
				".cm{position:absolute;min-width:150px;padding:2px;margin:0;border:1px solid #bbb;background-color:#eee;background-image:linear-gradient(to bottom,#fff 0%,#e5e5e5 100px,#e5e5e5 100%);z-index:20000000001;border-radius:3px;box-shadow:1px 1px 4px rgba(0,0,0,.2);opacity:0;transition:transform 0.1s ease-out,opacity 0.1s ease-out;pointer-events:none;z-index:2147483647;}",
				".cm-item{display:block;position:relative;margin:0;padding:0;white-space:nowrap;}",
				".cm-btn{line-height:8px;overflow:visible;-webkit-user-select:none;-moz-user-select:none;-ms-user-select:none;display:flex;width:100%;color:#444;font-family:'Roboto',sans-serif;font-size:13px;text-align:left;align-items:center;cursor:pointer;border:1px solid transparent;white-space:nowrap;padding:8px 8px;border-radius:3px;}",
				".cm-btn::-moz-focus-inner,.cm-btn::-moz-focus-inner{border:0;padding:0;}",
				".cm-text{margin-left:25px;}",
				".cm-btn i{position:absolute;left:8px;top:50%;-webkit-transform:translateY(-50%);transform:translateY(-50%);}",
				".cm-item:hover > .cm-btn{color:#fff;outline:none;background-color:#2E3940;background-image:-webkit-linear-gradient(to bottom,#5D6D79,#2E3940);background-image:linear-gradient(to bottom,#5D6D79,#2E3940);border:1px solid #2E3940;}",
				".cm-item.disabled{opacity:.5;pointer-events:none;}",
				".cm-item.disabled .cm-btn{cursor:default;}",
				".cm-separator{display:block;margin:7px 5px;height:0;border-bottom:1px solid #aaa;}",
				".cm-item.submenu::after{content:'';position:absolute;right:6px;top:50%;-webkit-transform:translateY(-50%);transform:translateY(-50%);border:5px solid transparent;border-left-color:#808080;}",
				".cm-item.submenu:hover::after{border-left-color:#fff;}",
				".show-cm,.cm-item:hover > .cm{opacity:1;-webkit-transform:translate(0,0) scale(1);transform:translate(0,0) scale(1);pointer-events:auto;}",
				".cm-item:hover > .cm{-webkit-transition-delay:100ms;transition-delay:100ms;}",
				".cm-i{display:inline-block;margin:0;padding:0;height:16px;width:16px;text-align:center;z-index:1;}",
				".cm-key {width:100%;text-align:right;text-transform:uppercase;opacity:0.5;}"
			].join("");
		}
	};
	
/**
* Creates contextmenu entries of all loaded projects to choose from, grouped in 20 projects each
* and places it in front of the regular context menu entries
* arr = Array with the structure of the regular contextmenu
*/
async function addProjectsToContextmenu(arr, projects) {

    // create an array consisting of menu entries that group 20 projects each, followed by the basic contextmenu array
    const menu = await addProjectsToContextArray(arr, projects);
    // Destroy the contextmenu if it already exists, create a new one made of the created array
    const contextMenu = new cm(menu);
    contextMenu.positionSubmenus(true);
    const p = currentProject();
    const name = sanitize(p.meta.name);
    if (name && document.querySelector("#cm_" + name)) {
        document.querySelector(".active-menu") && document.querySelector(".active-menu").classList.remove("active-menu");
        document.querySelector(`#cm_${name} i.cm-i`).classList.add("active-menu");
        clearInterval(global.contextmenu_interval);
    }
    return contextMenu;
}

/**
* Reads the options of the project selection (on top right), creates an array of all found options (projects)
* and returns the array it got as argument, containing all projects as menu entries as well
*
* menuArr = Array with the basic contextmenu entries
*/
function addProjectsToContextArray(menuArr = [], projects) {
    return new Promise(resolve => {
        let menu = [i18n.projects, "menu_projects", []];
        global.contextmenu_interval && clearInterval(global.contextmenu_interval);
        // wait for the existing <option> elements of the projects selection dropdown menu
        global.contextmenu_interval = setInterval(() => {
            if (projects.length > 1) {
                clearInterval(global.contextmenu_interval);
                // Use only the <option> elements that contain an id (only these are projects) and sort them by name
                let selection = projects.filter(e => e.dataset.value).sort(sortByTextContent);
                if (!selection.length) resolve(menuArr);
                let s = [...selection];
                const length = s.length;
                // create menu entries containing a submenu of 20 projects each and add them to the contextmenu array
                while (s.length) {
                    let start = selection.indexOf(s[0]) + 1;
                    let index = start + "-" + (s.length < 20 ? length : start + 19);
                    let arr = s.splice(0, 20); 
                    const m = [i18n.projects + (index ? " " + index : ""), "menu-selection"];
                    const entries = [];
                    each(arr, item => entries.push([item.textContent, item.dataset.value, "menu-option", "", () => loadProjectByName(item.dataset.value)]));
                    m.push(entries);
                    menu[2].push(m);
                }
                resolve([menu, ...menuArr]);
            }
        }, 500);
    });
}

export { addProjectsToContextmenu, cm as ContextMenu };
