import type { CSSProperties, ReactNode } from "react";

export default function DevicePreview({
  device,
  accent,
  children,
  className = "",
}: {
  device: "phone" | "laptop";
  accent: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`ws-device ws-device--${device} ${className}`}
      style={{ "--device-accent": accent } as CSSProperties}
    >
      <div className="ws-device-shell">
        <div className="ws-device-display">
          <div className="ws-device-top" aria-hidden="true">
            <span />
          </div>
          <div
            className="ws-device-screen"
            tabIndex={0}
            role="region"
            aria-label={
              device === "phone"
                ? "Guest Menu Phone Preview"
                : "Guest Menu Laptop Preview"
            }
          >
            {children}
          </div>
          <div className="ws-device-home" aria-hidden="true">
            <span />
          </div>
        </div>
      </div>
      {device === "laptop" && (
        <div className="ws-device-base" aria-hidden="true" />
      )}
    </div>
  );
}
