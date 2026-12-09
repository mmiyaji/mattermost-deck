import { createContext, useContext, useEffect, useMemo, useState } from "react";

export function createPostClock(locale: string, hour12 = false, timeZone?: string) {
  const date = { month: "2-digit", day: "2-digit", timeZone } as const;
  const time = { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit",
    hourCycle: hour12 ? "h12" : "h23", timeZone } as const;
  const timeFormat = new Intl.DateTimeFormat(locale, time);
  const dateFormat = new Intl.DateTimeFormat(locale, date);
  const fullFormat = new Intl.DateTimeFormat(locale, { ...date, ...time });
  // Use the same timezone for date separators and timestamps, independently of the UI language.
  const dayFormat = new Intl.DateTimeFormat("en-CA", { ...date, year: "numeric", calendar: "gregory" });
  const dayKey = (timestamp: number) => dayFormat.format(timestamp);
  return { dayKey, time: (timestamp: number) => timeFormat.format(timestamp),
    date: (timestamp: number) => dateFormat.format(timestamp),
    relative: (timestamp: number, today: string) =>
      (dayKey(timestamp) === today ? timeFormat : fullFormat).format(timestamp),
  };
}

const defaultClock = createPostClock("en");
export const PostClockContext = createContext({ clock: defaultClock, today: defaultClock.dayKey(Date.now()) });
export const usePostClock = () => useContext(PostClockContext);

export function usePostClockValue(locale: string, hour12: boolean, timeZone?: string) {
  const clock = useMemo(() => createPostClock(locale, hour12, timeZone), [locale, hour12, timeZone]);
  const today = clock.dayKey(Date.now());
  const [, refreshDay] = useState(0);
  useEffect(() => {
    let previous = clock.dayKey(Date.now());
    const check = () => {
      const next = clock.dayKey(Date.now());
      if (next === previous) return;
      previous = next;
      refreshDay(value => value + 1);
    };
    // No network calls; update labels even while feeds are idle or on WebSocket.
    const timer = window.setInterval(check, 15_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [clock]);
  return useMemo(() => ({ clock, today }), [clock, today]);
}
