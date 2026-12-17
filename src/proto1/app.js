import testcomp from "./components/testcomp.js";

const app = {
    init() {
        console.log('initialized');
    },
    mounted() {
        console.log('mounted');
    },
    ready() {
        console.log('ready');
    },
}

function mountApp() {
    const appContainer = document.getElementById('app');
    appContainer.setHTMLUnsafe(testcomp.template());
}

app.init();
document.addEventListener('readystatechange', e => {
    console.log('readystatechange', document.readyState);
    if (document.readyState == 'interactive') {
        mountApp();
        app.mounted();
    } else if (document.readyState == 'complete') {
        app.ready();
    }
})