import { useState, type FormEvent } from "react";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import { request, errorMessage } from "../api.js";
import { Dialog } from "../ui/common.js";

export default function GuestFeedback({
  venueId,
  venueName,
  onClose,
}: {
  venueId: string;
  venueName: string;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = message.trim();
    if (!content) {
      setError("Write a message before sending.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await request<void>(
        `/api/public/${encodeURIComponent(venueId)}/feedback`,
        "POST",
        { message: content },
      );
      setSent(true);
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      title="Give Feedback"
      description={`Share a message with ${venueName}.`}
      onClose={onClose}
    >
      {sent ? (
        <div className="gm-feedback-success" role="status">
          <CheckCircle2 size={30} aria-hidden="true" />
          <h3>Thank You</h3>
          <p>Your feedback has been sent to the venue.</p>
          <button type="button" className="button primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="gm-feedback-form" onSubmit={submit}>
          <label htmlFor="guest-feedback-message">Message</label>
          <textarea
            id="guest-feedback-message"
            autoFocus
            required
            minLength={1}
            maxLength={2000}
            rows={6}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Tell the team what you think…"
          />
          <span className="gm-feedback-count" aria-live="polite">
            {message.length}/2000
          </span>
          {error && (
            <p className="gm-feedback-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" type="submit" disabled={pending}>
            {pending ? <LoaderCircle className="spin" size={17} /> : null}
            {pending ? "Sending…" : "Send Feedback"}
          </button>
        </form>
      )}
    </Dialog>
  );
}
