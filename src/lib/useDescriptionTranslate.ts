'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { RteMediaMode } from '@multi-stores/core/rich-content';
import { ApiError, api } from '@/lib/api';

/** `POST /translations/translate-html` (M176): tags and attributes are kept, only text runs and alt texts change. */
export interface TranslateHtmlResult {
  translated: string | null;
  /** Set when the HTML was left untranslated (`TRANSLATION_HTML_*`). */
  skipped: null | { code: string; message?: string; params?: Record<string, unknown> };
  segments: number;
}

export interface DescriptionNotice {
  /** Content locale the notice belongs to. */
  locale: string;
  text: string;
}

/** class-validator refusal of a description above the API's length cap. */
export function isDescriptionTooLong(err: unknown): boolean {
  const list = err instanceof ApiError && Array.isArray(err.errors) ? err.errors : [];
  return list.some((line) => /description must be shorter than or equal to \d+ characters/i.test(String(line)));
}

/**
 * Auto-translation of a rich text description that keeps its markup and
 * media. `translate` never throws: when the API skips the HTML (too long,
 * too many text runs, markup changed) or the service is down, it resolves
 * null and `notice` says why, for the locale that was asked.
 */
export function useDescriptionTranslate() {
  const t = useTranslations('components');
  const tErr = useTranslations('errors');
  const [notice, setNotice] = useState<DescriptionNotice | null>(null);

  const translate = useCallback(async (input: {
    token: string | null | undefined;
    html: string;
    sourceLocale: string;
    targetLocale: string;
    /** Sanitiser profile of the field: 'full' for creators, 'images' for provider products. */
    media: RteMediaMode;
  }): Promise<string | null> => {
    setNotice(null);
    const reasonOf = (code: string | undefined, message: string | undefined) =>
      code && tErr.has(code) ? tErr(code) : message || tErr('generic');
    try {
      const res = await api<TranslateHtmlResult | null>('/translations/translate-html', {
        method: 'POST',
        token: input.token ?? undefined,
        body: JSON.stringify({
          html: input.html,
          source_locale: input.sourceLocale,
          target_locale: input.targetLocale,
          media: input.media,
        }),
      });
      if (res?.translated) return res.translated;
      if (res?.skipped) {
        setNotice({
          locale: input.targetLocale,
          text: t('rteTranslateSkipped', { reason: reasonOf(res.skipped.code, res.skipped.message) }),
        });
      }
      return null;
    } catch (err) {
      // An API without this route (404) keeps the old behaviour: title only, no message.
      if (err instanceof ApiError && err.status === 404) return null;
      const e = err instanceof ApiError ? err : null;
      setNotice({
        locale: input.targetLocale,
        text: t('rteTranslateSkipped', { reason: reasonOf(e?.code, e?.code ? e.message : undefined) }),
      });
      return null;
    }
  }, [t, tErr]);

  return { notice, clearNotice: useCallback(() => setNotice(null), []), translate };
}
