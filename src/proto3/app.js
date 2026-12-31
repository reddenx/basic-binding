import mount from './basic.js'

const model = {
    data: () => ({
        basicTextBinding: 'basic text binding',
        boundText: 'bound text',
        basicTextBindingWatchSize: 'unset',
        basicDisableCheckbox: false,
        boundListText: 'idea,something,else,blah',
        redTextCheckboxClass: false,
        redTextCheckboxStyle: false,
        styleStringBinding: 'border: 1px solid black;',
        classObjectBinding: ['orange'],
        radioSelectionText: '',
        radioSelectionText2: '',
        testTextArea: 'test area text',
        inlineListBindingData: [{ boundText: 'first item', boundArray: ['one', 'two', 'three'] }, { boundText: 'second item', boundArray: ['four', 'five'] }],
        selectModelNoOptionsBinding: ['one'],
        addOptionInputText: 'new option',
        dynamicOptionsBasicList: ['item1', { name: 'item2', value: '2' }, { group: 'group name', options: ['item3', { name: 'item4', value: '4', disabled: true }] }, { group: 'bad group', options: ['bad stuff', 'more bad'] }],
        selectedOption: '',
        externalObjectComponentInputs: { title: 'an example title here for a component', description: 'some description text yay' },
        externalComponentsInputTitle: 'another example but individual for title here',
        externalComponentsInputDescription: 'individual text description sick of writing copy',
        exampleListDtoThingy: [],
        primitiveList: [{val: 'one', id:1}, {val: 'two', id:2}, {val:'three', id:3}],
    }),
    watch: {
        basicTextBinding() {
            this.data.basicTextBindingWatchSize = this.data.basicTextBinding.length;
        },
    },
    mounted() {
        console.log('main app mount');
        this.methods.refreshDtos();
    },
    methods: {
        handlePrimButton(ev, arg) {
            console.log('prim button', ev, arg.id);
        },
        addOptionButtonPressed(ev) {
            this.data.dynamicOptionsBasicList.push(this.data.addOptionInputText);
        },
        redStyleCheckboxChanged(ev) {
            if (ev.target.checked) {
                this.data.styleStringBinding = 'border: 2px solid red;';
                // this.data.styleObjectBinding['background-color'] = 'red';
            } else {
                this.data.styleStringBinding = '';
                // delete this.data.styleObjectBinding['background-color'];
            }
        },
        checkChangedRedClass(ev) {
            if (this.data.redTextCheckboxClass) {
                this.data.classObjectBinding = ['red'];
            } else {
                this.data.classObjectBinding = [];
            }
        },
        async refreshDtos(ev) {
            this.data.exampleListDtoThingy = [];
            setTimeout(() => {
                this.data.exampleListDtoThingy = [{
                    title: 'example title',
                    description: 'a longer description field blah blah blah',
                    tags: ['tag1', 'tag2']
                }, {
                    title: 'nyt article? ugh',
                    description: 'it"s probably a bit biased, waddya know?',
                    tags: ['not-centrist', 'ai-written']
                }]
            }, 1000);
        },
        handleDeleteEvent(ev) {
            console.log('delete wired up correctly', ev, this);
        },
        handleSubcomponentNotify(text) {
            this.data.externalObjectComponentInputs.title = text;
            this.data.externalComponentsInputTitle = text;
        }
    }
}

window.test = await mount(model);