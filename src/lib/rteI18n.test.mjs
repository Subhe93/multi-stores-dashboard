// Parity test of the M176 rich text image strings in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/rteI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const messages = (locale) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../i18n/messages/${locale}.json`, import.meta.url)), 'utf8'));

const KEYS = [
  'rteInsertImage', 'rteImageSettings', 'rteImageAlt', 'rteImageAltHint', 'rteImageAlign', 'rteAlignNone',
  'rteAlignStart', 'rteAlignCenter', 'rteAlignEnd', 'rteImageSize', 'rteSizeOriginal', 'rteImageSizeHint',
  'rteImageCaption', 'rteImageCaptionHint', 'rteCaptionPlaceholder', 'rteImageLink', 'rteImageLinkInvalid',
  'rteImageRemove', 'rteApply', 'rteCancel', 'rteDismiss', 'rteNoticeRemoteImages', 'rteNoticeTooManyImages',
  'rteNoticeImageType', 'rteNoticeImageGif', 'rteNoticeImageTooLarge', 'rteNoticeUploadFailed',
  // Second half: embed, uploaded video, copy from primary, translation notices.
  'rteEmbedSettings', 'rteEmbedTitle', 'rteEmbedTitleHint', 'rteEmbedPrivacyHint', 'rteEmbedRemove',
  'rteVideoChecking', 'rteVideoLimits', 'rteNoticeVideoNoPoster', 'rteCopyFromPrimary', 'rteCopyFromPrimaryHint',
  'rteTranslateSkipped', 'rteTranslateKept', 'rteTranslateBulkSkipped', 'rteDescriptionTooLong',
  'rteNoticeUploadDisplaced',
];
// ICU arguments each message must carry (the component passes exactly these).
const ARGS = {
  rteNoticeRemoteImages: ['count'],
  rteNoticeTooManyImages: ['max'],
  rteNoticeImageType: ['name'],
  rteNoticeImageGif: ['name'],
  rteNoticeImageTooLarge: ['name', 'max'],
  rteNoticeUploadFailed: ['name'],
  rteVideoLimits: ['mb', 'seconds'],
  rteCopyFromPrimary: ['locale'],
  rteCopyFromPrimaryHint: ['locale'],
  rteTranslateSkipped: ['reason'],
  rteTranslateKept: ['title', 'reason'],
  rteTranslateBulkSkipped: ['count', 'titles'],
  rteNoticeUploadDisplaced: ['name'],
};

const en = messages('en').components;

for (const locale of UI_LOCALES) {
  test(`${locale}: every M176 editor key exists, is translated and keeps its arguments`, () => {
    const m = messages(locale).components;
    for (const key of KEYS) {
      const value = m[key];
      assert.ok(typeof value === 'string' && value.trim().length > 0, `${locale}: components.${key}`);
      for (const arg of ARGS[key] ?? []) assert.ok(value.includes(`{${arg}`), `${locale}: components.${key} lacks {${arg}}`);
    }
    if (locale !== 'en') {
      const same = KEYS.filter((key) => m[key] === en[key]);
      // "Original" / "Link" are the same word in some languages; more than that means untranslated.
      assert.ok(same.length <= 2, `${locale}: untranslated ${same.join(', ')}`);
    }
  });
}

test('the errors the editor falls back to exist', () => {
  for (const locale of UI_LOCALES) {
    const errors = messages(locale).errors;
    assert.ok(errors.generic && errors.UPLOAD_FILE_TOO_LARGE_MAX, locale);
  }
});

// Shown through useApiError / as a {reason}: they are formatted without arguments.
const ERROR_KEYS = [
  'REQUEST_BODY_TOO_LARGE', 'TRANSLATION_HTML_TOO_MANY_SEGMENTS', 'TRANSLATION_HTML_TOO_LONG',
  'TRANSLATION_HTML_UNSAFE', 'TRANSLATION_UNAVAILABLE', 'UPLOAD_RATE_LIMITED', 'UPLOAD_TYPE_NOT_ALLOWED',
];
// Strings of the product gallery the editor's video buttons reuse.
const IMAGE_KEYS = [
  'addVideoLink', 'uploadVideo', 'videoLinkLabel', 'videoLinkPlaceholder', 'videoLinkInvalid', 'videoLinkCheck',
  'uploadingProgress', 'generatingPoster',
];

test('body-limit and translation-skip reasons exist in every locale, without arguments', () => {
  const enErrors = messages('en').errors;
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const key of ERROR_KEYS) {
      const value = m.errors[key];
      assert.ok(typeof value === 'string' && value.trim().length > 0, `${locale}: errors.${key}`);
      assert.ok(!/[{}]/.test(value), `${locale}: errors.${key} must take no arguments`);
      if (locale !== 'en') assert.notEqual(value, enErrors[key], `${locale}: errors.${key} untranslated`);
    }
    for (const key of IMAGE_KEYS) assert.ok(m.image[key], `${locale}: image.${key}`);
  }
});
