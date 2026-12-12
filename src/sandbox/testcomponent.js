export default {
    inputs: {
        testInput1: 'default / missed binding',
    },
    data: () => ({
        boundText: 'test'
    }),
    methods: {
        clickTest() {
            this.inputs.testInput1 = this.data.boundText;
        }
    }
}
export const template = './testcomponent.html';
