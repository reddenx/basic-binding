export default class testcomponent {
    constructor(inputData, parent) {
        this.inputs = inputData;
        this._parent = parent;
    }

    data = {
        boundText: 'test'
    }

    methods = {
        clickTest() {
            alert(this.data.boundText.value);
        }
    }
}
export const template = './testsubcomponent.html';
