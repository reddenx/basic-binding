import mount, { ObservableProxy} from './basics.js'

let model = {
    inputs: {},
    data: () => ({
        exampleBindingText: 'you can change this text!',
        exampleActionBoundText: 'press this button -->',
        exampleComponentBindingObject: {
            values1: 'a value that gets databound',
            values2: 'another value',
            examplePrimitiveInput: 'this value should make it into the object component'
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
    mounted() {
    },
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

// window.test = new ObservableProxy(model.data());

window.test = await mount(model);