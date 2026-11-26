import { useEffect, useId, useRef, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { advertisementSchema, type Advertisement } from "../../shared/menu.js";
import { errorMessage, uploadImage } from "../api.js";
import { compressMenuPhoto } from "../image-compression.js";
import { menuSnapshot } from "../menu-utils.js";
import { Field } from "../ui/common.js";
import type { EditorProps } from "./types.js";

const emptyAd: Advertisement = {
  enabled: true,
  headline: "",
  message: "",
  image: "",
  link: "",
};

export default function Advertising({
  menu,
  save,
  notify,
  onDirtyChange,
  edit,
  onEdit,
}: EditorProps & {
  edit: Advertisement | null;
  onEdit: (ad: Advertisement) => void;
}) {
  const formId = useId();
  const saved = menu.advertisement ?? emptyAd;
  const ad = edit ?? saved;
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const busy = saving || uploading;
  const dirty = menuSnapshot(ad) !== menuSnapshot(saved);
  useEffect(() => {
    onDirtyChange(dirty || busy);
    return () => onDirtyChange(false);
  }, [dirty, busy, onDirtyChange]);
  function update(changes: Partial<Advertisement>) {
    setError("");
    onEdit({ ...ad, ...changes });
  }
  return (
    <>
      <div className="ws-page-heading ws-settings-heading">
        <div>
          <h1>Advertising</h1>
          <p>
            One advertisement appears below your menu header. Publish to update
            it for guests.
          </p>
        </div>
        <button
          form={formId}
          type="submit"
          className="button primary"
          disabled={busy || !dirty}
        >
          {saving ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <Check size={17} />
          )}
          {saving
            ? "Saving…"
            : dirty || !menu.advertisement
              ? "Save Ad"
              : "Saved"}
        </button>
      </div>
      <form
        id={formId}
        onSubmit={async (event) => {
          event.preventDefault();
          const result = advertisementSchema.safeParse(ad);
          if (!result.success) {
            setError(
              result.error.issues[0]?.message ?? "Check the ad details.",
            );
            return;
          }
          setSaving(true);
          const response = await save({ ...menu, advertisement: result.data });
          if (!mounted.current) return;
          if (response.ok) {
            onEdit(result.data);
            notify("Advertisement saved to draft.");
          } else setError(response.message);
          setSaving(false);
        }}
      >
        <fieldset
          className="ui-form-fields ws-panel ws-settings-section"
          disabled={busy}
        >
          <legend className="sr-only">Menu advertisement</legend>
          <label className="ws-check-field ws-ad-visibility">
            <input
              type="checkbox"
              checked={ad.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
            />
            <span>
              <strong>Show on Menu</strong>
              <small>Turn off and publish to hide this ad.</small>
            </span>
          </label>
          <Field label="Headline">
            <input
              required
              value={ad.headline}
              maxLength={80}
              onChange={(e) => update({ headline: e.target.value })}
            />
          </Field>
          <Field label="Message (Optional)">
            <textarea
              rows={2}
              value={ad.message}
              maxLength={180}
              onChange={(e) => update({ message: e.target.value })}
            />
          </Field>
          <Field
            label="Destination Link (Optional)"
            hint="Use an HTTPS link for the Learn More button."
          >
            <input
              type="url"
              value={ad.link}
              maxLength={2048}
              placeholder="https://"
              onChange={(e) => update({ link: e.target.value })}
            />
          </Field>
          <Field
            label="Banner Image (Optional)"
            hint="JPG, PNG, or WebP · up to 20 MB"
          >
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (!file) return;
                setUploading(true);
                setError("");
                try {
                  const { url } = await uploadImage(
                    menu.id,
                    await compressMenuPhoto(file),
                  );
                  if (mounted.current) update({ image: url });
                } catch (err) {
                  if (mounted.current) setError(errorMessage(err));
                } finally {
                  if (mounted.current) setUploading(false);
                }
              }}
            />
          </Field>
          {uploading && <p role="status">Uploading image…</p>}
          {ad.image && (
            <div className="ws-ad-image">
              <img src={ad.image} alt="Current banner" />
              <button
                type="button"
                className="text-button"
                onClick={() => update({ image: "" })}
              >
                Remove Image
              </button>
            </div>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </>
  );
}
