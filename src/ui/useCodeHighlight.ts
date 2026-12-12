import { useEffect, useState } from "react";
import { highlightPostCode, withinCodeHighlightBudget, type CodeSegment } from "./postCodeHighlight";

type Result = readonly CodeSegment[] | null;
type Callback = (result: Result) => void;
type Job = { text: string; language?: string; listeners: Set<Callback> };
const jobs = new Map<string, Job>();
const cache = new Map<string, Result>();
let idle: number | undefined;
const CACHE_SIZE = 48;

function schedule() {
  if (idle !== undefined || !jobs.size) return;
  // One block per idle callback; never work during resize/layout probes. A timed
  // callback prevents plain text from remaining indefinitely on a busy host.
  idle = window.requestIdleCallback(() => {
    idle = undefined;
    const next = jobs.entries().next();
    if (next.done) return;
    const [key, job] = next.value;
    jobs.delete(key);
    const segments = highlightPostCode(job.text, job.language);
    cache.set(key, segments);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    for (const listener of job.listeners) listener(segments);
    schedule();
  }, { timeout: 600 });
}

function subscribe(text: string, language: string | undefined, listener: Callback) {
  if (!withinCodeHighlightBudget(text, language)) return;
  const key = JSON.stringify([language, text]);
  if (cache.has(key)) {
    const result = cache.get(key)!;
    cache.delete(key);
    cache.set(key, result);
    listener(result);
    return;
  }
  let job = jobs.get(key);
  if (!job) {
    job = { text, language, listeners: new Set() };
    jobs.set(key, job);
  }
  job.listeners.add(listener);
  schedule();
  return () => {
    job.listeners.delete(listener);
    if (!job.listeners.size && jobs.get(key) === job) {
      jobs.delete(key);
      if (!jobs.size && idle !== undefined) {
        window.cancelIdleCallback(idle);
        idle = undefined;
      }
    }
  };
}

export function useCodeHighlight(text: string, language?: string): Result {
  const [value, setValue] = useState<{ text: string; language?: string; segments: readonly CodeSegment[] }>();
  useEffect(() => subscribe(text, language, segments => {
    if (segments) setValue({ text, language, segments });
  }), [text, language]);
  return value?.text === text && value.language === language ? value.segments : null;
}
