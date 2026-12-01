import { NgModule } from "@angular/core";
import { AIAutocompleteComponent } from "./ai-autocomplete/ai-autocomplete.component";
import { AIAutocompleteDropdownComponent } from "./ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import { AIAutocompleteInputDirective } from "./input/ai-autocomplete-input.directive";

/**
 * Convenience NgModule that re-exports every public component and directive
 * in this package. Standalone-first consumers can import the individual
 * symbols directly; legacy NgModule-based codebases import this once and
 * get everything.
 *
 * @public
 */
@NgModule({
  imports: [AIAutocompleteComponent, AIAutocompleteDropdownComponent, AIAutocompleteInputDirective],
  exports: [AIAutocompleteComponent, AIAutocompleteDropdownComponent, AIAutocompleteInputDirective],
})
export class AIAutocompleteModule {}
