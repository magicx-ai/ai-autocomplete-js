import { optionsGridTemplateColumns } from "@magicx-eng/ai-autocomplete-vanilla";
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from "react";
import "./Grid.css";

interface GridProps extends Omit<ComponentPropsWithoutRef<"div">, "className"> {
  /** Minimum cell width. CSS length, e.g. "16rem". Columns auto-fit at runtime. */
  min?: string;
  /** Maximum cell width. CSS length. Defaults to `1fr` (stretch to fill). */
  max?: string;
  /** Gap between cells. Defaults to `0`. */
  gap?: string;
  /** Cap the height and scroll vertically when content overflows. */
  scroll?: boolean;
  /** Max height when `scroll`. CSS length. Defaults to `120px`. */
  maxHeight?: string;
  /** Scroll back to the top whenever this key changes (`scroll` only). */
  scrollResetKey?: string;
  /** Fixed column count. Overrides the intrinsic auto-fit when set; rows fill left-to-right. */
  cols?: number;
  /** Explicit `grid-template-columns` value. Overrides `cols` when set. */
  template?: string;
  /** Also receives the grid element (for callers that measure it). */
  innerRef?: (el: HTMLDivElement | null) => void;
  className?: string;
  children: ReactNode;
}

// Intrinsic grid — auto-fits as many columns as fit between `min` and `max`
// wide, wrapping to new rows when there's no more horizontal room. Optionally
// scrolls (capped height). Internal.
export function Grid({
  min = "16rem",
  max,
  gap,
  scroll = false,
  maxHeight,
  scrollResetKey,
  cols,
  template,
  innerRef,
  className,
  children,
  ...rest
}: GridProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);

  // A new key means a different content group is being shown (e.g. the next
  // suggestion's options after a selection) — start it from the top instead of
  // inheriting the previous group's scroll offset. Layout effect so the reset
  // lands in the same frame the new content paints.
  useLayoutEffect(() => {
    if (scrollResetKey === undefined) return;
    const el = gridRef.current;
    if (el) el.scrollTop = 0;
  }, [scrollResetKey]);

  const style: CSSProperties = { "--aia-grid-min": min } as CSSProperties;
  if (max) (style as Record<string, string>)["--aia-grid-max"] = max;
  if (gap) (style as Record<string, string>)["--aia-grid-gap"] = gap;
  if (maxHeight) (style as Record<string, string>)["--aia-grid-max-height"] = maxHeight;
  // Explicit column count overrides the intrinsic auto-fit (inline wins). The
  // track string is built by the core so all three packages emit the same one.
  // An explicit template (the measured two-column split) wins over both.
  if (cols) style.gridTemplateColumns = optionsGridTemplateColumns(cols);
  if (template) style.gridTemplateColumns = template;

  return (
    <div
      ref={(el) => {
        gridRef.current = el;
        innerRef?.(el);
      }}
      className={className ? `aia-grid ${className}` : "aia-grid"}
      data-scroll={scroll || undefined}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
}
