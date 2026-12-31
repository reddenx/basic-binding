# Basic binding project

Modern web development tooling without modern web development problems.

# Why

I am personally tired of:
- a build pipeline for a language that requires no building (js to js, ts to js, etc.) it's already a high level language, this is silly.
- the massive amount of npm libraries/packages required for the simpliest of functionality
  + internet connectivity required for development
  + enormous surface for supply chain attacks
  + the development overhead of keeping things up to date with breaking interfaces changes is too high


# What

A single includable js file with a single method to mount a given model definition to an html element.

The API is extremely similar to vuejs with some limitations.

# How

A user defined model follows this structure

an example of a component model definition and html
```js
export default {
  inputs: {
    field1: 'default value'
  },
  events: {
    eventName: (arg1, arg2) => { /* default behavior if not bound */ }
  },
  data: () => ({
    field2: 'default value'
  }),
  mounted() {
    //this code runs once the object is fully bound
  },
  methods: {
    userDefinedMethod() {
      this.inputs.field1 = 'userDefinedMethod has been run';
      this.data.field2 = 'userDefinedMethod has been run';
      this.events.eventName('some value', 'another thing');
    },
  }
}
```

```html
<div>
  <div> value from parent input: <span :text="field1"></span> </div>
  <div> value from my data: <span :text="field2"></span> </div>
  <button @click="userDefinedMethod">run user defined method</button>
</div>
```

Available Tag Bindings:
- two way data bound `:model`
  + input, textarea, select
- `:text="variableName"` replaces the innerText value of an html node with a variable's String value
- `:show="[!]variableName"` shows or hides a given element based on the boolean evaluation of a given variable
- boolean `:attributename="[!]variableName"` binding, the attribute is placed on the element without a value
  + contenteditable, controls, disabled, draggable, hidden, loop, multiple, muted, name, novalidate, open, playsinline, preload, readonly, required, reversed, selected, spellcheck
- string `:attributename="variableName"` binding, the attribute is placd on the element with the variable's string value, updates to the variable update the attribute value
  + alt, href, id, method, muted, pattern, placeholder, poster, referrerpolicy, rel, role, scope, shape, sizes, src, srclang, style, summary, target, title, translate, type, usemap, value, wrap
- number `:attributename="variableName"` binding, the attribute is placed on the element with the variable's `Number(variable)` evaluation value, updates on changes
  + cols, height, high, low, max, maxlength, minlength, min, optimum, rows, rowspan, size, span, start, step, tabindex, width
- js events and actions `@eventType="methodName"` binds a js event to calling a model's 'methodName' method. the argument passed to the method is the raw js event, the method is executed within the constructed viewmodel context
- `:refs="refname"` adds a `HTMLElement` field to the method execution context in a component, accessible with `this.refs.refname` from within any execution context in a model
- `:class` has two options
  + `:class="arrayName"` binds an array of strings to the class attribute
  + `:class :class.classname="[!]variableName1" class.anotherclass="[!]variableName2"` binds boolean evaluation of individual values to specific classes on a tag
  + these are mix and matchable, inclusion is additive
- `:component` has two options
  + `:component="componentName" :inputs="variableName"` binds fields from variableName to the component's defined input fields
  + `:component="componentName" :field1="variableName1" :field2="variableName2"` binds specific component input fields to specific model fields
- `:for` has two options, inline and component
  + inline `:for="localScopedName in arrayVariableName"`, if this is used, the html within this tag is used as the template for all items, values within arrayVariableName can be accessed with `localScopedName.fieldName`, bindings without local scope assumes the parent scope
  + component `:for="arrayVariableName" :component="componentName"` this binds each item in arrayVariable name to a component

When referencing a component using the `:component="componentName"` binding two files must exist:
- `componentName.js` default exports the user defined model
- `componentName.html` the component template definition, must have a single top level html element

