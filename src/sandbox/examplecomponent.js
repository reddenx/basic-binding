export default {
    inputs: {
        examplePrimitiveInput: 'you shouldnt see this default text'
    },
    data: () => ({}),
    methods: {
        clearButton() {
            this.inputs.examplePrimitiveInput = 'cleared';
        }
    }
};