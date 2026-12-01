import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react";
import "./Stack.css";

interface StackProps extends Omit<ComponentPropsWithoutRef<"div">, "className"> {
  /** Gap between children. Any CSS length. Defaults to `0.5rem`. */
  space?: string;
  /** Cross-axis alignment of children. Defaults to `stretch` (full width). */
  align?: "start" | "center" | "end" | "stretch";
  className?: string;
  children: ReactNode;
}

// Vertical layout primitive — children stack top-to-bottom with `space` gap. Internal.
export function Stack({ space, align = "stretch", className, children, ...rest }: StackProps) {
  const style = space ? ({ "--aia-stack-space": space } as CSSProperties) : undefined;
  return (
    <div
      className={className ? `aia-stack ${className}` : "aia-stack"}
      data-align={align}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
}
