// yeah so it has to be a fully reflected interpreted system.
// it'll be built using one large viewmodel tree with the app entrypoint
// the viewmodel reacts to changes within its presented to mutate its structure to match
// there are 3 things that can hang on a viewmodel
// 1. primitives turned into observables for binding
// 2. objects that are turned into viewmodels and further traversed
// 3. arrays that are special and turned into observablearrays and their subobjects are traversed
// this is then repackaged in a proxy to present itself as a similar structure for the given method context
//

var incrementableId = 0;
class Observable {
    constructor(value) {
        incrementableId++;
        this._id = incrementableId;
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

class ObservableArray {
    constructor(value) {
        incrementableId++;
        this._id = incrementableId;
        this._value = value;
        this._subscribers = [];
        let self = this;
        this._proxy = new Proxy(this._value, {
            // get(target, prop, receiver) {
            //     console.log('access array', target, prop, receiver);
            //     //switch on this?
            //     return self._value[prop];
            // },
            set(obj, prop, newVal) {
                //if prop is number: this is hit for any assignment to an index of an array
                //if prop is length: the size of the array is adjusted
                if (!isNaN(prop)) {
                    console.log('index value replaced, should remove element at index / by id and', prop);
                }
                obj[prop] = newVal;
                return true;
            }
        });
    }

    publish() {
        //this is hit if the entire array is re-referenced to another array
        this._subscribers.forEach(s => {
            s(this._value);
        })
    }

    subscribe(subscriber) {
        this._subscribers.push(subscriber);
    }

    get value() {
        return this._proxy;
    }
    set value(newValue) {
        if (this._value !== newValue) {
            this._proxy = newValue;
            this.publish();
        }
    }
}

function traverseAndMakeObservable(obj) {
    if (typeof (obj) == 'object') {
        if (obj instanceof Observable || obj instanceof ObservableArray) {
            return obj;
        } else if (Array.isArray(obj)) {
            //turn into observable array or proxy thingy tbd
            let newArr = obj.map(i => traverseAndMakeObservable(i));
            return new ObservableArray(newArr);
        } else {
            let newObj = {};
            for (const key in obj) {
                //recurse into each field
                newObj[key] = traverseAndMakeObservable(obj[key]);
            }
            return new Observable(newObj);
        }
    } else {
        return new Observable(obj);
    }
}

function reverseObservable(obj) {
    if (obj instanceof Observable || obj instanceof ObservableArray) {
        return reverseObservable(obj.value);
    } else if (typeof (obj) == 'object') {
        return new Proxy(obj, {
            get(target, prop, receiver) {
                return reverseObservable(target[prop]);
            },
            set(target, prop, newValue) {
                if (target instanceof Observable || target instanceof ObservableArray) {
                    target[prop].value = newValue;
                } else {
                    target[prop] = traverseAndMakeObservable(obj);
                }
                return true;
            }
        });
    } else {
        return obj;
    }
}

//viewmodel's entire purpose is to manage dom bindings 
// and rescope methods on given models
class Viewmodel {
    constructor(model) {
        incrementableId++;
        this._id = incrementableId;
        this._model = model;
        this._data = {};
        this._inputs = {};
        this._methods = {};
        let self = this;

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
        for (const dataKey in constructedData) {
            this._data[dataKey] = traverseAndMakeObservable(constructedData[dataKey]);
        }

        //inputs iterated over and made observable (should already be observable but we're just double checking)
        if (model.inputs) {
            for (const inputKey in model.inputs) {
                this._inputs[inputKey] = traverseAndMakeObservable(model.inputs[inputKey]);
            }
        }

        //build up the context for method execution
        this._methodContext = {
            inputs: new Proxy(model.inputs, {
                get(target, prop, receiver) {
                    if (self._inputs[prop] instanceof Observable || self._inputs[prop] instanceof ObservableArray) {
                        return reverseObservable(self._inputs[prop]);
                    } else {
                        console.log('GET detected non-observable in input context');
                    }
                },
                set(target, prop, newValue) {
                    if (!self._inputs[prop]) {
                        self._inputs[prop].value = traverseAndMakeObservable(newValue);
                        return true;
                    } else if (self._inputs[prop] instanceof Observable || self._inputs[prop] instanceof ObservableArray) {
                        self._inputs[prop].value = newValue;
                        return true;
                    } else {
                        console.error('SET detected non-observable in input context');
                        return false;
                    }
                }
            }),
            handlers: {}, //placeholder for upward eventing
            data: new Proxy(this._data, {
                get(target, prop, receiver) {
                    if (self._data[prop] instanceof Observable || self._data[prop] instanceof ObservableArray) {
                        return reverseObservable(self._data[prop]);
                    } else {
                        console.log('GET detected non-observable in data context');
                    }
                },
                set(target, prop, newValue) {
                    if (!self._data[prop]) {
                        self._data[prop].value = traverseAndMakeObservable(newValue);
                        return true;
                    } else if (self._data[prop] instanceof Observable || self._data[prop] instanceof ObservableArray) {
                        self._data[prop].value = newValue;
                        return true;
                    } else {
                        console.error('SET detected non-observable in data context');
                        return false;
                    }
                }
            }),
            refs: {},
            methods: {}
        };


        //now method proxies redirecting this to the execution context matching the model input structure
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
    }
}


// let testModel = {
//     exampleBindingText: 'you can change this text!',
//     exampleActionBoundText: 'press this button -->',
//     exampleComponentBindingObject: {
//         values1: 'a value that gets databound',
//         values2: 'another value',
//     },
//     exampleListPrimitiveArray: ['first list item', 'second list item', 'etc...'],
//     exampleListPrimitiveInputText: 'add me!',
//     exampleListModelArray: [{
//         listModelField1: 'object 1 first field',
//         listModelField2: 'object 1 second field'
//     }, {
//         listModelField1: 'object 2 first field',
//         listModelField2: 'object 2 second field'
//     }],
//     exampleListModelInputText1: 'first field',
//     exampleListModelInputText2: 'second field',
// }

// let testOutput = traverseAndMakeObservable(testModel);
// console.log(testOutput);
// let testOutput2 = traverseAndMakeObservable(testOutput);
// console.log(testOutput2);
// window.test = testOutput;


window.a = ['a', 'b', 'c', 'd', 'e', 'f'];
window.b = new Proxy(a, {
    get(target, prop, receiver) {
        console.log('get', target, prop, receiver);
        return target[prop];
    },
    set(obj, prop, newVal) {
        console.log('set', obj, prop, newVal);
        obj[prop] = newVal;
        return true;
    },
    apply(target, thisarg, argumentslist) {
        console.log('apply', target, thisarg, argumentslist);
    },
    construct(target, args) {
        console.log('construct', target, args);
    },
    defineProperty(target, key, descriptor) {
        console.log('defineProperty', target, key, descriptor);
    },
    deleteProperty(target, prop) {
        console.log('deleteProperty', target, prop);
        delete target[prop];
        return true;
    },
    getOwnPropertyDescriptor(target, prop) {
        console.log('getOwnPropertyDescriptor', target, prop);
    },
    getPrototypeOf(target) {
        console.log('getPrototypeOf', target);
    },
    has(target, key) {
        console.log('has', target, key);
        return key in target;
    },
    isExtensible(target) {
        console.log('isExtensible', target);
    },
    ownKeys(target) {
        console.log('ownKeys', target);
    },
    preventExtensions(target) {
        console.log('preventExtensions', target);
    },
    setPrototypeOf(target, prototype) {
        console.log('setPrototypeOf', target, prototype);
    }
})


// window.a = testModel;
// window.b = new Proxy(window.a, {
//     get(target, prop, receiver) {
//         console.log('get', target, prop, receiver);
//         return target[prop];
//     },
//     set(obj, prop, newVal) {
//         console.log('set', obj, prop, newVal);
//         obj[prop] = newVal;
//         return true;
//     }
// })



// let example = {
//     exampleBindingText: 'you can change this text!',
//     exampleActionBoundText: 'press this button -->',
//     exampleComponentBindingObject: {
//         values1: 'a value that gets databound',
//         values2: 'another value',
//     },
//     exampleListPrimitiveArray: ['first list item', 'second list item', 'etc...'],
//     exampleListPrimitiveInputText: 'add me!',
//     exampleListModelArray: [{
//         listModelField1: 'object 1 first field',
//         listModelField2: 'object 1 second field'
//     }, {
//         listModelField1: 'object 2 first field',
//         listModelField2: 'object 2 second field'
//     }],
//     exampleListModelInputText1: 'first field',
//     exampleListModelInputText2: 'second field',
// }
// let vmField = Proxy({
//     exampleBindingText: Observable('you can change this text!'),
//     exampleActionBoundText: Observable('press this button -->'),
//     exampleComponentBindingObject: Proxy({
//         values1: Observable('a value that gets databound'),
//         values2: Observable('another value'),
//     }, {}),
//     exampleListPrimitiveArray: Proxy(ObservableArray([
//         Observable('first list item'),
//         Observable('second list item'),
//         Observable('etc...')
//     ]), {}),
//     exampleListPrimitiveInputText: Observable('add me!'),
//     exampleListModelArray: Proxy(ObservableArray([Proxy({
//         listModelField1: Observable('object 1 first field'),
//         listModelField2: Observable('object 1 second field'),
//     }, {}), Proxy({
//         listModelField1: Observable('object 2 first field'),
//         listModelField2: Observable('object 2 second field'),
//     }, {})])),
//     exampleListModelInputText1: Observable('first field'),
//     exampleListModelInputText2: Observable('second field'),
// }, {});
// let recontexted = {

// }



let model = {
    inputs: {},
    data: () => ({
        exampleBindingText: 'you can change this text!',
        exampleActionBoundText: 'press this button -->',
        exampleComponentBindingObject: {
            values1: 'a value that gets databound',
            values2: 'another value',
        },
        exampleListPrimitiveArray: ['first list item', 'second list item', 'etc...'],
        exampleListPrimitiveInputText: 'add me!',
        exampleListModelArray: [{
            listModelField1: 'object 1 first field',
            listModelField2: 'object 1 second field'
        }, {
            listModelField1: 'object 2 first field',
            listModelField2: 'object 2 second field'
        }],
        exampleListModelInputText1: 'first field',
        exampleListModelInputText2: 'second field',
    }),
    methods: {
        exampleActionBoundButton() {
            this.data.exampleBindingText = this.data.exampleActionBoundText;
        },
        exampleListPrimitiveAddButton() {
            this.data.exampleListPrimitiveArray.push(this.data.exampleListPrimitiveInputText);
        },
        exampleListModelAddButton() {
            this.data.exampleListModelArray.push({
                listModelField1: this.data.exampleListModelInputText1,
                listModelField2: this.data.exampleListModelInputText2,
            })
        }
    }
}
let vm = new Viewmodel(model);
window.test = vm;