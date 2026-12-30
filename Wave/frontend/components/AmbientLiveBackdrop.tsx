export function AmbientLiveBackdrop({ variant = "default" }: { variant?: "default" | "workspace" }) {
  return (
    <div
      className={`auth-live-bg wave-liquid-bg ${variant === "workspace" ? "ambient-live-workspace" : ""}`}
      aria-hidden="true"
    >
      <div className="auth-live-image" />
      <div className="wave-liquid-sheen" />
      <div className="auth-live-orb auth-live-orb-a" />
      <div className="auth-live-orb auth-live-orb-b" />
      <div className="auth-live-orb auth-live-orb-c" />
      <div className="auth-live-orb wave-live-orb-d" />
    </div>
  );
}
