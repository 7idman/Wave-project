import type { ReactNode } from "react";
import { ObservatoryIcons } from "./ObservatoryIcons";

export function PanelLoading({
  rows = 3,
  label = "Loading content",
  className = "",
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`panel-loading ${className}`.trim()} role="status" aria-label={label}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="panel-loading-row"
          style={{ inlineSize: i === rows - 1 ? "64%" : "100%" }}
        />
      ))}
    </div>
  );
}

export function BusyText({ children }: { children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <ObservatoryIcons.RefreshCw size={14} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export function EmptyState({
  title,
  description,
  compact = false,
  children,
}: {
  title: string;
  description: string;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`empty-state ${compact ? "empty-state-compact" : ""}`.trim()}>
      <ObservatoryIcons.Compass size={22} strokeWidth={1.5} className="muted" aria-hidden="true" />
      <p className="empty-state-title">{title}</p>
      <p className="empty-state-desc">{description}</p>
      {children}
    </div>
  );
}
