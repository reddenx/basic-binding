import ObservableProxy from "./observableproxy.js";

var proxy = new ObservableProxy([1, 2, 3, 4]);

console.log('->')
proxy._proxy.forEach(i => {
    console.log('i', i)
});
console.log('<-')

proxy._proxy.push(1);

console.log('->')
proxy._proxy.forEach(i => {
    console.log('i', i)
});
console.log('<-')