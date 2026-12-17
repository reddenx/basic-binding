var incrementableId = 0;
export class ObservableProxy {
    constructor(value) {
        incrementableId++;
        this._id = incrementableId;
        let self = this;
        this._subscribers = [];

        if (typeof (value) == 'object') {
            if (Array.isArray(value)) {
                this._data = value.map(item => new ObservableProxy(item));
            } else {
                this._data = {};
                for (const key in value) {
                    this._data[key] = new ObservableProxy(value[key]);
                }
            }
            this._proxy = new Proxy(value, {
                get(target, prop, receiver) {
                    console.log('proxy get', self._id, self._data[prop], prop, receiver);
                    if (self._data[prop])
                        return self._data[prop]._proxy ?? self._data[prop].value ?? self._data[prop];
                    else
                        return undefined;
                },
                set(target, prop, newVal) {
                    if (self._data[prop]) {
                        if (self._data[prop]._proxy) {
                            if (typeof (newVal) == 'object') {
                                //self._data[prop] we could send a replaced() to this
                                let observedNewval = new ObservableProxy(newVal);
                                self._data[prop] = observedNewval;
                                self.updated();
                                return true;
                            } else {
                                console.log('converted observed to primitive');
                                delete self._data[prop]._proxy;
                                self._data[prop].value = newVal;
                                return true;
                            }
                        } else {
                            if (typeof (newVal) == 'object') {
                                console.log('converted primitive to observable object');
                                self._data[prop] = new ObservableProxy(newVal);
                                return true;
                            } else {
                                self._data[prop].value = newVal;
                                return true;
                            }
                        }
                    }

                    // console.error('todo implement proxy setter', obj, prop, newVal);
                    // let observedNewVal = new ObservableProxy(newVal);
                    //if prop is number: this is hit for any assignment to an index of an array
                    //if prop is length: the size of the array is adjusted
                    // if (!isNaN(prop)) {
                    //     console.log('index value replaced, should remove element at index / by id and', prop);
                    // }
                    // obj[prop] = newVal;
                    return true;
                },
                deleteProperty(target, key) {
                    //
                }
            });
        } else {
            this._data = value;
        }
    }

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