'use client';

/**
 * Rollout switch of the media library (M179): one cached `GET /media/config`
 * per signed-in account (store: `createMediaConfigStore` in mediaLibrary.ts).
 * The API decides (store list / provider switch); an older API (404), a
 * refusal (403) or a failed request all mean "off", and every call site then
 * behaves exactly as before the library existed.
 *
 * The answer also carries the API's own upload hosts (`upload_hosts`), so the
 * dashboard and the API agree on which absolute URL is which file.
 */
import { useEffect, useState } from 'react';
import { ACCESS_TOKEN_KEY, API_ORIGIN, API_URL, authFetch } from '@/lib/api';
import { createMediaConfigStore } from '@/lib/mediaLibrary';

function readToken(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

const store = createMediaConfigStore(async (token) => {
  const res = await authFetch(`${API_URL}/media/config`, token);
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
});

/** True when the library is enabled for the signed-in account. Never rejects. */
export function getMediaLibraryEnabled(): Promise<boolean> {
  return store.get(readToken());
}

/** The cached answer for the signed-in account, or null when it is not known yet. */
export function peekMediaLibraryEnabled(): boolean | null {
  return store.peek(readToken());
}

/**
 * Every origin whose `/uploads/...` URLs are our own files: the API origin
 * of this build, plus the hosts the API named in its config answer.
 */
export function mediaOwnOrigins(): string[] {
  return [API_ORIGIN, ...store.hosts(readToken())];
}

/**
 * The listing answered "off" (the switch was turned off after the config was
 * read): the answer becomes a known "off", and every `useMediaLibraryEnabled`
 * hides its control at once.
 */
export function setMediaLibraryOff(): void {
  store.markOff(readToken());
}

/** Forget the answer; the next read asks the API again. */
export function resetMediaLibraryConfig(): void {
  store.reset();
}

/**
 * The switch for components. False until the answer is known, so nothing of
 * the library shows while it loads; it follows later changes of the answer.
 * `ready` is false without a token.
 */
export function useMediaLibraryEnabled(ready = true): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const read = () => {
      void getMediaLibraryEnabled().then((value) => {
        if (alive) setEnabled(value);
      });
    };
    read();
    const unsubscribe = store.subscribe(read);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [ready]);
  return ready && enabled;
}
