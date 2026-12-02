---
"@magicx-eng/ai-autocomplete-vanilla": patch
"@magicx-eng/ai-autocomplete-react": patch
"@magicx-eng/ai-autocomplete-angular": patch
---

An option no longer stays invisible after a pick until you hover it. In Chrome, when the pointer left the options box before the next question arrived, one of the new options could stay on the first frame of its entrance (transparent) until something repainted it. The entrance looks the same as before.
