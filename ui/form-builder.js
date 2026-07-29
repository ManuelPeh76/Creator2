export function createFormBuilder({ tag, each, Id, addDelegatedListener, showInfo, blurContainer }) {

    /**
     * Opens a form with a headline, some info text, input fields and submit/cancel buttons.
     *
     * @function showForm(title,text,formElements,closeOnBlur,resolve);
     * 
     * @param  {String}     title           The headline of the form
     * @param  {String}     text            Some info text that is shown below the headline. You  can use html for styling/formatting
     * @param  {Array}      options         [ (@array formElements) [ (@array input group) { (@object single input item) type, id, name(radio only), value, callback } ] ]
     * @param  {Boolean}    closeOnBlur     If true, the form is closed when it looses focus.
     * @param  {Function}   resolve         A resolve function created by a Promise; Use this, if the form needs to work asyncronous.
     * @param  {Number}     fixWidth        Creates a form with a fixed width. The number is the width in pixels.
     */
    function showForm(title, text, options, closeOnBlur, resolve, fixWidth) {
        const callbacks = [], temp = {};
        let parent = tag({ div: { children: [{ h2: { text: title } }, { p: { html: text } }, { div: { id: "choice" } }] } });
        if (fixWidth) parent.style.width = fixWidth + "px";
        let choice = parent.querySelector("#choice");
        let autofocus = null, container, detailsContainer, lastAction, resolveCallback;
        /* Build the form */
        // Walk through all item groups
        each(options, option => {
            if ((!(option.find(o => o.type === "checkbox" || o.type === "radio") || container) && option.length > 1) || option.find(o => o.type === "select")) {
                const cl = option.find(o => o.type === "select") ? "center" : "center"; //flex-space-evenly";
                tag({ br: {}, parent: choice });
                container = tag({ div: { class: cl }, parent: choice });
                temp.choice = choice;
                choice = container;
            }
            // Walk through all items of a group
            each(option, input => {
                input.type === "details" ? (
                    input.details && input.details === "start" ? (
                        detailsContainer = tag({ br: {}, parent: choice }, { details: { children: [{ summary: { html: input.value } }] }, parent: choice }),
                        temp.choice2 = choice,
                        choice = detailsContainer
                    ) : input.details && input.details === "end" && (
                        temp.choice2.appendChild(choice),
                        choice = temp.choice2,
                        temp.choice2 = detailsContainer = null
                    )
                ) : input.type === "button" ? (
                    //lastAction && !"buttonhtmltext".includes(lastAction) && !temp.choice && tag({ br: {}, parent: choice }),
                    temp.button = tag({ input: { type: input.type, id: input.id || "", class: "modal-button", value: input.value}, parent: choice }),
                    input.style && (temp.button.style = input.style),
                    input.title && (temp.button.title = input.title)
                ) : input.type === "checkbox" ? (
                    lastAction && lastAction !== "checkbox" && tag({ br: {}, parent: choice }),
                    temp.label = tag({ label: { for: input.id, children: [{ input: { type: input.type, id: input.id, class: input.class || "" }}, { span: { html: input.value }}]}, parent: choice }),
                    input.style && (temp.label.style = input.style),
                    input.title && (temp.label.title = input.title),
                    input.checked && (choice.querySelector("#" + input.id).checked = true)
                ) : input.type === "radio" ? (
                    lastAction && tag({ br: {}, parent: choice }),
                    temp.radio = tag({ label: { for: input.id, style: input.style || "", children: [{ input: { type: input.type, name: input.name, id: input.id, class: input.class || "" } }, { text: " " + input.value }] }, parent: choice }),
                    input.title && (temp.radio.title = input.title),
                    input.checked && (choice.querySelector("#" + input.id).checked = true),
                    tag({ br: {}, parent: choice })
                ) : input.type === "select" ? (
                    lastAction && tag({ br: {}, parent: choice }),
                    temp.select = { select: { id: input.id, children: [] } },
                    input.class && (temp.select.select.class = input.class),
                    input.style && (temp.select.select.style = input.style),
                    input.title && (temp.select.title = input.title),
                    each(input.options, option => temp.select.select.children.push({ option: { value: option.value, text: option.text }})),
                    input.text ? (
                        temp.label = { label: { for: input.id, text: input.text || "", children: [temp.select] }, parent: choice },
                        input.label?.style && (temp.label.label.style = input.label.style),
                        tag(temp.label)
                    ) : (temp.select.parent = choice, tag(temp.select))
                ) : input.type === "text" || input.type === "number" ? (
                    lastAction && tag({ br: {}, parent: choice }),
                    temp.element = tag({ label: { for: input.id, html: input.text || "" }, parent: choice }),
                    tag({ input: { type: input.type, id: input.id, class: input.class || "", value: input.value || "", placeholder: input.placeholder || "" }, parent: choice }),
                    input.style && (temp.element.style = input.style),
                    input.title && (temp.element.title = input.title),

                    tag({ br: {}, parent: choice }),
                    input.autofocus != null && (autofocus = temp.element.children[0])
                ) : input.type === "space" ? (
                    input.text ? tag({ div: { html: input.text }, parent: choice }) :
                        tag({ br: {}, parent: choice })
                ) : input.type === "text-node" ? ( 
                    choice.appendChild(document.createTextNode(input.value))
                ) : input.type === "html" && (
                    temp.span = tag({ span: { html: input.value }, parent: choice }),
                    input.id && (temp.span.id = input.id),
                    input.style && (temp.span.style = input.style)
                );

                input.callback && input.resolver && resolve ? resolveCallback = { type: input.type, id: input.id, callback: input.callback, resolve, async: input.async ? true : false } :
                    input.callback && callbacks.push([input.type, input.id, input.callback]);
                lastAction = input.type;
                temp.select = null;
                temp.label = null;
            });
            temp.choice && (
                temp.choice.appendChild(choice),
                choice = temp.choice,
                temp.choice = container = null
            );
        });
        blurContainer(true);
        showInfo({ msg: parent, closeOnBlur, autofocus });
        callbacks.length && each(callbacks, ([type, inputId, callback]) => type === "radio" ? addDelegatedListener(parent, "click", "input[type='radio']", callback) : Id(inputId)[type === "button" ? "onclick" : "onchange"] = callback);
        if (typeof resolveCallback === "object") {
            const { id, type, callback, resolve, async } = resolveCallback;
            Id(id)[type === "button" ? "onclick" : "onchange"] = async ? async () => resolve(await callback()) : () => resolve(callback());
        }
    }

    return showForm;
}
