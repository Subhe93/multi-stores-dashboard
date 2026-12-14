// Which top-level fields the section inspector shows. Pure (type-only
// imports) so the node test runner can load it.
//
// - `pageTypes` on a field: shown only on those page types (the dynamic
//   source fields: PRODUCT_TEMPLATE only; the image source also on
//   PRODUCT_CONTENT). Without a known page type such a field stays hidden.
// - `showIf` on a field: shown only when the section SETTING `showIf.key` is
//   one of `showIf.in`; a missing value reads as ''. Read against settings
//   for both tabs, so a content field (html, image) can follow a setting
//   (content_source, image_source).
// Fields with neither rule are always shown, exactly as before.
//
// On a product's own content page (PRODUCT_CONTENT, M180) the product title
// is the page's only H1, so the inspector never offers one there: the `h1`
// option leaves every tag select (heading_level, subheading_tag, eyebrow_tag,
// a block's `level`) and rich text fields are flagged `noH1`. The API stores
// an `h1` as `h2` on that page type anyway; this keeps the inspector honest.
// The four blog templates (M185) follow the same rule: their magic section
// renders the page's only H1 and the storefront demotes the other sections.

import type { FieldDefinition, SectionSchema } from './section-schemas';
import { BLOG_TEMPLATE_TYPES } from './blogTemplates.ts';

export type InspectorPageType = NonNullable<SectionSchema['pageTypes']>[number];

export function isFieldVisible(
  field: Pick<FieldDefinition, 'key' | 'pageTypes' | 'showIf' | 'defaultValue'>,
  settings: Record<string, unknown> | null | undefined,
  pageType: string | null | undefined,
): boolean {
  if (field.pageTypes) {
    const pt = (pageType || '').toUpperCase();
    if (!(field.pageTypes as readonly string[]).includes(pt)) {
      // Still shown when it already holds a non-default value (a section
      // that somehow carries a dynamic source onto another page), so the
      // owner can switch it back to static.
      const v = settings?.[field.key];
      if (v === undefined || v === null || v === '' || v === 'static' || v === field.defaultValue) return false;
    }
  }
  if (field.showIf) {
    const gate = settings?.[field.showIf.key];
    if (!field.showIf.in.includes(String(gate ?? ''))) return false;
  }
  return true;
}

/** Page types whose inspector never offers an H1 (one H1 comes from the page itself). */
export const NO_H1_PAGE_TYPES: ReadonlySet<string> = new Set<string>(['PRODUCT_CONTENT', ...BLOG_TEMPLATE_TYPES]);

/** Select keys that pick an HTML tag (the API demotes `h1` in exactly these). */
export function isTagSelectKey(key: string): boolean {
  return key === 'level' || key.endsWith('_level') || key.endsWith('_tag');
}

/**
 * The field as the inspector offers it on this page type. Unchanged (same
 * object) everywhere but on a content page, where tag selects lose `h1`,
 * rich text gets `noH1`, and repeater children get the same treatment.
 */
export function fieldForPageType<T extends FieldDefinition>(field: T, pageType: string | null | undefined): T {
  if (!NO_H1_PAGE_TYPES.has((pageType || '').toUpperCase())) return field;
  let next: T = field;
  if (field.type === 'select' && isTagSelectKey(field.key) && field.options?.some((o) => o.value === 'h1')) {
    next = {
      ...next,
      options: field.options.filter((o) => o.value !== 'h1'),
      ...(field.defaultValue === 'h1' ? { defaultValue: 'h2' } : {}),
    };
  }
  if (field.type === 'richtext' && !field.noH1) next = { ...next, noH1: true };
  if (field.fields && field.fields.length > 0) {
    const children = field.fields.map((child) => fieldForPageType(child, pageType));
    if (children.some((child, i) => child !== field.fields![i])) next = { ...next, fields: children };
  }
  return next;
}

export interface InspectorFieldSplit {
  settingsFields: FieldDefinition[];
  contentFields: FieldDefinition[];
}

/**
 * Split a schema into the Settings and Content tab fields (by
 * `translatable`) and drop the fields hidden for this page type / settings.
 */
export function visibleInspectorFields(
  schema: Pick<SectionSchema, 'schema' | 'translatable'>,
  settings: Record<string, unknown> | null | undefined,
  pageType: string | null | undefined,
): InspectorFieldSplit {
  const translatable = new Set(schema.translatable);
  const visible = schema.schema
    .filter((f) => isFieldVisible(f, settings, pageType))
    .map((f) => fieldForPageType(f, pageType));
  return {
    settingsFields: visible.filter((f) => !translatable.has(f.key)),
    contentFields: visible.filter((f) => translatable.has(f.key)),
  };
}

const DYNAMIC_SOURCE_KEYS = ['content_source', 'image_source'] as const;

/**
 * The dynamic source a section uses on this page type, or null when it is
 * static (missing / 'static' / not a product page type). Drives the
 * "content comes from the product" note in the Content tab.
 */
export function activeDynamicSource(
  schema: Pick<SectionSchema, 'schema'>,
  settings: Record<string, unknown> | null | undefined,
  pageType: string | null | undefined,
): { key: (typeof DYNAMIC_SOURCE_KEYS)[number]; value: string } | null {
  for (const key of DYNAMIC_SOURCE_KEYS) {
    const field = schema.schema.find((f) => f.key === key);
    if (!field || !isFieldVisible(field, settings, pageType)) continue;
    const value = settings?.[key];
    if (typeof value === 'string' && value && value !== 'static' && field.options?.some((o) => o.value === value)) {
      return { key, value };
    }
  }
  return null;
}
