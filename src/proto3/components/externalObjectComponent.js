export default {
    inputs: {
        title: '[default text]',
        description: '[default text]',
    },
    data: () => ({
        boundText: '',
    }),
    events: {
        notify: (text) => { console.log('notify not wired up', text) }
    },
    mounted() {
        console.log('external object component mount run', this.inputs.title);
    },
    methods: {
        notifyParentOfText(ev) {
            this.events.notify(this.data.boundText);
        }
    }
}