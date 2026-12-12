'use client';

import { useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { DEFAULT_STORE_TIMEZONE, isValidTimeZone, storeContentLocales } from '@/lib/blog';

/**
 * Store facts the blog screens need: content locales (primary first), the
 * storefront URL helpers and the timezone the schedule is entered in.
 *
 * The store payload has no own timezone field today; when the API adds one
 * (`timezone`) it is used, else the platform default (Europe/Stockholm, the
 * API's default store zone). The editor names the zone next to the picker.
 */
export function useBlogStore() {
  const urls = useStorefrontUrl();
  const { store } = urls;
  const primaryLocale = store?.language_config?.primary_locale || 'en';
  const locales = storeContentLocales(primaryLocale, store?.language_config?.secondary_locales ?? []);
  const rawZone = (store as { timezone?: unknown } | null)?.timezone;
  const timeZone = isValidTimeZone(rawZone) ? rawZone : DEFAULT_STORE_TIMEZONE;
  const host = urls.baseUrl ? urls.baseUrl.replace(/^https?:\/\//, '') : '';
  return { ...urls, ready: !!store, primaryLocale, locales, timeZone, host };
}
