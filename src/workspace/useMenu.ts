import { useCallback, useEffect, useRef, useState } from "react";
import type { Menu, MenuState } from "../../shared/menu.js";
import { ApiError, errorMessage, request } from "../api.js";
import type { SaveResult } from "./types.js";
import { menuSnapshot } from "../menu-utils.js";

export function useMenu(venueId: string) {
  const [state, setState] = useState<MenuState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [conflict, setConflict] = useState(false);
  const revision = useRef(0);
  const persisted = useRef("");
  const draft = useRef<Menu | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const version = useRef(0);
  const conflicted = useRef(false);
  const publishingRef = useRef(false);
  const failure = useRef("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    request<MenuState>(
      `/api/venues/${venueId}/menu`,
      "GET",
      undefined,
      controller.signal,
    )
      .then((value) => {
        if (controller.signal.aborted) return;
        setState(value);
        revision.current = value.revision;
        draft.current = value.draft;
        persisted.current = menuSnapshot(value.draft);
        setLoading(false);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(errorMessage(error));
          setLoading(false);
        }
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [venueId]);
  const fail = (error: unknown) => {
    const message = errorMessage(error);
    failure.current = message;
    if (mounted.current) {
      setSaveError(message);
      if (error instanceof ApiError && error.status === 409) {
        conflicted.current = true;
        setConflict(true);
      }
    }
    return { ok: false, message } as const;
  };
  const save = useCallback(
    async (next: Menu): Promise<SaveResult> => {
      if (conflicted.current)
        return { ok: false, message: "Reload the latest menu before saving." };
      if (publishingRef.current)
        return { ok: false, message: "Wait for publishing to finish." };
      const sequence = ++version.current;
      draft.current = next;
      setState((current) => (current ? { ...current, draft: next } : current));
      setSaving(true);
      setSaveError("");
      failure.current = "";
      const operation = queue.current
        .catch(() => {})
        .then(async () => {
          if (conflicted.current)
            throw new Error("Reload the latest menu before saving.");
          const result = await request<MenuState>(
            `/api/venues/${venueId}/menu`,
            "PUT",
            { menu: next, revision: revision.current },
          );
          revision.current = result.revision;
          persisted.current = menuSnapshot(result.draft);
          return result;
        });
      queue.current = operation;
      try {
        const result = await operation;
        if (mounted.current) {
          setState((current) =>
            current ? { ...current, revision: result.revision } : current,
          );
        }
        if (sequence === version.current) {
          failure.current = "";
          if (mounted.current) setSaveError("");
        }
        return { ok: true };
      } catch (error) {
        return fail(error);
      } finally {
        if (mounted.current && sequence === version.current) setSaving(false);
      }
    },
    [venueId],
  );
  const publish = useCallback(async (): Promise<SaveResult> => {
    if (conflicted.current)
      return {
        ok: false,
        message: "Reload the latest menu before publishing.",
      };
    if (publishingRef.current)
      return { ok: false, message: "Publishing is already in progress." };
    publishingRef.current = true;
    setPublishing(true);
    try {
      await queue.current;
      if (failure.current || persisted.current !== menuSnapshot(draft.current))
        throw new Error("Save your draft before publishing.");
      const result = await request<MenuState>(
        `/api/venues/${venueId}/publish`,
        "POST",
        { revision: revision.current },
      );
      revision.current = result.revision;
      if (mounted.current)
        setState((current) =>
          current
            ? {
                ...current,
                published: result.published,
                publishedAt: result.publishedAt,
                revision: result.revision,
              }
            : result,
        );
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) return fail(error);
      return { ok: false, message: errorMessage(error) };
    } finally {
      publishingRef.current = false;
      if (mounted.current) setPublishing(false);
    }
  }, [venueId]);
  return {
    state,
    loading,
    loadError,
    save,
    publish,
    saving,
    publishing,
    saveError,
    conflict,
    unsaved: Boolean(state && menuSnapshot(state.draft) !== persisted.current),
  };
}
