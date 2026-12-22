"use client";

import { useEffect, useState } from "react";

const DELAY = 350;
/** A stalled request settles as failed, or the list would show neither rows nor the empty state. */
const TIMEOUT = 8000;
/** Shorter than this matches nearly everything, so the server is not asked. */
const MIN_LENGTH = 3;
const NONE: ReadonlySet<string> = new Set();

/**
 * Which slugs the server's full-text search finds for `query`.
 *
 * A list holds titles, summaries and tags, not bodies and descriptions, so the
 * rest of a search is asked of `endpoint`, which answers slugs only. Answers
 * are held under the query they belong to and read back by the current one, so
 * a late answer can never be applied to a newer query. `pending` means the
 * current query has no answer yet. A failure settles with nothing extra and is
 * not kept, so coming back to the query asks again.
 */
export function useTextMatches(endpoint: "/api/blog" | "/api/projects", query: string) {
  const key = query.trim().toLowerCase();
  const wanted = key.length >= MIN_LENGTH;
  const [answers, setAnswers] = useState<ReadonlyMap<string, ReadonlySet<string>>>(() => new Map());
  const [failed, setFailed] = useState<string | null>(null);
  // Adjusted while rendering: a failure counts only while its query is current.
  if (failed !== null && failed !== key) setFailed(null);
  const answer = answers.get(key);

  useEffect(() => {
    if (!wanted || answers.has(key)) return;
    const controller = new AbortController();
    const ask = async () => {
      try {
        const response = await fetch(`${endpoint}?q=${encodeURIComponent(key)}&slugs=1`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT)]) });
        if (!response.ok) throw new Error(`search answered ${response.status}`);
        const { data } = (await response.json()) as { data: { slugs: string[] } };
        const slugs = new Set(data.slugs);
        if (!controller.signal.aborted) setAnswers((held) => new Map(held).set(key, slugs));
      } catch {
        if (!controller.signal.aborted) setFailed(key);
      }
    };
    const timer = setTimeout(ask, DELAY);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [endpoint, key, wanted, answers]);

  return { slugs: answer ?? NONE, pending: wanted && !answer && failed !== key };
}
