---
"@magicx-eng/ai-autocomplete-vanilla": patch
"@magicx-eng/ai-autocomplete-react": patch
"@magicx-eng/ai-autocomplete-angular": patch
---

Multi-select checkboxes are always visible: an unpicked box draws its own border (`--aia-checkbox-border`, default the option text at 65%) instead of the dropdown border, which stores often set faint or transparent, so the box only showed on hover.
