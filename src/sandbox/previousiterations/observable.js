export default class Observable {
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