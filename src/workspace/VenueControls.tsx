import { useId } from "react";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import "./venue-controls.css";

export function VenueSwitch({
  label,
  description,
  enabled,
  saving,
  disabled = false,
  onToggle,
}: {
  label: string;
  description: string;
  enabled: boolean;
  saving: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const descriptionId = useId();
  return (
    <div className="venue-toggle-card">
      <div className="venue-toggle-copy">
        <strong>{label}</strong>
        <span id={descriptionId}>{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={label}
        aria-describedby={descriptionId}
        className={`venue-switch${enabled ? " is-on" : ""}`}
        disabled={saving || disabled}
        onClick={onToggle}
      >
        {saving ? (
          <LoaderCircle size={17} className="spin" aria-hidden="true" />
        ) : (
          <span />
        )}
      </button>
    </div>
  );
}

export function VenueEmptyState({
  icon: Icon,
  title,
  description,
  heading: Heading = "h2",
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  heading?: "h2" | "h3";
}) {
  return (
    <div className="venue-empty">
      <span>
        <Icon size={23} aria-hidden="true" />
      </span>
      <Heading className="venue-empty-title">{title}</Heading>
      <p>{description}</p>
    </div>
  );
}
