const allComponents = {};
const supportedEvents = ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout', 'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'keydown', 'keypress', 'keyup', 'load', 'unload', 'abort', 'error', 'resize', 'scroll', 'select', 'change', 'submit', 'reset', 'focus', 'blur', 'focusin', 'focusout', 'DOMActivate', 'DOMSubtreeModified', 'DOMNodeInserted', 'DOMNodeRemoved', 'DOMNodeRemovedFromDocument', 'DOMNodeInsertedIntoDocument', 'DOMAttrModified', 'DOMCharacterDataModified', 'loadstart', 'progress', 'loadend']
var incrementableId = 0;

export default async function mount(model, element) {
    //for selectors, this is an example of what you're looking for [\\:text] (you've forgotten the escape string like 5 times)
    if (!element) {
        element = document.body;
    }

    //first let's load all the components
    element.querySelectorAll('[\\:component]').forEach(c => {
        if (!allComponents[c.attributes.getNamedItem(':component').value])
            allComponents[c.attributes.getNamedItem(':component').value] = { loaded: false };
    })
    for (const componentName in allComponents) {
        if (!allComponents[componentName].loaded) {
            await loadComponentRecurse(componentName);
        }
    }

    //now let's turn the model into a viewmodel
    let viewmodel = new Viewmodel(model, element);

    //and finally we can hook everything up to the model
    //:text
    bindText(viewmodel, element);
    //:input
    bindInput(viewmodel, element);
    //:visible
    bindVisible(viewmodel, element);
    //@{action} use supportedEvents above
    supportedEvents.forEach(eventType => bindAction(viewmodel, element, eventType));
    //:ref
    bindRefs(viewmodel, element);
    //:component :{inputname}="{var}" and :inputs="{}"
    bindComponents(viewmodel, element);
    //:list= :component=
    bindLists(viewmodel, element);

    viewmodel._mounted.apply(viewmodel._methodContext);

    return viewmodel;
}
async function bindLists(viewmodel, element) {
    element.querySelectorAll('[\\:list]').forEach(async el => {
        let componentAttribute = el.attributes.getNamedItem(':component');
        let template = allComponents[componentAttribute.value];
        let inputKey = el.attributes.getNamedItem(':list').value;
        let bindList = viewmodel._data._data[inputKey] ?? viewmodel._inputs._data[inputKey];
        if (bindList) {
            bindList.subscribe(l => handleListChanged(viewmodel, el, l, template));
            handleListChanged(viewmodel, el, bindList, template)
        } else {
            console.error(`could not find property to bind list to: ${inputKey}`)
        }
    })
}
async function handleListChanged(parentViewmodel, el, bindList, template) {
    el.innerHTML = '';
    for (const bkey in bindList._data) {
        let inputObject = bindList._data[bkey];
        if (!inputObject._viewmodel) {
            let clonedTemplate = document.importNode(template.templateElement.content, true);
            el.appendChild(clonedTemplate);
            let appendedChild = el.lastChild;

            //wire up events
            let events = {};
            Object.entries(template.module.default.events ?? {}).forEach(([name, func]) => {
                let found = [...el.attributes].find(att => att.name.toUpperCase() == `@${name.toUpperCase()}`);
                if (found) {
                    events[name] = parentViewmodel._methods[found.value];
                } else {
                    events[name] = () => { };
                }
            })

            if (inputObject._proxy) {
                //object binding
                let inputs = {};
                for (const componentDefinedInput in template.module.default.inputs) {
                    inputs[componentDefinedInput] = inputObject._data[componentDefinedInput] ?? template.module.default.inputs[componentDefinedInput];
                }
                inputObject._viewmodel = { _element: appendedChild }; //recurse can create more need this here
                inputObject._viewmodel = await mount({
                    inputs: ensureObservable(inputs),
                    data: template.module.default.data,
                    events: events,
                    methods: template.module.default.methods,
                    mounted: template.module.default.mounted,
                }, appendedChild);
            } else {
                //item binding, probably should do something with these viewmodels
                inputObject._viewmodel = { _element: appendedChild }; //recurse can create more need this here
                inputObject._viewmodel = await mount({
                    inputs: ensureObservable({
                        item: inputObject
                    }),
                    data: template.module.default.data,
                    events: events,
                    methods: template.module.default.methods,
                    mounted: template.module.default.mounted,
                }, appendedChild);
            }
        } else {
            el.appendChild(inputObject._viewmodel._element)
        }
    }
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

            //wire up events
            let events = {};
            Object.entries(template.module.default.events ?? {}).forEach(([name, func]) => {
                let found = [...el.attributes].find(att => att.name.toUpperCase() == `@${name.toUpperCase()}`);
                if (found) {
                    events[name] = viewmodel._methods[found.value];
                } else {
                    events[name] = () => { };
                }
            })

            //two ways, listing inputs to bind or handing over an object to bind all fields
            let inputsAttribute = el.attributes.getNamedItem(':inputs');

            if (inputsAttribute) {
                //do the object binding

                let inputs = {};
                let viewmodelInputObject = viewmodel._data._data[inputsAttribute.value] ?? viewmodel._inputs._data[inputsAttribute.value];
                if (!viewmodelInputObject) {
                    console.error(`during object binding of inputs to component :inputs could not find target ${inputsAttribute.value}`);
                } else {
                    for (const componentDefinedInput in template.module.default.inputs) {
                        inputs[componentDefinedInput] = viewmodelInputObject._data[componentDefinedInput] ?? template.module.default.inputs[componentDefinedInput];
                    }
                }

                mount({
                    inputs: ensureObservable(inputs),
                    data: template.module.default.data,
                    methods: template.module.default.methods,
                    mounted: template.module.default.mounted,
                    events: events,
                }, entryElement);
            } else {
                //do field binding
                //DECISION: all bindings on a component are swallowed as input, if you want to do visibility or something like that, do it within or external to a component tag
                let inputs = {};
                let attributeDefinedInputs = [...el.attributes].filter(att => att.name.startsWith(':') && att.name != ':component');
                for (const componentDefinedInput in template.module.default.inputs) {
                    let foundBinding = attributeDefinedInputs.find(i => i.name.substr(1).toUpperCase() == componentDefinedInput.toUpperCase());

                    if (foundBinding) {
                        inputs[componentDefinedInput] = viewmodel._data._data[foundBinding.value] ?? viewmodel._inputs._data[foundBinding.value];
                    } else {
                        inputs[componentDefinedInput] = template.module.default.inputs[componentDefinedInput];
                    }
                }

                mount({
                    inputs: ensureObservable(inputs),
                    data: template.module.default.data,
                    methods: template.module.default.methods,
                    mounted: template.module.default.mounted,
                    events: events,
                }, entryElement);
            }
        }
    })
}
function bindRefs(viewmodel, element) {
    element.querySelectorAll('[\\:ref]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':ref');
        viewmodel._methodContext.refs[attribute.value] = el;
    });
}
function bindAction(viewmodel, element, eventType) {
    element.querySelectorAll(`[\\@${eventType}]`).forEach(el => {
        if (el.attributes.getNamedItem(':component')) //this excludes the events binding on components
            return;

        let attribute = el.attributes.getNamedItem(`@${eventType}`);

        let action = viewmodel._methods[attribute.value];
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
        let inverted = false;
        let val = attribute.value;
        if (attribute.value.startsWith('!')) {
            inverted = true;
            val = val.substr(1);
        }

        let observable = viewmodel._data._data[val] ?? viewmodel._inputs._data[val];
        if (observable) {
            if (!inverted) {
                observable.subscribe(updatedValue => {
                    el.style.display = !!updatedValue.value ? '' : 'none';
                });
                el.style.display = !!observable.value ? '' : 'none';
            } else {
                observable.subscribe(updatedValue => {
                    el.style.display = !updatedValue.value ? '' : 'none';
                });
                el.style.display = !observable.value ? '' : 'none';
            }
        } else {
            console.error(`found :visible=${attribute.value} but no matching variable name found on given model`);
            return;
        }

    });
}
function bindInput(viewmodel, element) {
    element.querySelectorAll('[\\:value]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':value');

        let observable = viewmodel._data._data[attribute.value] ?? viewmodel._inputs._data[attribute.value];
        if (observable) {
            if (el.tagName.toUpperCase() == 'INPUT') {
                let inputType = el.attributes.getNamedItem('type').value;
                if (['checkbox', 'radio'].includes(inputType)) {
                    //special case boolean conversions
                    el.addEventListener('change', ev => {
                        observable.value = el.checked;
                    });
                    observable.subscribe(updatedValue => {
                        el.checked = !!updatedValue.value;
                    });
                    el.checked = !!observable.value;
                } else {
                    //normal input events from text, date, etc...
                    el.addEventListener('input', ev => {
                        observable.value = el.value;
                    });
                    observable.subscribe(updatedValue => {
                        el.value = updatedValue.value;
                    });
                    el.value = observable.value;
                }
            } else {
                //TODO further bindings like select, and other things here, defaulting to input and value for now to handle common case of textarea
                el.addEventListener('input', ev => {
                    observable.value = el.value;
                });
                observable.subscribe(updatedValue => {
                    el.value = updatedValue.value;
                });
                el.value = observable.value;
            }
        } else {
            console.error(`found :value=${attribute.value} but no matching variable name found on given model`);
            return;
        }

    });
}
function bindText(viewmodel, element) {
    element.querySelectorAll('[\\:text]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':text');

        let observable = viewmodel._data._data[attribute.value] ?? viewmodel._inputs._data[attribute.value];
        if (observable) {
            observable.subscribe(updatedValue => {
                el.textContent = updatedValue.value;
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
    let template = await (await fetch(`./${name}.html`)).text();
    if (template == '') {
        console.error('failed to load template', name)
        return false;
    }
    template = template.trim(); //leading and traling whitespace mess up node generation when assumed nodes inserted are 1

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

class Viewmodel {
    constructor(model, element) {
        incrementableId++;
        this._id = incrementableId;
        this._data = {};
        this._inputs = {};
        this._methods = {};
        this._events = model.events;
        this._mounted = typeof (model.mounted) == 'function' ? model.mounted : (() => { });
        this._element = element;

        //data constructor first, then turn into observables
        let constructedData = {};
        if (typeof (model.data) == 'function') {
            constructedData = model.data();
        } else {
            console.error('building viewmodel failed, data was not a constructor function');
        }
        if (typeof (this._data) != 'object') {
            console.error('building viewmodel failed, data constructor did not return object', model.data);
            constructedData = {};
        }

        this._data = new ObservableProxy(constructedData);
        this._inputs = ensureObservable(model.inputs ?? {});

        this._methodContext = {
            inputs: this._inputs._proxy,
            data: this._data._proxy,
            refs: {},
            events: model.events,
            methods: {},
        };

        let self = this;
        if (model.methods && typeof (model.methods) == 'object') {
            for (const methodKey in model.methods) {
                let methodProxy = new Proxy(model.methods[methodKey], {
                    apply(target, thisArg, argumentList) {
                        return target.apply(self._methodContext, argumentList);
                    }
                })
                this._methodContext.methods[methodKey] = methodProxy;
                this._methods[methodKey] = methodProxy;
            }
        }

        if (model._events) {
            for (const eventKey in model.events) {
                let defaultMethod = () => { };
                this._events[eventKey] = defaultMethod;
                this._methodContext.events[eventKey] = defaultMethod;
            }
        }
    }
}

function ensureObservable(item) {
    return item instanceof ObservableProxy ? item : new ObservableProxy(item);
}

class ObservableProxy {
    constructor(value) {
        incrementableId++;
        this._id = incrementableId;
        let self = this;
        this._subscribers = [];

        if (typeof (value) == 'object') {
            if (Array.isArray(value)) {
                this._data = value.map(item => ensureObservable(item));
            } else {
                this._data = {};
                for (const key in value) {
                    this._data[key] = ensureObservable(value[key]);
                }
            }
            this._proxy = new Proxy(value, {
                get(target, prop, receiver) {
                    if (self._data[prop])
                        return self._data[prop]._proxy ?? self._data[prop].value ?? self._data[prop];
                    else
                        return undefined;
                },
                set(target, prop, newVal) {
                    console.debug('set', prop, self._data[prop], newVal)
                    if (self._data[prop]) {
                        if (self._data[prop]._proxy) {
                            if (typeof (newVal) == 'object') {
                                //self._data[prop] we could send a replaced() to this
                                let observedNewval = ensureObservable(newVal);
                                if (Array.isArray(self._data[prop]._data) && Array.isArray(newVal)) {
                                    //a little shim here to maintain full replace list subscriptions for list changes
                                    observedNewval._subscribers = self._data[prop]._subscribers;
                                }
                                self._data[prop] = observedNewval;
                                self.updated();
                                if (Array.isArray(self._data[prop]._data) && Array.isArray(newVal)) {
                                    //a little shim is for executing the updates passed from the previous list
                                    self._data[prop].updated();
                                }
                                return true;
                            } else {
                                // console.log('converted observed to primitive');
                                delete self._data[prop]._proxy;
                                self._data[prop].value = newVal;
                                self.updated();
                                return true;
                            }
                        } else {
                            if (typeof (newVal) == 'object') {
                                // console.log('converted primitive to observable object');
                                self._data[prop] = ensureObservable(newVal);
                                self.updated();
                                return true;
                            } else {
                                if (Array.isArray(self._data)) {
                                    if (isNaN(prop)) {
                                        self._data[prop] = newVal;
                                    } else {
                                        self._data[prop].value = newVal;
                                    }
                                } else {
                                    self._data[prop].value = newVal;
                                }
                                self.updated();
                                return true;
                            }
                        }
                    } else {
                        self._data[prop] = ensureObservable(newVal);
                        self.updated();
                    }

                    return true;
                },
                deleteProperty(target, key) {
                    delete self._data[key]
                    return true;
                }
            });
        } else {
            this._data = value;
        }
    }

    //these may be added in the future to make list element rebuilding more efficient
    //but the current solution is... workable

    // //called when primitive data model is directly updated
    // updated(prev, updated) {
    //     console.log('updated', this._id, prev, updated);
    //     this._subscribers.forEach(s => s('updated', this));
    // }
    // //called when there is a swap of one observable taking another observable's place
    // replaced(replacedby) {
    //     console.log('replaced', this._id, this, replacedby);
    //     this._subscribersChanged.forEach(s => s('replaced', this, replacedby));
    // }
    // //called when this observable is disappearing entirely
    // removed() {
    //     console.log('remove', this._id, this);
    //     this._subscribers.forEach(s => s('removed', this));
    // }
    updated() {
        this._subscribers.forEach(s => s(this));
    }

    subscribe(subscriber) {
        this._subscribers.push(subscriber);
    }

    get value() {
        return this._proxy ?? this._data;
    }
    set value(newValue) {
        if (this._proxy) {
            console.error('todo implement value set on proxy type')
        } else if (this._data !== newValue) {
            this._data = newValue;
            this.updated();
        }
    }
}
