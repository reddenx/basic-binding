const allComponents = {};
const inlineComponents = {};
const globalMountsToRun = [];
const supportedEvents = ['change', 'click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mousemove', 'mouseout', 'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'input', 'keydown', 'keypress', 'keyup', 'load', 'unload', 'abort', 'error', 'resize', 'scroll', 'select', 'submit', 'reset', 'focus', 'blur', 'focusin', 'focusout', 'DOMActivate', 'DOMSubtreeModified', 'DOMNodeInserted', 'DOMNodeRemoved', 'DOMNodeRemovedFromDocument', 'DOMNodeInsertedIntoDocument', 'DOMAttrModified', 'DOMCharacterDataModified', 'loadstart', 'progress', 'loadend']
const supportedBooleanBindings = ['contenteditable', 'controls', 'disabled', 'draggable', 'hidden', 'loop', 'multiple', 'muted', 'name', 'novalidate', 'open', 'playsinline', 'preload', 'readonly', 'required', 'reversed', 'selected', 'spellcheck'];
const supportedStringBindings = ['alt', 'href', 'id', 'method', 'muted', 'pattern', 'placeholder', 'poster', 'referrerpolicy', 'rel', 'role', 'scope', 'shape', 'sizes', 'src', 'srclang', 'style', 'summary', 'target', 'title', 'translate', 'type', 'usemap', 'value', 'wrap'];
const supportedNumberBindings = ['cols', 'height', 'high', 'low', 'max', 'maxlength', 'minlength', 'min', 'optimum', 'rows', 'rowspan', 'size', 'span', 'start', 'step', 'tabindex', 'width'];
var _incrementableId = 0;
function nextId() { return ++_incrementableId; }
const destructiveArrayMethods = ['fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift'];

/**
 * entry point for basics, downloads component templates, creates observables from all data, generates internal viewmodels and binds them to the dom
 * @param {Object} model user defined model to be bound to the dom
 * @param {HTMLElement} element 
 * @returns {Viewmodel} the generated and bound viewmodel
 */
export default async function mount(model, element) {
    if (!element) {
        element = document.body;
    }

    await loadComponentsRecusively(element);

    let viewmodel = await mountInternal(model, element);

    viewmodel.mounted(); //run parent most mount first, then all pending mounts
    runPendingMounts();

    return viewmodel;
}

/**
 * downloads external components and recurses for subtemplates to download, extracts and defines inline components
 * @param {HTMLElement} element target element
 */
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

/**
 * extracts inline templates
 * @param {HTMLElement} element target element
 */
function extractInlineTemplates(element) {

    //TODO this really basic method has a side effect of creating extra template definitions and is just not great practice
    //  the iteration on the first queryselector will iterate over already removed subtemplates
    // - suggested change: turn do/while with queryselector that finds first one, which recurses, preventing reiteration on parent element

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

/**
 * downloads and places templates into global template definitions
 * @param {String} name template name
 */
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
export class Viewmodel {
    /**
     * 
     * @param {Object} model user defined or generated model to be bound into the targeted elmenet
     * @param {HTMLElement} element target element
     * @param {Viewmodel} parent if this is an inline list template, this is the parent of the list allowing parent scoped variable binding
     * @param {String} scope if this is an inline list template, this is the name of the scoped variable for referencing local values
     */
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
        this._watch = model.watch;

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

        for (const i in this._watch) {
            let watchTarget = this._data._data[i] ?? this._inputs._data[i];
            if (watchTarget) {
                watchTarget.subscribe(() => this._watch[i].apply(self._methodContext));
            } else {
                console.error('viewmodel defined a watch target but that target could not be found on defined inputs or data');
            }
        }

        globalMountsToRun.push(this);
    }

    /**
     * runs user defined mounted action, swapping execution context for the internal context
     */
    mounted() {
        //TODO it may be a good idea in the future to provide an unmount functionality, though it's not recommended practice for such sub-model autonomy within the bound datastructure... maybe I should just leave it an antipattern and move on.

        if (!this._hasMounted) {
            this._hasMounted = true;
            this._mounted.apply(this._methodContext);
        }
    }
}

/**
 * Backbone of this library, allow for pub/sub of any object
 * value sets fire update method
 * has an internal proxy to itself to re-represent itself as the given object
 */
export class ObservableProxy {
    constructor(value) {
        this._id = nextId();
        this._subscribers = [];
        this._muted = false; //used to suppress subscriptions while certain actions take place

        this.rebuildDataAndProxy(value);
    }

    /**
     * this method takes any value and sets up the observable value OR turns it into a proxy of itself if it's a complex object or array
     * @param {*} value the input value
     */
    rebuildDataAndProxy(value) {
        let self = this;
        if (typeof (value) == 'object') {
            if (Array.isArray(value)) {
                this._data = value.map(item => ensureObservable(item));
            } else {
                this._data = {};
                for (const key in value) {
                    this._data[key] = ensureObservable(value[key]);
                }
            }
            this._proxy = new Proxy(this._data, {
                get(target, prop, receiver) {
                    if (prop == '__isProxy') {
                        return true;
                    } else if (prop == '__data') {
                        return self;
                    }
                    console.debug('get', prop, self._data[prop])
                    if (self._data[prop]) {
                        let val = self._data[prop]._proxy ?? self._data[prop].value ?? self._data[prop]
                        if (typeof (val) == 'function') {
                            console.debug('func get', prop, val);
                            if (destructiveArrayMethods.includes(prop)) {
                                switch (prop) {
                                    case 'splice':
                                        return new Proxy(val, {
                                            apply(target2, thisArg, argArray) {
                                                if (argArray.length <= 2) {
                                                    self._muted = true;
                                                    let removed = self._data.splice.apply(self._data, argArray);
                                                    let ret = removed.map(r => r._proxy ?? r._data);
                                                    self._muted = false;
                                                    self.updated();
                                                    return ret;
                                                } else {
                                                    console.error('todo support splice with item insert')
                                                }
                                            }
                                        });
                                        break;
                                    // TODO finish implementing mutation array methods
                                    // case 'push':
                                    //     return new Proxy(val, {
                                    //         apply(target2, thisArg, argArray) {
                                    //             self._muted = true;
                                    //             let unboxed = argArray.map(i => i.__isProxy ? i.__data : ensureObservable(i));
                                    //             let ret = self._data.push.apply(self._data, unboxed);
                                    //             target2.apply(thisArg, argArray);
                                    //             self._muted = false;
                                    //             self.updated();
                                    //         }
                                    //     });
                                    //     break;
                                    // case 'pop':
                                    //     return new Proxy(val, {
                                    //         apply(target2, thisArg, argArray) {
                                    //             self._muted = true;
                                    //             let ret = target2.apply(thisArg, argArray);
                                    //             self._muted = false;
                                    //             self.updated();
                                    //             return ret;
                                    //         }
                                    //     })
                                    //     break;
                                    default:
                                        console.debug('todo destructive array operation not yet fully supported', prop)
                                        // return undefined;
                                        break;
                                }
                            }
                        }
                        return val;
                    }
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

    updated() {
        if (!this._muted)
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
            this.rebuildDataAndProxy(newValue);
            this.updated();
        } else if (this._data !== newValue) {
            this._data = newValue;
            this.updated();
        }
    }
}

/**
 * creates and binds the viewmodel to a given element without the main MOUNT functionality of downloading components and executing mounting functions
 * @param {Object} model user defined or generated model to be turned into a Viewmodel
 * @param {HTMLElement} element target binding element
 * @param {Viewmodel} parent if this is an inline template, this is the parent element used for parent scope binding
 * @param {String} scope if this is an inline template, this is the scope used to access local data
 * @returns {Viewmodel}
 */
function mountInternal(model, element, parent, scope) {
    let viewmodel = new Viewmodel(model, element, parent, scope);

    //do all the wiring up
    bindText(viewmodel, element);
    bindModelInputs(viewmodel, element);
    bindShow(viewmodel, element);
    bindActions(viewmodel, element);
    bindRefs(viewmodel, element);
    bindClass(viewmodel, element);
    bindStyle(viewmodel, element);
    bindBooleanAttributes(viewmodel, element);
    bindStringAttributes(viewmodel, element);
    bindNumberAttributes(viewmodel, element);
    bindComponents(viewmodel, element);
    bindLists(viewmodel, element);
    return viewmodel;
}

/**
 * Runs all pending mount actions, continues to run if more mount actions get queued
 */
function runPendingMounts() {
    let pendingMounts = globalMountsToRun.filter(vm => !vm._hasMounted);
    do {
        pendingMounts.forEach(vm => {
            vm.mounted()
        });
    } while ((pendingMounts = globalMountsToRun.filter(vm => !vm._hasMounted)).length > 1);
}

/**
 * takes any value and turns it into an observable proxy, unboxes proxies back to their observable if detected
 * @param {*} item the value to wrap or unwrap
 * @returns {ObservableProxy}
 */
function ensureObservable(item) {
    // return item instanceof ObservableProxy ? item : new ObservableProxy(item);
    if (item instanceof ObservableProxy) {
        return item;
    } else if (item.__isProxy) {
        //prevents proxies from being repackaged in new observables... UGH
        return item.__data;
    } else {
        console.debug('surrounding in proxy', item);
        return new ObservableProxy(item);
    }
}

/**
 * searches the viewmodel for the target bound object, prioritizes data over inputs
 * @param {Viewmodel} viewmodel 
 * @param {String} target 
 * @returns {Observable|null} found object or null if not found
 */
function getCorrectlyScopedObservable(viewmodel, target) {
    let observable = null;
    if (viewmodel._scope) {
        //check locally cause we found scope prefix
        if (target == viewmodel._scope) {
            //if scope matches exactly, use whole data value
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

/**
 * searches the viewmodel for the target method
 * @param {Viewmodel} viewmodel 
 * @param {String} target 
 * @returns 
 */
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

/**
 * :text="" binds an observable's string value to an element's .textContent value
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * :show="" binds an observable's boolean evaluation to the display:none style (TODO there's probably a better way)
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * :ref="" binds an HTMLElement to a model's execution context, allows for this.refs.REFNAME access from user defined method space
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
function bindRefs(viewmodel, element) {
    element.querySelectorAll('[\\:ref]').forEach(el => {
        let attribute = el.attributes.getNamedItem(':ref');
        viewmodel._methodContext.refs[attribute.value] = el;
        viewmodel._refs[attribute.value] = el;
    });
}

/**
 * binds an observable's boolean evaluation to whether or not an attribute is present on a tag
 * supported attributes: contenteditable, controls, disabled, draggable, hidden, loop, multiple, muted, name, novalidate, open, playsinline, preload, readonly, required, reversed, selected, spellcheck
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * binds an observable's string evaluation to the value of a given attribute
 * supported attributes: alt, href, id, method, muted, pattern, placeholder, poster, referrerpolicy, rel, role, scope, shape, sizes, src, srclang, style, summary, target, title, translate, type, usemap, value, wrap
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * binds an observable's numerical evaluation to a given attribute
 * supported attributes: cols, height, high, low, max, maxlength, minlength, min, optimum, rows, rowspan, size, span, start, step, tabindex, width
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * binds user defined methods to a given js event
 * supported events: change, click, dblclick, mousedown, mouseup, mouseover, mousemove, mouseout, dragstart, drag, dragenter, dragleave, dragover, drop, dragend, input, keydown, keypress, keyup, load, unload, abort, error, resize, scroll, select, submit, reset, focus, blur, focusin, focusout, DOMActivate, DOMSubtreeModified, DOMNodeInserted, DOMNodeRemoved, DOMNodeRemovedFromDocument, DOMNodeInsertedIntoDocument, DOMAttrModified, DOMCharacterDataModified, loadstart, progress, loadend
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * two way binds observable's to user input tags like input, textarea, and select
 * abstracts nuances of checkboxes, radios, complex options buildings in selects, etc.
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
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

/**
 * standard way of handling most inputs using the 'input' event and setting the element's .value
 * @param {HTMLElement} element 
 * @param {ObservableProxy} observable 
 */
function bindModelToDefaultValueAndInputEvent(element, observable) {
    element.addEventListener('input', ev => {
        observable.value = element.value;
    });
    observable.subscribe(updatedValue => {
        element.value = updatedValue.value;
    });
    element.value = observable.value; //initial seeding of value
}

/**
 * special case for checkboxes
 * @param {HTMLElement} element 
 * @param {ObservableProxy} observable 
 */
function bindModelToCheckbox(element, observable) {
    element.addEventListener('change', ev => {
        observable.value = !!element.checked;
    });
    observable.subscribe(updatedValue => {
        element.checked = !!updatedValue.value;
    });
    element.checked = !!observable.value;
}

/**
 * special case for radio buttons
 * @param {HTMLElement} element 
 * @param {ObservableProxy} observable 
 */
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

/**
 * special case for selects, builds options from a complicated options tree if provided
 * TODO: has deficiencies if a complex options object tree changes at any location other than the root level.
 * @param {HTMLElement} element 
 * @param {Viewmodel} viewmodel 
 * @param {ObservableProxy} observable 
 */
function bindModelToSelect(element, viewmodel, observable) {
    //check for options binding
    //  options can be simple ['a', 'b', 'c']
    //  complex including groups: [ {name: 'name1', value: 'value1', selected: false, disabled: false }, {group: 'groupname', disabled: false, options: [...]}]

    let changed = updatedValue => {
        if (element.hasAttribute('multiple')) {
            [...element.options].forEach(opt => {
                opt.selected = updatedValue.value.includes(opt.value)
            })
        } else {
            element.value = updatedValue.value;
        }
    }

    //OPTIONS STUFF
    if (element.hasAttribute(':options')) {
        //dynamic options
        let optionsTarget = element.getAttribute(':options');
        let options = getCorrectlyScopedObservable(viewmodel, optionsTarget);

        if (options) {
            let optionsChanged = updatedValue => {
                element.innerHTML = '';
                if (!updatedValue.value.length) {
                    //list is empty, leave no options from clear
                    //TODO maybe reset value as well? nah not for now
                    return;
                } else {
                    updatedValue._data.forEach(i => buildOptionElementTreeItem(element, i, observable.value));
                }
                //if primitive list, just simple options with text filler
                //if complex list, build it out
            };
            options.subscribe(optionsChanged);
            optionsChanged(options);
        } else {
            console.error(`found :options=${optionsTarget} but no matching variable name found on given model tree`);
        }
    }

    //VALUE STUFF
    element.addEventListener('change', ev => {
        if (element.hasAttribute('multiple')) {
            observable.value = [...element.selectedOptions].map(opt => opt.value);
        } else {
            observable.value = element.value;
        }
    });
    observable.subscribe(changed);
    changed(observable);
}

/**
 * builds up the options tree from a given observable's structure
 * @param {HTMLElement} element 
 * @param {ObservableProxy} option 
 * @param {String} currentValue 
 */
function buildOptionElementTreeItem(element, option, currentValue) {
    //todo, with more context this COULD refresh structure and whatnot but I'm tired so it's just gonna be a simple thing
    if (!option._proxy) {
        //primitive value, setup bound text
        let optionNode = document.createElement('option');
        optionNode.text = option.value;
        optionNode.value
        if (currentValue == option.value)
            optionNode.selected = true;

        //removed for simplicity, would be weird if only some of this was reactive while others weren't
        //option.subscribe(newVal => optionNode.text = newVal.value);

        element.appendChild(optionNode)
    } else {
        if (option.value.group) {
            let groupNode = document.createElement('optgroup')
            groupNode.label = option.value.group;
            option._data.options._data.forEach(i => buildOptionElementTreeItem(groupNode, i, currentValue));
            element.appendChild(groupNode);
        } else {
            let optionNode = document.createElement('option');
            optionNode.value = option.value.value;
            optionNode.text = option.value.name ?? option.value.value;
            if (currentValue == option.value.value)
                optionNode.selected = true;
            element.appendChild(optionNode);
        }
    }
}

/**
 * :class="" or :class :class.classname="" binds either a list of classes in a variable to the classlist on a tag OR binds specific classes to the boolean evaluation of a variable
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
function bindClass(viewmodel, element) {
    //two ways
    // :class :class.classname="booleanevaluatedvariable" ...
    // :class="arrayofstrings"
    // or both?
    element.querySelectorAll('[\\:class]').forEach(el => {
        let initialClasses = [...el.classList];

        let directTarget = el.getAttribute(':class');
        let directObservable = null;
        let individualClasses = [];
        let refresh = () => {
            el.classList = initialClasses;

            if (directObservable)
                el.classList.add(...directObservable.value);

            for (const i in individualClasses) {
                if ((individualClasses[i].inverted && !individualClasses[i].observable.value) || (!individualClasses[i].inverted && !!individualClasses[i].observable.value)) {
                    el.classList.add(individualClasses[i].class);
                }
            }
        };

        if (directTarget) {
            directObservable = getCorrectlyScopedObservable(viewmodel, el.getAttribute(':class'));
            if (directObservable) {
                directObservable.subscribe(newVal => {
                    directObservable = newVal;
                    refresh();
                });
            } else {
                console.error(`found :class=${attribute.value} but no matching variable name found on given model tree`);
            }
        }

        [...el.attributes].filter(att => att.name.startsWith(':class.')).forEach(att => {
            let inverted = att.value.startsWith('!');
            let target = inverted ? att.value.subscribe(1) : att.value;
            let obs = getCorrectlyScopedObservable(viewmodel, target);
            if (obs) {
                individualClasses.push({
                    class: att.name.substring(7),
                    observable: obs,
                    inverted: inverted
                });
                obs.subscribe(refresh);
            } else {
                console.error(`found class binding ${att.name}=${att.value} but no matching variable name found on given model tree`);
            }
        });

        refresh();
    });
}

/** THIS IS BEING RE-EVALUATED, not super interested in this after classes were finished */
function bindStyle(viewmodel, element) {
    //just text?
    //I'm just gonna throw this into the string category and call it a day
    //element.querySelectorAll('[\\:style]').forEach(el => { });
}

/**
 * :component="templatename" allows for either :input="" or :inputvaluename="" allowing for either an entire object being passed to bind got inputs or specific fields to bind to inputs
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
function bindComponents(viewmodel, element) {
    [...element.querySelectorAll('[\\:component]')].filter(el => !el.hasAttribute(':for')).forEach(el => {
        let template = allComponents[el.getAttribute(':component')];
        let clonedTemplate = document.importNode(template.templateElement.content, true);
        el.innerHTML = '';
        el.appendChild(clonedTemplate);
        let newChild = el.lastElementChild;

        let model = {
            inputs: {},
            data: template.module.default.data,
            watch: template.module.default.watch ?? {},
            events: buildInputEvents(viewmodel, template.module, el),
            methods: template.module.default.methods,
            mounted: template.module.default.mounted,
        };

        let inputsAttribute = el.getAttribute(':inputs');
        if (inputsAttribute) {
            let observable = getCorrectlyScopedObservable(viewmodel, inputsAttribute);
            if (observable) {
                model.inputs = ensureObservable(buildInputsFromObject(observable, template.module));
            } else {
                console.error(`found input binding :inputs=${inputsAttribute} but no matching variable name found on given model tree`);
            }
        } else {
            model.inputs = ensureObservable(buildInputsFromAttributes(viewmodel, el, template.module));
        }

        mountInternal(model, newChild);
    });
}

/**
 * :for="item in array" for inline templates or :for="array" :component="" for a defined component list
 * @param {Viewmodel} viewmodel 
 * @param {HTMLElement} element 
 */
function bindLists(viewmodel, element) {
    //:for='array' :component='componentname' -- external component
    //  if array is a list of primitives, they will be bound to the 'item' field on input
    //:for='varname in array' -- inline component with scoping name
    //  if array is a list of primitives, the scope variable can be used in place

    element.querySelectorAll('[\\:for]').forEach(el => {
        //determine inline or component based
        let attribute = el.getAttribute(':for')
        let regexMatch = attribute.match(/([\w\d]+)\s+in\s+(.+)/);
        let listInstanceId = nextId();
        if (el.hasAttribute(':component')) {
            //component based
            let template = allComponents[el.getAttribute(':component')];
            let observable = getCorrectlyScopedObservable(viewmodel, attribute);
            if (observable) {
                observable.subscribe(newVal => rebuildListBody(viewmodel, el, newVal, template.templateElement.content, template.module, null, listInstanceId));
                rebuildListBody(viewmodel, el, observable, template.templateElement.content, template.module, null, listInstanceId);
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
                observable.subscribe(newVal => rebuildListBody(viewmodel, el, newVal, template.content, null, scope, listInstanceId));
                rebuildListBody(viewmodel, el, observable, template.content, null, scope, listInstanceId);
            } else {
                console.error(`found :for=${attribute} but no matching variable name found on given model tree`);
            }
        } else {
            console.error(`found :for=${attribute} was not in a format accepted for the binding`);
        }
    });
}

/**
 * rebuilds the content of a list, reusing previously rendered items and generating new viewmodels for new items
 * @param {Viewmodel} parent 
 * @param {HTMLElement} containerElement 
 * @param {ObservableProxy} observableArray 
 * @param {Node|DocumentFragment} templateContent 
 * @param {Object} module 
 * @param {String} scope 
 * @param {Number} listInstanceId 
 */
function rebuildListBody(parent, containerElement, observableArray, templateContent, module, scope, listInstanceId) {
    containerElement.innerHTML = '';
    for (const key in observableArray._data) {
        let observable = observableArray._data[key];

        if (!observable._viewmodels || !observable._viewmodels[listInstanceId]) {
            //new item, make viewmodel and bind to template

            let clonedTemplate = document.importNode(templateContent, true);
            //this is a pretty bad compromise, cloned templates can have multiple elements and there's just not a good way of selecting them together for binding, it's quite annoying and may impose issues later
            let newChild = document.createElement('span');
            newChild.appendChild(clonedTemplate);
            containerElement.appendChild(newChild);

            observable._viewmodels = {};
            observable._viewmodels[listInstanceId] = { _element: newChild };
            //blank slug for inline components, override with actual component module bindings
            let model = {
                inputs: observable,
                data: () => ({})
            }
            if (module) {
                model = {
                    inputs: ensureObservable(buildInputsFromObject(observable, module)),
                    data: module.default.data,
                    watch: module.default.watch ?? {},
                    events: buildInputEvents(parent, module, containerElement),
                    methods: module.default.methods,
                    mounted: module.default.mounted
                };
            }

            observable._viewmodels[listInstanceId] = mountInternal(model, newChild, parent, scope);
        } else {
            //old item, just add the existing bound element that was previously set up
            containerElement.appendChild(observable._viewmodels[listInstanceId]._element);
        }
    }
    runPendingMounts();
}

const ignoredBindingsForInputAttributeBindings = [':component', ':for'];
/**
 * builds up an input object for a viewmodel based on defined attributes
 * @param {Viewmodel} parentViewmodel 
 * @param {HTMLElement} containerElement 
 * @param {Object} module 
 * @returns {Object}
 */
function buildInputsFromAttributes(parentViewmodel, containerElement, module) {
    let inputs = {};
    let attributeDefinedInputs = [...containerElement.attributes].filter(att => att.name.startsWith(':') && !ignoredBindingsForInputAttributeBindings.includes(att.name.toLowerCase()));
    for (const moduleDefinedInput in module.default.inputs) {
        let foundBinding = attributeDefinedInputs.find(i => i.name.substring(1).toUpperCase() == moduleDefinedInput.toUpperCase());
        if (foundBinding) {
            let observable = getCorrectlyScopedObservable(parentViewmodel, foundBinding.value);
            if (observable) {
                inputs[moduleDefinedInput] = observable;
            } else {
                console.error(`found input binding :${att.name}=${att.value} but no matching variable name found on given model tree`);
            }
        } else {
            inputs[moduleDefinedInput] = module.default.inputs[moduleDefinedInput];
        }
    }
    return inputs;
}

/**
 * builds up an input object from a component's defined inputs and a given observable
 * @param {ObservableProxy} boundObject 
 * @param {Object} module 
 * @returns {Object}
 */
function buildInputsFromObject(boundObject, module) {
    let inputs = {};
    for (const i in module.default.inputs) {
        inputs[i] = boundObject._data[i] ?? module.default.inputs[i];
    }
    return inputs;
}

/**
 * binds parent methods to an event object to be placed in user execution space, allowing access to parent methods from components over defined interfaces
 * @param {Viewmodel} parentViewmodel 
 * @param {Object} module 
 * @param {HTMLElement} containerElement 
 * @returns {Object}
 */
function buildInputEvents(parentViewmodel, module, containerElement) {
    let events = {};
    Object.entries(module.default.events ?? {}).forEach(([name, func]) => {
        let targetEventAttribute = [...containerElement.attributes].find(att => att.name.toUpperCase() == `@${name.toUpperCase()}`);
        if (targetEventAttribute) {
            let sourceMethod = getCorrectlyScopedMethod(parentViewmodel, targetEventAttribute.value);
            if (sourceMethod) {
                events[name] = sourceMethod;
            } else {
                console.error(`found ${targetEventAttribute.name}=${targetEventAttribute.value} but target method could not be found on model tree`);
            }
        } else {
            events[name] = func;
        }
    });
    return events;
}