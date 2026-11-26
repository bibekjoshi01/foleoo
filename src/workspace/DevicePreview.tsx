import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

// A 390px menu viewport plus 10px of casing on each side.
const phoneWidth = 410;
const phoneHeight = 864;

function PhoneFrame({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = ref.current!;
    const fit = (width: number) => {
      frame.style.setProperty("--phone-scale", String(width / phoneWidth));
    };
    fit(frame.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) fit(entry.contentRect.width);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`ws-phone-frame ${className}`}
      style={
        {
          "--phone-width": `${phoneWidth}px`,
          "--phone-height": `${phoneHeight}px`,
          "--phone-ratio": phoneWidth / phoneHeight,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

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
  const preview = (
    <div
      className={`ws-device ws-device--${device} ${device === "laptop" ? className : ""}`}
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
  return device === "phone" ? (
    <PhoneFrame className={className}>{preview}</PhoneFrame>
  ) : (
    preview
  );
}
