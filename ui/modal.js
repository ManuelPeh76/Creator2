export function createModalApi({ tag, Id, bindEsc, getI18n, getProjectLock, setProjectLock, global }) {

    function blurContainer(blur = true) {
        document.querySelector(".backdrop").classList.toggle("hidden", !blur);
    }

    /**
     * Creates a modal dialog element with the specified HTML content.
     * @function createModal
     * @param {string} html - The HTML content to display in the modal body
     * @param {Object} options - Configuration options for the modal
     * @param {string} [options.id="modal"] - The unique identifier for the modal element
     * @param {boolean} [options.canCancel=true] - Whether to include a Cancel button in the modal
     * @returns {HTMLDivElement} A configured modal div element with OK and Cancel buttons
     */
    function createModal(html, { id = "modal", canCancel = true } = {}) {
        const i18n = getI18n();
        const modal = tag({ div: { class: "modal", id: id || "modal", style: "padding:15px" }});
        if (html instanceof Element) modal.append(html);
        modal.innerHTML += `${html instanceof Element ? "" : html}<div align="center"><button id="${id}_ok" style="padding:5px 10px;margin:10px;height:30px;">${i18n.ok}</button>${canCancel ? `<button id="${id}_cancel" style="padding:5px 10px;margin:10px;height:30px;">${i18n.cancel}</button>` : ""}</div>`;
        return modal;
    }

    /**
     * Displays a modal prompt dialog and manages its lifecycle.
     * @function prompt
     * @param {string|Element} html - The HTML content to display in the modal.
     * @param {Object} options - Configuration options for the prompt.
     * @param {string} [options.focusElement = null] - The ID of the element to focus when the modal opens.
     * @param {Function} [options.checkFn = null] - Executed before callback. Must return true for callback to execute.
     * @param {Function} [options.callback = null] - Async callback function executed when OK button is clicked.
     * @param {string} [options.id = "prompt_modal"] - The unique identifier for the modal element.
     * @param {boolean} [options.canCancel = true] - Whether to include a Cancel button in the modal.
     * @returns {void}
     * 
     */
    function prompt(html, options = {}) {
        if (getProjectLock()) return;
        setProjectLock(true);
        blurContainer(true);
        const { focusElement = null, precall = null, callback = null, checkFn = null, err = null, id = "prompt_modal", canCancel = true } = options || {};
        const modal = createModal(html, { id, canCancel });
        const finish = () => {
            setProjectLock(false);
            blurContainer(false);
            modal.remove();
        };
        document.body.append(modal);
        Id(`${id}_ok`).onclick = async e => checkFn ? checkFn() && (callback && await callback(e), finish()) : (callback && await callback(e), finish());
        Id(`${id}_cancel`) && (Id(`${id}_cancel`).onclick = finish);
        if (precall && typeof precall === "function") precall();
        focusElement && setTimeout(() => Id(focusElement).focus(), 0);
        bindEsc(finish);
    }
    
    /**
     * Displays a confirmation modal dialog with custom HTML content
     * @function confirm
     * @param {string} html - The HTML content to display in the modal
     * @param {Object} options - Configuration options
     * @param {Function} [options.callback] - Async callback function executed when OK button is clicked
     * @param {string} [options.id="confirm_modal"] - Unique identifier for the modal element
     * @returns {void}
     */
    function confirm(html, { callback = null, id = "confirm_modal" } = {}) {
        if (getProjectLock()) return;
        setProjectLock(true);
        blurContainer(true);
        const modal = createModal(html, { id });
        document.body.append(modal);
        bindEsc(() => { blurContainer(false); Id(id).remove(); });
        Id(`${id}_ok`).onclick = async function (e) {
            setProjectLock(false);
            callback && await callback(e);
            blurContainer(false);
            Id(id).remove();
        };
        if (Id(`${id}_cancel`)) Id(`${id}_cancel`).onclick = () => {
            setProjectLock(false);
            blurContainer(false);
            Id(id).remove();
        };
    }

    /**
     * Displays or manages a modal information dialog with optional auto-focus and close-on-blur functionality.
     * 
     * @param {string|Element|null} [msg=null] - The message or element to display in the modal.
     *                                             If string starting with "+", appends to existing content.
     *                                             If empty string, close the modal.
     *                                             If Element, append or replace modal content.
     *                                             If null, return current innerHTML or opens modal.
     * @param {boolean|null} [closeOnBlur=null] - If true, close the modal when clicking outside of it.
     * @param {Element|null} [autofocus=null] - Element to focus automatically when the modal opens.
     * @param {boolean|null} [openOnly=null] - If true and msg is null, only displays the modal without returning content.
     * 
     * @returns {string|undefined} - Return the modal's innerHTML if msg is null and openOnly is falsy;
     *                               otherwise returns undefined.
     * 
     * @example
     * // Display a simple message
     * showInfo("Hello World");
     * 
     * @example
     * // Display with auto-focus and close when clicking outside
     * const input = document.querySelector("input");
     * showInfo("Please enter text:", true, input);
     * 
     * @example
     * // Close the modal
     * showInfo("");
     */
    function showInfo({ msg = null, closeOnBlur = null, autofocus = null, openOnly = null, fixWidth = null } = {}) {
        global.modalTarget = global.modalTarget || document.createElement("div");
        global.modalTarget.className = "info-modal";
        if (fixWidth) global.modalTarget.style.width = fixWidth + "px";
        if (!document.body.contains(global.modalTarget)) document.body.appendChild(global.modalTarget);
        if (msg === null) return openOnly ? (global.modalTarget.style.display = "flex") : global.modalTarget.innerHTML;
        if (msg === "") {
            global.modalTarget.style.width = "";
            global.modalTarget.remove();
            blurContainer(false);
        } else {
            if (typeof msg === "string") {
                blurContainer(true);
                global.modalTarget.innerHTML = msg.startsWith("+") ? global.modalTarget.innerHTML + msg.slice(1) : msg;
                global.modalTarget.style.display = "flex";
                autofocus && (autofocus.setAttribute("autofocus", ""), setTimeout(() => autofocus.focus(), 200));
            } else if (msg instanceof Element) {
                blurContainer(true);
                if (!msg.getAttribute("add")) global.modalTarget.innerHTML = "";
                global.modalTarget.append(msg);
                global.modalTarget.style.display = "flex";
                autofocus && setTimeout(() => autofocus.focus(), 200);
            } else {
                blurContainer(false);
                global.modalTarget.remove();
            }
            if (closeOnBlur) {
                setTimeout(() => {
                    document.onclick = function (e) {
                        if (!(global.modalTarget.contains(e.target) || global.modalTarget === e.target)) {
                            blurContainer(false);
                            global.modalTarget.remove();
                            document.onclick = null;
                        };
                    };
                }, 10);
            }
            bindEsc(() => { blurContainer(false); global.modalTarget?.remove(); });
        }
    }

    return { blurContainer, createModal, prompt, confirm, showInfo };
}