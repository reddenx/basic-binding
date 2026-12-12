import Observable from "./observable.js";

var allComponents = {};

export default async function create(model, element) {
    let component = new ComponentModel(model.inputs, model.data, model.methods);

    if (!element) {
        element = document;
    }

    element.querySelectorAll('[bind]').forEach(b => {
        let att = b.attributes.getNamedItem('bind');
        let val = att.value;

        let bound = component._data[val] ?? component._inputs[val];

        if (bound) {
            /** @type {Observable} */
            if (b.tagName == 'INPUT') {
                b.addEventListener("input", e => {
                    bound.value = b.value;
                });
                bound.subscribe(v => {
                    b.value = v
                });
            } else {
                bound.subscribe(v => {
                    b.textContent = v;
                })
            }
        } else {
            console.error(`attempted to bind data ${val} from template but was not defined`);
        }
    });

    element.querySelectorAll('[click]').forEach(c => {
        let att = c.attributes.getNamedItem('click');
        let val = att.value;

        if (component.selfContext.methods[val]) {
            c.addEventListener('click', e => {
                component.selfContext.methods[val]();
            })
        } else {
            console.error(`attempted to bind action ${val} from template but was not defined`);
        }
    });

    element.querySelectorAll('[visible]').forEach(o => {
        let att = o.attributes.getNamedItem('visible');
        let val = att.value;

        let bound = component._data[val] ?? component._inputs[val];

        if (bound) {
            bound.subscribe(v => {
                o.style.display = !!v ? '' : 'none';
            })
        } else {
            console.error(`attempted to bind visibility ${val} from template but was not defined`);
        }
    });

    //components loading
    element.querySelectorAll('[component]').forEach(c => {
        let name = c.attributes.getNamedItem('component').value;
        allComponents[name] = { loaded: false };
    });
    for (const componentName in allComponents) {
        if (!allComponents[componentName].loaded) {
            await loadComponent(componentName);
        }
    }

    //basic components population
    element.querySelectorAll('[component]').forEach(c => {
        if (!c.attributes.getNamedItem('list')) {
            //clone template into document
            let name = c.attributes.getNamedItem('component').value;
            let cloneNodeTemplate = document.importNode(allComponents[name].templateElement.content, true);
            let model = allComponents[name].module.default;
            c.appendChild(cloneNodeTemplate);
            let newNode = c.children[0];

            //instantiate model
            //build up input model
            let boundInputs = {};
            [...c.attributes].filter(a => a.name.startsWith('bind:')).forEach(a => {
                let destinationInputNameLowercase = a.name.split(':')[1];
                let sourceName = a.value;
                let destinationInputName = Object.keys(model.inputs).find(k => k.toUpperCase() == destinationInputNameLowercase.toUpperCase());

                let parentBoundRef = component._data[sourceName] ?? component._inputs[sourceName];

                if (destinationInputName) {
                    if (parentBoundRef) {
                        boundInputs[destinationInputName] = parentBoundRef;
                    } else {
                        boundInputs[destinationInputName] = new Observable(model.inputs[destinationInputName]);
                    }
                }
            });

            create({
                inputs: boundInputs,
                data: model.data,
                methods: model.methods
            }, newNode);
        }
    });



    //list management?
    element.querySelectorAll('[list]').forEach(c => {
        console.error('todo list incomplete, you left off here')
    });

    Object.values(component._data).forEach(v => v.publish());
    Object.values(component._inputs).forEach(v => v.publish());
}

// function getObjFieldInsensitive(obj, fieldName) {
//     let found = Object.keys(obj).find(k => k.toUpperCase() == fieldName.toUpperCase());
//     if(!found) return null;

//     return obj[found];
// }

async function loadComponent(componentName) {
    let component = allComponents[componentName];
    if (component && component.loaded)
        return;

    let module = await import(`./${componentName}.js`);
    let template = await (await fetch(`./${module.template}`)).text();
    component.loaded = true;
    component.module = module;
    component.template = template;
    component.templateElement = document.createElement('template');
    component.templateElement.innerHTML = template

    //check for any sub components
    component.templateElement.content.querySelectorAll('[component]').forEach(c => {
        let name = c.attributes.getNamedItem('component').value;
        if (!allComponents[name])
            allComponents[name] = { loaded: false };
    });

    console.error('TODO: this is a shitty traverse hack I know, whatever it has a decent recurse return state /shrug');
    for (const componentName in allComponents) {
        if (!allComponents[componentName].loaded) {
            await loadComponent(componentName);
        }
    }
}

async function create_bak(data, actions) {
    let bound = {};
    Object.keys(data).forEach(d => {
        bound[d] = new Observable(data[d]);
    });

    // document.querySelectorAll('[bind]').forEach(b => {
    //     let att = b.attributes.getNamedItem('bind');
    //     let val = att.value;

    //     if (bound[val]) {
    //         /** @type {Observable} */
    //         let obs = bound[val];
    //         if (b.tagName == 'INPUT') {
    //             b.addEventListener("input", e => {
    //                 obs.value = b.value;
    //             });
    //             obs.subscribe(v => {
    //                 b.value = v
    //             });
    //         } else {
    //             obs.subscribe(v => {
    //                 b.textContent = v;
    //             })
    //         }
    //     } else {
    //         console.error(`attempted to bind data ${val} from template but was not defined`);
    //     }
    // });

    // document.querySelectorAll('[click]').forEach(c => {
    //     let att = c.attributes.getNamedItem('click');
    //     let val = att.value;

    //     if (actions[val]) {
    //         let act = actions[val];
    //         c.addEventListener('click', e => {
    //             act();
    //         })
    //     } else {
    //         console.error(`attempted to bind action ${val} from template but was not defined`);
    //     }
    // });

    // document.querySelectorAll('[visible]').forEach(o => {
    //     let att = o.attributes.getNamedItem('visible');
    //     let val = att.value;

    //     if (bound[val]) {
    //         let obs = bound[val];
    //         obs.subscribe(v => {
    //             o.style.display = !!v ? '' : 'none';
    //         })
    //     } else {
    //         console.error(`attempted to bind visibility ${val} from template but was not defined`);
    //     }
    // });

    let componentList = {};
    document.querySelectorAll('[list]').forEach(l => {
        l.innerHTML = '';
        let compAtt = l.getAttribute('component');
        if (!componentList[compAtt]) {
            componentList[compAtt] = {
                binders: []
            };
        }
        componentList[compAtt].binders.push(l);
    });

    for (const k in componentList) {
        let module = await import(`./${k}.js`); //todo better this
        let template = await (await fetch(`./${module.template}`)).text();
        document.clone
        componentList[k].factory = module.default
        componentList[k].template = template;
    }



    Object.values(bound).forEach(v => v.publish());

    return bound;
}


export class ComponentModel {
    /**
     * 
     * @param {Object} inputs all fields are already observable type from parent processing
     * @param {Function} data a method that returns a fresh object of purely primitive or array fields
     * @param {Object} methods all fields are actions with zero arguments
     */
    constructor(inputs, data, methods) {
        this._components = {};
        this._inputs = inputs;
        this._data = {}
        this._methods = methods;

        let freshData = data();
        Object.keys(freshData).forEach(k => {
            this._data[k] = new Observable(freshData[k]);
        });

        let self = this;
        this.selfContext = {
            inputs: new Proxy(this._inputs, {
                get(target, prop, receiver) {
                    return self._inputs[prop].value;
                },
                set(target, prop, newValue) {
                    self._inputs[prop].value = newValue;
                    return true;
                }
            }),
            data: new Proxy(freshData, {
                get(target, prop, receiver) {
                    return self._data[prop].value;
                },
                set(target, prop, newValue) {
                    self._data[prop].value = newValue;
                    return true;
                },
            }),
            methods: {},
            parent: this
        }

        Object.keys(methods).forEach(k => this.selfContext.methods[k] = new Proxy(methods[k], {
            apply(target, thisArg, argumentList) {
                return target.apply(self.selfContext, argumentList);
            }
        }))
    }
}