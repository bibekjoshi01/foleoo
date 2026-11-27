import { useCallback, useEffect, useRef, useState } from "react";

function chime(context: AudioContext) {
  const start = context.currentTime;
  for (const [frequency, offset] of [
    [660, 0],
    [880, 0.17],
  ] as const) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const time = start + offset;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.exponentialRampToValueAtTime(0.12, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(time);
    oscillator.stop(time + 0.26);
  }
}

export function useOrderAlerts() {
  const baseline = useRef<bigint | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(false);
  const [soundError, setSoundError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      const context = audio.current;
      audio.current = null;
      if (context) void context.close().catch(() => {});
    },
    [],
  );
  async function toggleSound() {
    setSoundError("");
    const current = audio.current;
    if (current) {
      audio.current = null;
      setSound(false);
      void current.close().catch(() => {});
      return;
    }
    try {
      const context = new AudioContext();
      audio.current = context;
      await context.resume();
      if (audio.current !== context) return;
      chime(context);
      setSound(true);
    } catch {
      const failed = audio.current;
      audio.current = null;
      if (failed) void failed.close().catch(() => {});
      setSound(false);
      setSoundError("Sound is unavailable. New orders will still appear here.");
    }
  }
  const observe = useCallback((sequence: string) => {
    const value = BigInt(sequence);
    const previous = baseline.current;
    baseline.current = value;
    if (previous === null || value <= previous) return;
    const delta = value - previous;
    setAnnouncement(
      delta === 1n ? "1 new order received" : delta + " new orders received",
    );
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAnnouncement(""), 12000);
    if (audio.current?.state === "running") chime(audio.current);
  }, []);
  return { sound, toggleSound, soundError, observe, announcement };
}
