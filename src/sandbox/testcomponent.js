export default {
    inputs: {
        testInput1: 'default / missed binding',
    },
    data: () => ({
        boundText: 'test',
        counter: 1,
    }),
    methods: {
        clickTest() {
            // this.inputs.testInput1 = this.data.boundText;
            this.data.counter += 1;
        }
    }
}
export const template = './testcomponent.html';
