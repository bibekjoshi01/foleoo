import { useId, type ReactNode } from "react";
import { Plus } from "lucide-react";

export default function ManagedSelect({
  label,
  hint,
  manageLabel,
  value,
  disabled,
  onChange,
  onManage,
  children,
}: {
  label: string;
  hint?: string;
  manageLabel: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onManage: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="ws-managed-select">
        <select
          id={id}
          value={value}
          disabled={disabled}
          aria-describedby={hint ? id + "-hint" : undefined}
          onChange={(e) => onChange(e.target.value)}
        >
          {children}
        </select>
        <button
          className="icon-button"
          type="button"
          disabled={disabled}
          aria-label={manageLabel}
          title={manageLabel}
          aria-haspopup="dialog"
          onClick={onManage}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </div>
  );
}
