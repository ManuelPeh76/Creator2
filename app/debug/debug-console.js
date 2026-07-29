import { getEvalValue } from "../renderer.js";

export function attachDebugConsole({ tag, History, prompt, jsonStringify }) {
    /* 
        For Debugging only. Displays a line on ESC key press to enter code to be executed in the console.
        On ENTER the code is executed.
        On ESC key the Line closes, can aslways be reopened by another ESC press
    */

    let evalDiv, evalHistory, inp, btn;
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") {
            if (!evalDiv) {
                evalDiv = tag({ div: { id: "eval-div", style: `position:absolute;top:47%;left:5%;padding:10px;width:90%px;background:#333;border:#fff 1px solid;color:#fff;z-index:10`, children: [{ input: { type: "text", id: "inp"}}, { button: { id: "inp-btn", text: "Ok" }}]}, parent: document.body});
                inp = document.getElementById("inp");
                btn = document.getElementById("inp-btn");
                btn.onclick = () => console.log(getEvalValue(inp.value));
                if (!evalHistory) evalHistory = new History(inp);
                inp.focus();
            } else {
                evalDiv.remove();
                evalDiv = null;
            }
        }
        if (e.key === "Enter") {
            if (document.activeElement !== inp) return;
            e.preventDefault();
            e.stopPropagation();
            if (inp && inp.value) btn.onclick();
        }
    });

}