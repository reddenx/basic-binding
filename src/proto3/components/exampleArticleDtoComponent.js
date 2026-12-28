export default {
    inputs: {
        title: '',
        description: '',
        tags: [],
    },
    events: {
        deleted: (me) => { console.log('delete not wired up') },
    },
    data: () => ({
        newTagTextInput: ''
    }),
    mounted() {
        console.log('dto mounted', this.inputs.title);
    },
    methods: {
        addNewTagButtonPressed(ev) {
            this.inputs.tags.push(this.data.newTagTextInput);
            this.data.newTagTextInput = '';
        },
        deleteButtonPressed(ev) {
            this.events.deleted(this.inputs.title);
        }
    }
}