const allComponents = {};
const inlineComponents = {};
const supportedEvents = ['change', 'click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout', 'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'input', 'keydown', 'keypress', 'keyup', 'load', 'unload', 'abort', 'error', 'resize', 'scroll', 'select', 'submit', 'reset', 'focus', 'blur', 'focusin', 'focusout', 'DOMActivate', 'DOMSubtreeModified', 'DOMNodeInserted', 'DOMNodeRemoved', 'DOMNodeRemovedFromDocument', 'DOMNodeInsertedIntoDocument', 'DOMAttrModified', 'DOMCharacterDataModified', 'loadstart', 'progress', 'loadend']
const supportedBooleanBindings = ['contenteditable', 'controls', 'disabled', 'draggable', 'hidden', 'loop', 'multiple', 'muted', 'name', 'novalidate', 'open', 'playsinline', 'preload', 'readonly', 'required', 'reversed', 'selected', 'spellcheck'];
const supportedStringBindings = ['alt', 'href', 'id', 'method', 'muted', 'pattern', 'placeholder', 'poster', 'referrerpolicy', 'rel', 'role', 'scope', 'shape', 'sizes', 'src', 'srclang', 'summary', 'target', 'title', 'translate', 'type', 'usemap', 'value', 'wrap'];
const supportedNumberBindings = ['cols', 'height', 'high', 'low', 'max', 'maxlength', 'minlength', 'min', 'optimum', 'rows', 'rowspan', 'size', 'span', 'start', 'step', 'tabindex', 'width'];
var _incrementableId = 0;
function nextId() { return ++_incrementableId; }

//goals this time around:
// - inline list and component templating
// - all input types (textarea, select, radio, etc.)
// - x expand attribute bindings to all common attributes and their primitive type conversions (boolean, number, string)
// - class and style binding systems
// - watch() functionality for inputs/data of a viewmodel, fired AFTER changes occurred

//inline components
// - must consider local and parent scopes, this might be best represented as an array or some traversable structure to traverse when a local miss happens during binding
// - this could be represented as a ._parent on a generated binding viewmodel/template
// - could also allow scoping correctly with a named scope variable like 'listItem in listVariable' and while binding anything listItem. is local and everything else is parent scoped

//select has several options (no pun intended):
// :model="varname" would receive an option on selection change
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
    viewmodel.mounted();

    return viewmodel;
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
    //extact inline components, first on main element, then on loaded components
    extractInlineTemplates(element);
    for (const componentName in allComponents) {
        extractInlineTemplates(allComponents[componentName].templateElement);
    }
}

function extractInlineTemplates(element) {

    //TODO this really basic method has a side effect of creating extra template definitions and is just not great practice
    //  the iteration on the first queryselector will iterate over already removed subtemplates

    if (element.tagName.toUpperCase() == 'TEMPLATE')
        element = element.content;

    [...element.querySelectorAll('[\\:for]')].filter(e => !e.hasAttribute('[\\:component]') && !e.hasAttribute('[\\:template-id]')).forEach(el => {
        let id = nextId()
        el.setAttribute(':template-id', id);
        let html = el.innerHTML;
        el.innerHTML = '';
        inlineComponents[id] = document.createElement('template');
        inlineComponents[id].innerHTML = html;
        extractInlineTemplates(inlineComponents[id]);
    });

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
    constructor(model, element, parent, scope) {
        this._id = nextId();
        this._data = {};
        this._inputs = {};
        this._methods = {};
        this._refs = {};
        this._events = model.events;
        this._mounted = typeof (model.mounted) == 'function' ? model.mounted : (() => { });
        this._hasMounted = false; //tracks the one-time call of mounting on application start, prevents multiple calls to mounting if parent mounts create subviewmodels during first mounting pass which would execute immediately (annoying workaround)
        this._element = element;
        this._scope = scope;
        this._parent = parent;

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

    mounted() {
        console.error('TODO - mount traversal incomplete')
        //call own mounted method first?
        //traverse sub viewmodels and fire their mounted() methods if the _hasMounted is false
        //  this may require either repeated recursive depth seeking OR some sort of flattened loop... either way, the whole tree gets re-evaulated after each mount run unfortunately

        //it may be a good idea in the future to provide an unmount functionality, though it's not recommended practice for such sub-model autonomy within the bound datastructure... maybe I should just leave it an antipattern and move on.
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

function mountInternal(model, element, parent, scope) {
    let viewmodel = new Viewmodel(model, element, parent, scope);

    //do all the wiring up
    bindText(viewmodel, element);
    bindModelInputs(viewmodel, element);
    bindShow(viewmodel, element);
    bindActions(viewmodel, element);
    bindRefs(viewmodel, element);
    bindBooleanAttributes(viewmodel, element);
    bindStringAttributes(viewmodel, element);
    bindNumberAttributes(viewmodel, element);
    bindComponents(viewmodel, element);
    bindLists(viewmodel, element);
    return viewmodel;
}

function ensureObservable(item) {
    return item instanceof ObservableProxy ? item : new ObservableProxy(item);
}

function getCorrectlyScopedObservable(viewmodel, target) {
    let observable = null;
    if (viewmodel._scope) {
        //check locally cause we found scope prefix
        if (target == viewmodel._scope) {
            //if scope matches exactly, use whole data value
            // console.error('TODO - finish primitive full scope lookup thingy or whatever')
            //we only check for inputs on subitems, they're injected as inputs from the list system
            observable = viewmodel._inputs;
        } else if (target.startsWith(viewmodel._scope + '.')) {
            let realVariableName = target.substring(viewmodel._scope.length + 1);
            observable = viewmodel._data._data[realVariableName] ?? viewmodel._inputs._data[realVariableName];
        } else {
            //check parent scope cause no scoping prefix was found
            getCorrectlyScopedObservable(viewmodel._parent, target);
        }
    } else {
        //check locally without scope peeling cause there's no scope here
        observable = viewmodel._data._data[target] ?? viewmodel._inputs._data[target];
    }
    return observable;
}

function getCorrectlyScopedMethod(viewmodel, target) {
    if (viewmodel.scope) {
        if (target.startsWith(viewmodel.scope + '.')) {
            //check locally cause we found scope prefix
            let realVariableName = target.substring(viewmodel.scope.length + 1);
            return viewmodel._methods[realVariableName];
        } else {
            //check parent scope cause no scoping prefix was found
            return getCorrectlyScopedMethod(viewmodel._parent, target);
        }
    } else {
        //check locally without scope peeling cause there's no scope here
        return viewmodel._methods[target];
    }
}

function bindText(viewmodel, element) {
    element.querySelectorAll('[\\:text]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':text');

        let observable = getCorrectlyScopedObservable(viewmodel, attribute.value);

        if (observable) {
            observable.subscribe(updatedValue => {
                el.textContent = updatedValue.value;
            });
            el.textContent = observable.value;
        } else {
            console.error(`found :text=${attribute.value} but no matching variable name found on given model tree`);
            return;
        }
    });
}

function bindShow(viewmodel, element) {
    element.querySelectorAll('[\\:show]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':show');
        let inverted = false;
        let val = attribute.value;
        if (attribute.value.startsWith('!')) {
            inverted = true;
            val = val.substr(1);
        }

        let observable = getCorrectlyScopedObservable(viewmodel, val);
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
            console.error(`found :show=${attribute.value} but no matching variable name found on given model tree`);
            return;
        }
    });
}

function bindRefs(viewmodel, element) {
    element.querySelectorAll('[\\:ref]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':ref');
        viewmodel._methodContext.refs[attribute.value] = el;
        viewmodel._refs[attribute.value] = el;
    });
}

function bindBooleanAttributes(viewmodel, element) {
    supportedBooleanBindings.forEach(attributeName => {
        element.querySelectorAll(`[\\:${attributeName}]`).forEach(el => {
            let attribute = el.attributes.getNamedItem(`:${attributeName}`);
            let inverted = false;
            let val = attribute.value;
            if (attribute.value.startsWith('!')) {
                inverted = true;
                val = val.substr(1);
            }

            let observable = getCorrectlyScopedObservable(viewmodel, val);
            if (observable) {
                let updated = updatedValue => {
                    let newVal = inverted ? !updatedValue.value : !!updatedValue.value;
                    if (newVal && !el.hasAttribute(attributeName)) {
                        el.setAttribute(attributeName, '');
                    } else if (!newVal && el.hasAttribute(attributeName)) {
                        el.removeAttribute(attributeName);
                    }
                };
                observable.subscribe(updated);
                updated(observable);
            } else {
                console.error(`found boolean binding :${attributeName}=${attribute.value} but no matching variable name found on given model tree`);
                return;
            }
        });
    });
}

function bindStringAttributes(viewmodel, element) {
    supportedStringBindings.forEach(attributeName => {
        element.querySelectorAll(`[\\:${attributeName}]`).forEach(el => {
            let attribute = el.attributes.getNamedItem(`:${attributeName}`);

            let observable = getCorrectlyScopedObservable(viewmodel, attribute.value);

            if (observable) {
                let updated = updatedValue => {
                    el.setAttribute(attributeName, String(updatedValue.value));
                };
                observable.subscribe(updated);
                updated(observable);
            } else {
                console.error(`found string binding :${attributeName}=${attribute.value} but no matching variable name found on given model tree`);
                return;
            }
        });
    });
}

function bindNumberAttributes(viewmodel, element) {
    supportedNumberBindings.forEach(attributeName => {
        element.querySelectorAll(`[\\:${attributeName}]`).forEach(el => {
            let attribute = el.attributes.getNamedItem(`:${attributeName}`);

            let observable = getCorrectlyScopedObservable(viewmodel, attribute.value);

            if (observable) {
                let updated = updatedValue => {
                    el.setAttribute(attributeName, Number(updatedValue.value));
                };
                observable.subscribe(updated);
                updated(observable);
            } else {
                console.error(`found number binding :${attributeName}=${attribute.value} but no matching variable name found on given model tree`);
                return;
            }
        });
    });
}

function bindActions(viewmodel, element) {
    supportedEvents.forEach(eventName => {
        element.querySelectorAll(`[\\@${eventName}]`).forEach(el => {

            if (el.attributes.getNamedItem(':component')) //this excludes the events binding on components
                return;

            let attribute = el.attributes.getNamedItem(`@${eventName}`);

            let action = getCorrectlyScopedMethod(viewmodel, attribute.value);
            if (action) {
                el.addEventListener(eventName, action);
            } else {
                console.error(`found @${eventName}=${attribute.value} but no matching method name found on given model`);
            }
        })
    });
}

function bindModelInputs(viewmodel, element) {
    //:model bindings
    element.querySelectorAll('[\\:model]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':model');

        let observable = getCorrectlyScopedObservable(viewmodel, attribute.value);
        if (observable) {

            let tag = el.tagName;
            switch (tag.toUpperCase()) {
                case 'INPUT':
                    switch (el.getAttribute('type').toUpperCase()) {
                        case 'CHECKBOX':
                            bindModelToCheckbox(el, observable);
                            break;
                        case 'RADIO':
                            bindModelToRadio(el, observable);
                            break;
                        default:
                            bindModelToDefaultValueAndInputEvent(el, observable);
                            break;
                    }
                    break;
                case 'TEXTAREA':
                    bindModelToDefaultValueAndInputEvent(el, observable);
                    break;
                case 'SELECT':
                    bindModelToSelect(el, viewmodel, observable);
                    break;
                default:
            }

        } else {
            console.error(`found :model=${attribute.value} but no matching variable name found on given model tree`);
            return;
        }
    })
}

function bindModelToDefaultValueAndInputEvent(element, observable) {
    element.addEventListener('input', ev => {
        observable.value = element.value;
    });
    observable.subscribe(updatedValue => {
        element.value = updatedValue.value;
    });
    element.value = observable.value; //initial seeding of value
}

function bindModelToCheckbox(element, observable) {
    element.addEventListener('change', ev => {
        observable.value = !!element.checked;
    });
    observable.subscribe(updatedValue => {
        element.checked = !!updatedValue.value;
    });
    element.checked = !!observable.value;
}

function bindModelToRadio(element, observable) {
    element.addEventListener('change', ev => {
        if (element.checked)
            observable.value = element.value;
    });
    observable.subscribe(updatedValue => {
        element.checked = (element.value == updatedValue.value);
    });
    element.checked = (element.value == observable.value);
}

function bindModelToSelect(element, viewmodel, observable) {
    //check for options binding
    //  options can be simple ['a', 'b', 'c']
    //  complex including groups: [ {name: 'name1', value: 'value1', selected: false, disabled: false }, {group: 'groupname', disabled: false, options: [...]}]

    //on model change, hunt options tree and mark selected

    //on options change, reconstruct options html

    //on selection change... should just be record event data to model
}

function bindComponents(viewmodel, element) {
    [...element.querySelectorAll('[\\:component]')].filter(el => !el.hasAttribute(':list')).forEach(el => {
        //
    });
}

function bindLists(viewmodel, element) {
    //:for='array' :component='componentname' -- external component
    //  if array is a list of primitives, they will be bound to the 'item' field on input
    //:for='varname in array' -- inline component with scoping name
    //  if array is a list of primitives, the scope variable can be used in place

    element.querySelectorAll('[\\:for]').forEach(el => {
        //determine inline or component based
        let attribute = el.getAttribute(':for')
        let regexMatch = attribute.match(/([\w\d]+)\s+in\s+(.+)/);
        if (el.hasAttribute(':component')) {
            //component based
            let template = allComponents[el.getAttribute(':component')];
            let observable = getCorrectlyScopedObservable(viewmodel, attribute);
            if (observable) {
                observable.subscribe(newVal => rebuildListBody(viewmodel, el, observable, template.templateElement.content, template.module, null));
                rebuildListBody(viewmodel, el, observable, template.templateElement.content, template.module, null);
            } else {
                console.error(`found :for=${attribute} but no matching variable name found on given model tree`);
            }
        } else if (regexMatch.length == 3) {
            //inline based
            let template = inlineComponents[el.getAttribute(':template-id')];
            let scope = regexMatch[1].trim();
            let listBindTarget = regexMatch[2].trim();
            let observable = getCorrectlyScopedObservable(viewmodel, listBindTarget);
            if (observable) {
                observable.subscribe(newVal => rebuildListBody(viewmodel, el, observable, template.content, null, scope));
                rebuildListBody(viewmodel, el, observable, template.content, null, scope);
            } else {
                console.error(`found :for=${attribute} but no matching variable name found on given model tree`);
            }
        } else {
            console.error(`found :for=${attribute} was not in a format accepted for the binding`);
        }
    });
}

function rebuildListBody(parent, containerElement, observableArray, templateContent, module, scope) {
    containerElement.innerHTML = '';
    for (const key in observableArray._data) {
        let observable = observableArray._data[key];
        if (!observable._viewmodel) {
            //new item, make viewmodel and bind to template

            let clonedTemplate = document.importNode(templateContent, true);
            //this is a pretty bad compromise, cloned templates can have multiple elements and there's just not a good way of selecting them together for binding, it's quite annoying and may impose issues later
            let newChild = document.createElement('span'); 
            newChild.appendChild(clonedTemplate);
            containerElement.appendChild(newChild);

            observable._viewmodel = { _element: newChild };
            observable._viewmodel = mountInternal(module ?? {
                inputs: observable,
                data: () => ({})
            }, newChild, parent, scope);
        } else {
            //old item, just add the existing bound element that was previously set up
            containerElement.appendChild(observable._viewmodel._element);
        }
    }
}