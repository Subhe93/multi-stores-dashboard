'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { RTE_CONTENT_UPLOAD_FOLDER } from '@multi-stores/core/rich-content';
import { ACCESS_TOKEN_KEY, AUTH_TOKEN_EVENT } from '@/lib/api';
import { fetchVideoConfig, useVideoUpload } from '@/lib/useVideoUpload';
import type { VideoUploadConfig } from '@/lib/useVideoUpload';

function subscribeToken(onChange: () => void) {
  window.addEventListener(AUTH_TOKEN_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(AUTH_TOKEN_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Video actions of a `media="full"` editor (M176): the link check
 * (`POST /uploads/video-link`) and the MP4 upload into the `content` folder,
 * with the limits of `GET /uploads/video/config`. The editor has no token
 * prop, so the access token is read where the media picker reads it.
 *
 * `canUpload` is false until the config is known, on an API without video
 * routes, and while uploads are switched off: the upload button is hidden
 * then, the link button stays.
 */
export function useRteVideo(enabled: boolean) {
  const token = useSyncExternalStore(subscribeToken, readToken, () => null);
  const [loaded, setLoaded] = useState<{ token: string; config: VideoUploadConfig | null } | null>(null);

  useEffect(() => {
    if (!enabled || !token) return;
    let alive = true;
    void fetchVideoConfig(token).then((config) => {
      if (alive) setLoaded({ token, config });
    });
    return () => {
      alive = false;
    };
  }, [enabled, token]);

  const config = enabled && loaded ? loaded.config : null;
  const video = useVideoUpload(enabled ? token : null, config, RTE_CONTENT_UPLOAD_FOLDER);
  return { ...video, config, canUpload: !!config?.uploads_enabled };
}
