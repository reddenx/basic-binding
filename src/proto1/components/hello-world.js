// <hello-world> Web Component
class HelloWorld extends HTMLElement {
  connectedCallback() {
    let a = new DOMParser().parseFromString('test', 'text/html');
    this.append(a.children[0]);
    // 'Hello, World!';
  }
  template() {
    return '\
<h1>\
something\
</h1>\
';
  }
}
customElements.define('hello-world', HelloWorld)
