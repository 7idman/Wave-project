import type { CSSProperties, ReactNode } from "react";

interface Tilt3DSurfaceProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  intensity?: number;
  glare?: boolean;
}

/**
 * Layout-compatible wrapper for existing call sites.
 * Wave uses a steady, data-first interface rather than cursor-driven card tilt.
 */
export function Tilt3DSurface({
  children,
  className = "",
  style,
}: Tilt3DSurfaceProps) {
  return (
    <div className={`wave-tilt-3d ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}
