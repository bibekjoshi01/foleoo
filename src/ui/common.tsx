import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, Copy, X } from "lucide-react";

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`folio-brand${small ? " folio-brand--small" : ""}`}>
      <span className="folio-symbol" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      Foleoo<span className="folio-period">.</span>
    </span>
  );
}
export function Dialog({
  title,
  description,
  headerContent,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  headerContent?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`ui-dialog${wide ? " ui-dialog--wide" : ""}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ui-dialog-content">
        <header className="ui-dialog-header">
          <div
            className={headerContent ? "ui-dialog-header-custom" : undefined}
          >
            <h2 id={id} className={headerContent ? "sr-only" : undefined}>
              {title}
            </h2>
            {headerContent}
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close Dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function CopyLink({
  value,
  label = "Menu Link",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="ui-copy">
      <label>
        {label}
        <div className="ui-copy-row">
          <input
            ref={ref}
            value={value}
            readOnly
            aria-label={label}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={`Copy ${label}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                setCopied(true);
                setFailed(false);
              } catch {
                ref.current?.focus();
                ref.current?.select();
                setFailed(true);
              }
            }}
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
        </div>
      </label>
      <span className="ui-copy-feedback" role="status">
        {copied
          ? "Link copied."
          : failed
            ? "Select and copy the link above."
            : ""}
      </span>
    </div>
  );
}
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
