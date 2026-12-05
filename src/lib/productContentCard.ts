// State of the "Page content" card on the product form (M180): one product
// can own one content page built in the page builder. Pure (no imports) so
// the node test runner can load it. API calls: productContent.api.ts.

/** The content page of a product, as the status read returns it. */
export interface ProductContentPageSummary {
  id: string;
  /** PUBLISHED = a published version is live on the storefront. */
  status: 'DRAFT' | 'PUBLISHED';
  published_at: string | null;
  /** Draft sections, hidden ones included. */
  section_count: number;
}

/** `GET /v2/pages/mine/product-content?product_id=`. */
export interface ProductContentStatus {
  /** The store app `product_content` is available and switched on. */
  app_enabled: boolean;
  /** The store has a published product template (content renders inside it). */
  template_published: boolean;
  page: ProductContentPageSummary | null;
}

function plainObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A page summary, or null when the value is not one. */
export function normalizeContentPage(value: unknown): ProductContentPageSummary | null {
  const raw = plainObject(value);
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const count = Number(raw.section_count);
  return {
    id: raw.id,
    status: raw.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    published_at: typeof raw.published_at === 'string' && raw.published_at ? raw.published_at : null,
    section_count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
  };
}

/**
 * The status answer, or null when it is not one. A malformed answer must
 * read as a failed request, never as "this product has no content".
 */
export function normalizeContentStatus(value: unknown): ProductContentStatus | null {
  const raw = plainObject(value);
  if (!raw || typeof raw.app_enabled !== 'boolean' || typeof raw.template_published !== 'boolean') return null;
  if (raw.page === null || raw.page === undefined) {
    return { app_enabled: raw.app_enabled, template_published: raw.template_published, page: null };
  }
  const page = normalizeContentPage(raw.page);
  if (!page) return null;
  return { app_enabled: raw.app_enabled, template_published: raw.template_published, page };
}

export type ContentCardKind =
  /** Nothing is rendered (app off and no content; not a creator's own product). */
  | 'hidden'
  /** New product, not saved yet: the card explains that content comes after the first save. */
  | 'create'
  | 'loading'
  /** The status could not be read. Shown with a retry, never as "no content". */
  | 'error'
  /** The app is off but content exists: it can only be taken down or deleted. */
  | 'app-off'
  /** No content page yet. */
  | 'none'
  /** Content exists and is not on the storefront. */
  | 'draft'
  /** A published version is live. */
  | 'published';

export interface ContentCardState {
  kind: ContentCardKind;
  page: ProductContentPageSummary | null;
  /**
   * The store has no published product template, so content cannot show on
   * the storefront yet (app on only). The card adds a hint with a link.
   */
  needsTemplate: boolean;
  actions: {
    /** Open the builder (find-or-create the page first). */
    open: boolean;
    /** Take the published content off the storefront; the draft is kept. */
    unpublish: boolean;
    /** Delete the content page with its sections and versions. */
    remove: boolean;
  };
}

export interface ContentCardInput {
  mode: 'create' | 'edit';
  /**
   * The app state the dashboard already knows from the store-apps list
   * (false while that list is loading). Used only until the status answer
   * arrives, which is authoritative.
   */
  appEnabledHint: boolean;
  loading: boolean;
  /** The last status read failed. */
  failed: boolean;
  status: ProductContentStatus | null;
}

const NO_ACTIONS = { open: false, unpublish: false, remove: false } as const;

function quiet(kind: ContentCardKind): ContentCardState {
  return { kind, page: null, needsTemplate: false, actions: { ...NO_ACTIONS } };
}

/**
 * One state for every combination of inputs.
 * - A store with the app off sees nothing (no skeleton, no error box) unless
 *   the product already has content, which must stay removable.
 * - A failed read is an error only where the card would be visible (app on);
 *   it never turns into "no content".
 */
export function contentCardState(input: ContentCardInput): ContentCardState {
  if (input.mode === 'create') return quiet(input.appEnabledHint ? 'create' : 'hidden');
  const status = input.status;
  if (!status) {
    if (!input.appEnabledHint) return quiet('hidden');
    if (input.loading) return quiet('loading');
    return quiet(input.failed ? 'error' : 'loading');
  }
  const page = status.page;
  const live = page?.status === 'PUBLISHED';
  if (!status.app_enabled) {
    if (!page) return quiet('hidden');
    return { kind: 'app-off', page, needsTemplate: false, actions: { open: false, unpublish: live, remove: true } };
  }
  const needsTemplate = !status.template_published;
  if (!page) return { kind: 'none', page: null, needsTemplate, actions: { open: true, unpublish: false, remove: false } };
  return {
    kind: live ? 'published' : 'draft',
    page,
    needsTemplate,
    actions: { open: true, unpublish: live, remove: true },
  };
}

/** Whether the card (and the header shortcut to it) is on screen. */
export function contentCardVisible(state: Pick<ContentCardState, 'kind'>): boolean {
  return state.kind !== 'hidden';
}

/** The result line of the card's last action, kept per product. */
export interface ContentCardMessage {
  /** The product the message belongs to ('' = none). */
  key: string;
  error: string;
  notice: string;
}

export const NO_CONTENT_MESSAGE: ContentCardMessage = { key: '', error: '', notice: '' };

/** The message of `productKey`; another product never shows this one's. */
export function contentMessageFor(message: ContentCardMessage, productKey: string): { error: string; notice: string } {
  return message.key === productKey ? { error: message.error, notice: message.notice } : { error: '', notice: '' };
}

/**
 * Whether the card is rendered. A hidden state still renders while the last
 * action has a result to show: the answer "the app was switched off" or
 * "the content was deleted" is exactly what turns the state to hidden, and
 * it must not disappear together with the card.
 */
export function contentCardShown(
  state: Pick<ContentCardState, 'kind'>,
  message: { error: string; notice: string },
): boolean {
  return contentCardVisible(state) || message.error !== '' || message.notice !== '';
}

/**
 * A failed unpublish / delete whose reason is that the content page no
 * longer exists (deleted in another tab, or together with its product).
 * The card then reads the status again instead of keeping the stale page.
 */
export function contentPageGone(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: unknown; code?: unknown };
  return e.status === 404 || e.code === 'PAGE_NOT_FOUND';
}

/** The status after a successful unpublish (the answer of `POST /v2/pages/:id/unpublish`). */
export function statusAfterUnpublish(
  status: ProductContentStatus,
  page: ProductContentPageSummary | null,
): ProductContentStatus {
  if (!status.page) return status;
  return {
    ...status,
    page: page && page.id === status.page.id ? page : { ...status.page, status: 'DRAFT', published_at: null },
  };
}

/** The status after the content page was deleted. */
export function statusAfterDelete(status: ProductContentStatus): ProductContentStatus {
  return { ...status, page: null };
}
