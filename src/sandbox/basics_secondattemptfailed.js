const allComponents = {};

const supportedEvents = ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout', 'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'keydown', 'keypress', 'keyup', 'load', 'unload', 'abort', 'error', 'resize', 'scroll', 'select', 'change', 'submit', 'reset', 'focus', 'blur', 'focusin', 'focusout', 'DOMActivate', 'DOMSubtreeModified', 'DOMNodeInserted', 'DOMNodeRemoved', 'DOMNodeRemovedFromDocument', 'DOMNodeInsertedIntoDocument', 'DOMAttrModified', 'DOMCharacterDataModified', 'loadstart', 'progress', 'loadend']

export default async function mount(model, element) {
    //for selectors, this is an example of what you're looking for [\\:text] (you've forgotten the escape string like 5 times)
    if (!element) {
        element = document.body;
    }

    //first let's load all the components
    element.querySelectorAll('[\\:component]').forEach(c => {
        allComponents[c.attributes.getNamedItem(':component').value] = { loaded: false };
    })
    for (const componentName in allComponents) {
        if (!allComponents[componentName].loaded) {
            await loadComponentRecurse(componentName);
        }
    }

    //now let's turn the model into a proxy observable
    let viewmodel = new Viewmodel(model);

    //and finally we can hook everything up to the model
    //:text
    bindText(viewmodel, element);
    //:input
    bindInput(viewmodel, element);
    //:visible
    bindVisible(viewmodel, element);
    //@{action} use supportedEvents above
    supportedEvents.forEach(eventType => {
        bindAction(viewmodel, element, eventType);
    })
    //:ref
    bindRefs(viewmodel, element);
    //:component :{inputname}="{var}" and :inputs="{}"
    bindComponents(viewmodel, element);
    //:list= :component=
    bindLists(viewmodel, element);

    return viewmodel;
}
function bindLists(viewmodel, element) {
    //tricky dicky shit gonna happen here
    //items get added and removed, gotta get those so probably replace the array with a proxy and handle all that shit by shifting aroudn the dom elements, this could get expensive if done lazily
}
function bindComponents(viewmodel, element) {
    element.querySelectorAll('[\\:component]').forEach(el => {
        //let's make sure it's not a list or other component based inserter, this is JUST for single instance compnents
        if (!el.attributes.getNamedItem(':list')) {
            let attribute = el.attributes.getNamedItem(':component');
            let template = allComponents[attribute.value];
            let clonedTemplate = document.importNode(template.templateElement.content, true);
            el.appendChild(clonedTemplate);
            let entryElement = el.children[0];

            //two ways, listing inputs to bind or handing over an object to bind all fields
            let inputsAttribute = el.attributes.getNamedItem(':inputs');
            if (inputsAttribute) {
                //do the object binding
                //you may want to reconsider this, it would have the side effect of having users provide complex objects to the data object... how would this play out when those are screwed with and replaced with observables and such, just kind a messy thing to sort out and will be exactly whe you run into with complex list bindings... so let's not do it this way and keep it simple with primitives for now
                console.log('you havent finished the object component binding and you may not want to support it read above comment if you waver')
            } else {
                //do field binding
                //DECISION: all bindings on a component are swallowed as input, if you want to do visibility or something like that, do it within or external to a component tag
                let inputs = {};
                [...el.attributes].filter(att => att.name.startsWith(':') && att.name != ':component').forEach(att => {
                    let moduleInputNameCorrected = Object.keys(template.module.default.inputs).find(moduleInputName => moduleInputName.toUpperCase() == att.name.substr(1).toUpperCase());
                    let observable = viewmodel._data[att.value] ?? viewmodel._model.inputs[att.value];
                    if (moduleInputNameCorrected) {
                        if (observable) {
                            inputs[moduleInputNameCorrected] = observable;
                        } else {
                            //fallback to default value defined in component input
                            inputs[moduleInputNameCorrected] = new Observable(model.inputs[moduleInputNameCorrected]);
                        }
                    } else {
                        console.error(`during binding of inputs to component ${attribute.value} could not find target input ${att.name} to bind ${att.value} to`);
                    }
                });
                mount({
                    inputs: inputs,
                    data: template.module.default.data,
                    methods: template.module.default.methods
                }, entryElement);
            }
        }
    })
}
function bindRefs(viewmodel, element) {
    element.querySelectorAll('[\\:ref]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':ref');
        viewmodel._context.refs[attribute.value] = el;
    });
}
function bindAction(viewmodel, element, eventType) {
    element.querySelectorAll(`[\\@${eventType}]`).forEach(el => {
        let attribute = el.attributes.getNamedItem(`@${eventType}`);

        let action = viewmodel._context.methods[attribute.value];
        if (action) {
            el.addEventListener(eventType, ev => {
                action(ev);
            });
        } else {
            console.error(`found @${eventType}=${attribute.value} but no matching method name found on given model`);
        }
    })
}
function bindVisible(viewmodel, element) {
    element.querySelectorAll('[\\:visible]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':visible');

        let observable = viewmodel._data[attribute.value] ?? viewmodel._model.inputs[attribute.value];
        if (observable) {
            observable.subscribe(updatedValue => {
                el.style.display = !!updatedValue ? '' : 'none';
            });
            el.style.display = !!observable.value ? '' : 'none';
        } else {
            console.error(`found :visible=${attribute.value} but no matching variable name found on given model`);
            return;
        }

    });
}
function bindInput(viewmodel, element) {
    element.querySelectorAll('[\\:value]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':value');

        let observable = viewmodel._data[attribute.value] ?? viewmodel._model.inputs[attribute.value];
        if (observable) {
            el.addEventListener("input", ev => {
                observable.value = el.value;
            });
            observable.subscribe(updatedValue => {
                el.value = updatedValue
            });
            el.value = observable.value;
        } else {
            console.error(`found :value=${attribute.value} but no matching variable name found on given model`);
            return;
        }

    });
}
function bindText(viewmodel, element) {
    element.querySelectorAll('[\\:text]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':text');

        let observable = viewmodel._data[attribute.value] ?? viewmodel._model.inputs[attribute.value];
        if (observable) {
            observable.subscribe(updatedValue => {
                el.textContent = updatedValue;
            });
            el.textContent = observable.value;
        } else {
            console.error(`found :text=${attribute.value} but no matching variable name found on given model`);
            return;
        }

    });
}

async function loadComponentRecurse(name) {
    //check if it's already been loaded and return early
    let component = allComponents[name];
    if (component && component.loaded) {
        return;
    }

    //get the js and template, record as loaded
    let module = await import(`./${name}.js`);
    let template = await (await fetch(`./${name}`)).text();
    component.loaded = true;
    component.module = module;
    component.template = template;
    component.templateElement = document.createElement('template');
    component.templateElement.innerHTML = template

    //check for any sub components
    component.templateElement.content.querySelectorAll('[\\:component]').forEach(c => {
        let name = c.attributes.getNamedItem(':component').value;
        if (!allComponents[name])
            allComponents[name] = { loaded: false };
    });

    for (const nextComponent in allComponents) {
        if (!allComponents[nextComponent].loaded) {
            await loadComponentRecurse(nextComponent);
        }
    }
}

//runs the data constructor, builds a context for methods to run in
class Viewmodel {
    constructor(model) {
        this._model = model;
        this._data = {};
        let self = this;

        //take the data constructor provided, and turn all the fields into observables
        let freshData = {};
        if (typeof (model.data) == 'function') {
            freshData = model.data();
        }
        Object.keys(freshData).forEach(k => {
            if (typeof (freshData[k]) == 'object') {
                if (Array.isArray(freshData[k])) {
                    console.error('unfortunately youve backed yourself into a corner, looks like another data structure is required, maybe you should actualy try architecting it dummy');
                } else {
                }
            } else {
                this._data[k] = new Observable();
            }
        });

        //build up the context object to remap onto method calls
        //I hate doing this but I'm too lazy to rewite context switching methods below
        let inputs = model.inputs ?? {};
        this._context = {
            inputs: new Proxy(inputs, {
                get(target, prop, receiver) {
                    return inputs[prop].value;
                },
                set(target, prop, newValue) {
                    inputs[prop].value = newValue;
                    return true;
                }
            }),
            data: new Proxy(freshData, {
                get(target, prop, receiver) {
                    return self._data[prop].value;
                },
                set(target, prop, newValue) {
                    if (self._data[prop]) {
                        self._data[prop].value = newValue;
                        return true;
                    } else {
                        self._data[prop] = new Observable(newValue);
                    }
                },
            }),
            refs: {},
            methods: {},
        }

        //redirect context of method's this to the proxy objects and inputs
        if (typeof (model.methods) == 'object') {
            Object.keys(model.methods).forEach(k => this._context.methods[k] = new Proxy(model.methods[k], {
                apply(target, thisArg, argumentList) {
                    return target.apply(self._context, argumentList);
                }
            }))
        }
    }
}

class Observable {
    constructor(value) {
        this._value = value;
        this._subscribers = [];
    }

    publish() {
        this._subscribers.forEach(s => {
            s(this._value);
        })
    }

    subscribe(subscriber) {
        this._subscribers.push(subscriber);
    }
    unsubscribe(subscriber) {
        //this._subscribers.indexOf(subscriber)
        //probably a todo here
    }

    get value() {
        return this._value;
    }
    set value(newValue) {
        if (this._value !== newValue) {
            this._value = newValue;
            this.publish();
        }
    }
}

