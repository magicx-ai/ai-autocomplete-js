import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import { uiStringsFor } from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Internal default submit button (up-arrow). Angular analogue of React's
 * `SubmitButton`. The default/custom/hidden branching stays in the parent
 * (`AIAutocompleteComponent`); this is only the built-in button.
 *
 * @internal
 */
@Component({
  selector: "aia-submit-button",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./submit-button.component.html",
  styleUrls: ["./submit-button.component.css"],
})
export class SubmitButtonComponent {
  @Input() disabled = false;
  /** The request is complete: the button lights up to invite the submit. */
  @Input() ready = false;
  /**
   * A submit is in progress: the arrow gives way to a spinner. The button
   * stays enabled, so focus stays where it is; the submit ignores a press.
   */
  @Input() busy = false;
  /** The accessible name. Default: the English word. */
  @Input() label = uiStringsFor().submit;
  @Output() readonly submit = new EventEmitter<MouseEvent>();

  onClick(event: MouseEvent): void {
    this.submit.emit(event);
  }
}
