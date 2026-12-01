import { ChangeDetectionStrategy, Component, Input, ViewEncapsulation } from "@angular/core";

/**
 * Horizontal layout primitive — children sit in a row and wrap when out of
 * room. Mirrors the React `<Cluster>` component / vanilla `.aia-cluster` CSS
 * primitive. `noWrap` keeps a single row; `inline` makes it inline-level.
 *
 * @internal
 */
@Component({
  selector: "aia-cluster",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: "<ng-content></ng-content>",
  styleUrls: ["./cluster.component.css"],
  host: {
    class: "aia-cluster",
    "[attr.data-align]": "align",
    "[attr.data-justify]": "justify",
    "[attr.data-nowrap]": "noWrap ? '' : null",
    "[attr.data-inline]": "inline ? '' : null",
    "[style.--aia-cluster-gap]": "gap",
  },
})
export class ClusterComponent {
  /** Gap between children. Any CSS length. Defaults to the CSS fallback (0.5rem). */
  @Input() gap?: string;
  /** Cross-axis alignment. Defaults to `center`. */
  @Input() align: "start" | "center" | "end" | "baseline" = "center";
  /** Main-axis distribution. Defaults to `start`. */
  @Input() justify: "start" | "center" | "end" | "between" | "around" = "start";
  /** When true, the cluster does NOT flex-wrap (single-row clusters). */
  @Input() noWrap = false;
  /** Render inline-level (inline-flex) instead of block. */
  @Input() inline = false;
}
