import create from './utils.js'
import Observable from './observable.js';

let model = {
    inputs: {},
    data: () => ({
        inputText: 'defaulttext',
        items: ['text'],
        dataField1: 'somefieldval1',
        listofthings: ['first', 'second'],
        componentDataTest1: 'some component data being handed down',
        componentDataTest2: 'a second component data being handed down',
    }),
    methods: {
        addItem() {
            this.data.listofthings.push(this.data.inputText);
        }
    }
}

create(model)