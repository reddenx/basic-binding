var _incrementableId = 0;
function nextId() { return ++_incrementableId; }

function ensureObservable(item) {
    return item instanceof ObservableProxy ? item : new ObservableProxy(item);
}

export default class ObservableProxy {
    constructor(value) {
        this._id = nextId();
        this._subscribers = [];

        this.rebuildDataAndProxy(value);
    }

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
                    console.debug('-> get', prop, self._data[prop])
                    if (self._data[prop]) {
                        let val = self._data[prop]._proxy ?? self._data[prop].value ?? self._data[prop];
                        if (typeof (val) == 'function') {
                            console.debug('-- get func', val);
                            //if (prop == 'forEach')
                            return new Proxy(val, {
                                apply(target2, thisArg, argumentList) {
                                    console.debug('-- get func exec', val)
                                    target2.apply(thisArg, argumentList);
                                }
                            })
                        }
                        console.debug('<- get', val);
                        return val;
                    }
                    else {
                        console.debug('<- get miss');
                        return undefined;
                    }
                },
                set(target, prop, newVal) {
                    console.debug('-> set', prop, self._data[prop], newVal)
                    if (self._data[prop]) {
                        if (self._data[prop]._proxy) {
                            if (typeof (newVal) == 'object') {
                                //self._data[prop] we could send a replaced() to this
                                let observedNewval = ensureObservable(newVal);
                                if (Array.isArray(self._data[prop]._data) && Array.isArray(newVal)) {
                                    //a little shim here to maintain full replace list subscriptions for list changes
                                    console.debug('array shim', prop, self._data[prop], newVal)
                                    observedNewval._subscribers = self._data[prop]._subscribers;
                                }
                                self._data[prop] = observedNewval;
                                self.updated();
                                if (Array.isArray(self._data[prop]._data) && Array.isArray(newVal)) {
                                    //a little shim is for executing the updates passed from the previous list
                                    console.debug('array shim2', prop, self._data[prop], newVal)
                                    self._data[prop].updated();
                                }
                                console.debug('<- set', prop, self._data[prop], newVal)
                                return true;
                            } else {
                                // console.log('converted observed to primitive');
                                delete self._data[prop]._proxy;
                                self._data[prop].value = newVal;
                                self.updated();
                                console.debug('<- set converted observed to primitive', prop, self._data[prop], newVal)
                                return true;
                            }
                        } else {
                            if (typeof (newVal) == 'object') {
                                // console.log('converted primitive to observable object');
                                self._data[prop] = ensureObservable(newVal);
                                self.updated();
                                console.debug('<- set converted primitive to object', prop, self._data[prop], newVal)
                                return true;
                            } else {
                                if (Array.isArray(self._data)) {
                                    console.debug('ARRAY', prop, self._data[prop], newVal)
                                    if (isNaN(prop)) {
                                        self._data[prop] = newVal;
                                    } else {
                                        self._data[prop].value = newVal;
                                    }
                                } else {
                                    self._data[prop].value = newVal;
                                }
                                self.updated();
                                console.debug('<- set', prop, self._data[prop], newVal)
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
            //todo reimplement value set on proxy type, this basic proxy over may recurse infinitely, also may strip subscriptions of with like-like replacements
            debugger;
            this.rebuildDataAndProxy(newValue);
            this.updated();
        } else if (this._data !== newValue) {
            this._data = newValue;
            this.updated();
        }
    }
}