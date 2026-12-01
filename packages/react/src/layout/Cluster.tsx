import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react";
import "./Cluster.css";

interface ClusterProps extends Omit<ComponentPropsWithoutRef<"div">, "className"> {
  /** Gap between children. Any CSS length. Defaults to `0.5rem`. */
  gap?: string;
  /** Cross-axis alignment. Defaults to `center`. */
  align?: "start" | "center" | "end" | "baseline";
  /** Main-axis distribution. Defaults to `start`. */
  justify?: "start" | "center" | "end" | "between" | "around";
  /** When true, the wrapper does NOT flex-wrap (single-row clusters). */
  noWrap?: boolean;
  /** Render as an inline-level `<span>` (inline-flex) instead of a block `<div>`. */
  inline?: boolean;
  className?: string;
  children: ReactNode;
}

// Horizontal layout primitive — wraps when out of room. `noWrap` for single-row clusters. Internal.
export function Cluster({
  gap,
  align = "center",
  justify = "start",
  noWrap = false,
  inline = false,
  className,
  children,
  ...rest
}: ClusterProps) {
  const style = gap ? ({ "--aia-cluster-gap": gap } as CSSProperties) : undefined;
  const props = {
    className: className ? `aia-cluster ${className}` : "aia-cluster",
    "data-align": align,
    "data-justify": justify,
    "data-nowrap": noWrap || undefined,
    "data-inline": inline || undefined,
    style,
    ...rest,
  };
  if (inline) return <span {...props}>{children}</span>;
  return <div {...props}>{children}</div>;
}
