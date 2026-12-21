const allComponents = {};
const supportedEvents = ['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout', 'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'keydown', 'keypress', 'keyup', 'load', 'unload', 'abort', 'error', 'resize', 'scroll', 'select', 'change', 'submit', 'reset', 'focus', 'blur', 'focusin', 'focusout', 'DOMActivate', 'DOMSubtreeModified', 'DOMNodeInserted', 'DOMNodeRemoved', 'DOMNodeRemovedFromDocument', 'DOMNodeInsertedIntoDocument', 'DOMAttrModified', 'DOMCharacterDataModified', 'loadstart', 'progress', 'loadend']
const supportedBooleanBindings = ['contenteditable', 'controls', 'disabled', 'draggable', 'hidden', 'loop', 'multiple', 'muted', 'name', 'novalidate', 'open', 'playsinline', 'preload', 'readonly', 'required', 'reversed', 'selected', 'spellcheck'];
const supportedStringBindings = ['alt', 'href', 'id', 'list', 'method', 'muted', 'pattern', 'placeholder', 'poster', 'referrerpolicy', 'rel', 'role', 'scope', 'shape', 'sizes', 'src', 'srclang', 'summary', 'target', 'title', 'translate', 'type', 'usemap', 'wrap'];
const supportedNumberBindings = ['cols', 'height', 'high', 'low', 'max', 'maxlength', 'minlength', 'min', 'optimum', 'rows', 'rowspan', 'size', 'span', 'start', 'step', 'tabindex', 'width'];
const supportedTagsForTwoWayBindings = ['input', 'textarea', 'select']
var _incrementableId = 0;
function nextId() { return ++_incrementableId; }

//goals this time around:
// - inline list and component templating
// - all input types (textarea, select, radio, etc.)
// - expand attribute bindings to all common attributes and their primitive type conversions (boolean, number, string)
// - class and style binding system

//inline components
// - must consider local and parent scopes, this might be best represented as an array or some traversable structure to traverse when a local miss happens during binding
// - this could be represented as a ._parent on a generated binding viewmodel/template

//select has several options (no pun intended):
// :selected="varname" would receive an option on selection change
// 1. :options data format: [{name: 'name', value: 'value'}]
// 2. :options data format for groups: [{group: {name: 'group name', options: [{name: 'name', value: 'value'}]}}]
// 3. :options ['value1', 'value2', 'value3'] where name and value are the same and we don't care much, the selected bind would still be constructed to {name: 'value1', value: 'value1'} for consistency
// disable attribute should be supported on options and groups
// <select :model="variablename" :options="optionsData" />
// if multiple selection enabled, selected data bind will be array of name/value values

//radio inputs are goofy, but doable, something like
// <input type="radio" :model="varname" name="group1" value="valuehere"/>
// <input type="radio" :model="varname" name="group1" value="anotherValue"/>
// there's not a lot of other options for binding without getting weird with generating labels and getting complicated and handholdy, let's just leave it as self-defining

export default async function mount(model, element) {
    if (!element) {
        element = document.body;
    }

    await loadComponentsRecusively(element);

    let viewmodel = await mountInternal(model, element);

    //fire this models's mounted method - this will recurse the the data structure and fire mounted on all attached viewmodels as well
    viewmodel._mounted.apply(viewmodel._methodContext);
}

async function loadComponentsRecusively(element) {
    element.querySelectorAll('[\\:component]').forEach(c => {
        if (!allComponents[c.attributes.getNamedItem(':component').value])
            allComponents[c.attributes.getNamedItem(':component').value] = { loaded: false };
    });
    for (const componentName in allComponents) {
        if (!allComponents[componentName].loaded) {
            await loadComponentRecurse(componentName);
        }
    }
}
async function loadComponentRecurse(name) {
    //check if it's already been loaded and return early
    let component = allComponents[name];
    if (component && component.loaded) {
        return;
    }

    //get the js and template, record as loaded
    try {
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

    } catch (error) {
        console.error('failed to load template', name, error);
        throw error;
    }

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

/**
 * this class takes a model and element, builds up it's internal structure, constructs the data, and generates proxies around all data and methods, redirecting all method context to a similar proxies structure as the input model
 */
class Viewmodel {
    constructor(model, element) {
        this._id = nextId();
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

class ObservableProxy {
    constructor(value) {
        this._id = nextId();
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


async function mountInternal(model, element) {
    let viewmodel = new Viewmodel(model, element);

    //do all the wiring up
    bindText(viewmodel, element);
    bindInputModels(viewmodel, element);
    bindVisible(viewmodel, element);
    bindActions(viewmodel, element);
    bindRefs(viewmodel, element);
    bindBooleanAttributes(viewmodel, element);
    bindStringAttributes(viewmodel, element);
    bindNumberAttributes(viewmodel, element);
    bindComponents(viewmodel, element);
    bindLists(viewmodel, element);
}