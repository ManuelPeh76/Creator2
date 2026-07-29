export function createAceController({ Id, updateStatusBar, setEditor }) {

    function attachEditor() {
        /* Ace Editor Setup */
        const editor = ace.edit("editor");
        editor.setTheme(localStorage.editorTheme || "ace/theme/cobalt");
        editor.setOptions({
            enableBasicAutocompletion: true,
            enableLiveAutocompletion: true,
            enableSnippets: true,
            enableAutoIndent: true,
            tabSize: 4,
            scrollPastEnd: 0.5,
            customScrollbar: true,
            autoScrollEditorIntoView: true
        });
        editor.commands.addCommand({ name: "enableLiveAutocompletion", exec: () => (editor.setOption("enableBasicAutocompletion", true), editor.setOption("enableLiveAutocompletion", true), Id("auto-complete").checked = true )});
        editor.commands.addCommand({ name: "disableLiveAutocompletion", exec: () => (editor.setOption("enableLiveAutocompletion", false), editor.setOption("enableBasicAutocompletion", true), Id("auto-complete").checked = false )});
        editor.commands.addCommand({ name: "showKeyboardShortcuts", bindKey: { win: "Ctrl-Alt-h", mac: "Command-Alt-h" }, exec: editor => ace.config.loadModule("ace/ext/keybinding_menu", module => (module.init(editor), editor.showKeyboardShortcuts())) });
        editor.commands.addCommand({ name: "enableAutoIndent", exec: () => (editor.setOption("enableAutoIndent", true), Id("auto-indent").checked = true )});
        editor.commands.addCommand({ name: "disableAutoIndent", exec: () => (editor.setOption("enableAutoIndent", false), Id("auto-indent").checked = false )});
        setEditor(editor);
        editor.on("changeSelection", updateStatusBar);
        editor.on("changeCursor", updateStatusBar);
        updateStatusBar();
        Id("auto-indent").checked = true;
        return editor;
    }

    function keepAceStyle() {
        /* To keep the editor toolbar and statusbar in ace style, their style classes need to be set manually each time the ace theme changes. */
        let classList = [...document.querySelector(".editor").classList];
        classList = classList.filter(cl => cl !== "editor" && cl !== "ace_editor");
        Id("toolbar").className = "toolbar " + classList.join(" ");
        Id("inner-status").className = classList.join(" ");
    }

    return { attachEditor, keepAceStyle };
}
