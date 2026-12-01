import { ChangeDetectionStrategy, Component, Input, ViewEncapsulation } from "@angular/core";

/**
 * Vertical layout primitive — children stack top-to-bottom with `space` gap.
 * Mirrors the React `<Stack>` component / vanilla `.aia-stack` CSS primitive.
 *
 * @internal
 */
@Component({
  selector: "aia-stack",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: "<ng-content></ng-content>",
  styleUrls: ["./stack.component.css"],
  host: {
    class: "aia-stack",
    "[attr.data-align]": "align",
    "[style.--aia-stack-space]": "space",
  },
})
export class StackComponent {
  /** Gap between children. Any CSS length. Defaults to the CSS fallback (0.5rem). */
  @Input() space?: string;
  /** Cross-axis alignment of children. Defaults to `stretch` (full width). */
  @Input() align: "start" | "center" | "end" | "stretch" = "stretch";
}
