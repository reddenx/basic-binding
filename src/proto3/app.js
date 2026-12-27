import mount from './basic.js'

const model = {
    data: () => ({
        basicTextBinding: 'basic text binding',
        boundText: 'bound text',
        basicDisableCheckbox: false,
        selectedOption: '',
        boundListText: 'idea,something,else,blah',
        redTextCheckboxClass: false,
        redTextCheckboxStyle: false,
        addOptionInputText: 'new option',
        styleObjectBinding: {},
        classObjectBinding: {},
        radioSelectionText: '',
        radioSelectionText2: '',
        testTextArea: 'test area text',
        inlineListBindingData: [{ boundText: 'first item', boundArray: ['one', 'two', 'three'] }, { boundText: 'second item', boundArray: ['four', 'five'] }],
    }),
    methods: {
        addOptionButtonPressed(ev) {
            console.log('clicked', ev);
        },
        redStyleCheckboxChanged(ev) {
            if (ev.target.checked) {
                this.data.styleObjectBinding['background-color'] = 'red';
            } else {
                delete this.data.styleObjectBinding['background-color'];
            }
        }
    }
}

window.test = await mount(model);