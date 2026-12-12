import mount from './basics.js'

let model = {
    inputs: {},
    data: () => ({
        exampleBindingText: '',
        exampleActionBoundText: '',
        exampleComponentBindingObject: {
            values1: 'a value that gets databound',
            values2: 'another value',
        },
        exampleListPrimitiveArray: ['first list item', 'second list item', 'etc...'],
        exampleListPrimitiveInputText: '',
        exampleListModelArray: [{
            listModelField1: 'object 1 first field',
            listModelField2: 'object 1 second field'
        }, {
            listModelField1: 'object 2 first field',
            listModelField2: 'object 2 second field'
        }],
        exampleListModelInputText1: '',
        exampleListModelInputText2: '',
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
        },
    }
}

mount(model)