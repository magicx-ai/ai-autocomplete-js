---
"@magicx-eng/ai-autocomplete-react": patch
---

A key the widget uses now reads as `defaultPrevented` on the React event you forward through `inputProps.onKeyDown` or `handleKeyDown`, not only on the browser event. Before, a send-on-Enter app that checked `event.defaultPrevented` also sent the words typed so far when Enter picked an option. Enter is always the widget's: it picks the highlighted option or submits through `onSubmit`, so an app that sent from its own Enter handler after forwarding the key now sends from `onSubmit`. Shift+Enter is consumed the same way, and an app that passes no `onSubmit` gets no action from Enter.
