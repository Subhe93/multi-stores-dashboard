// API calls of the product form's "Page content" card (M180). The store and
// the creator always come from the session; the product must be the caller's
// own (the API answers 404 PRODUCT_NOT_FOUND otherwise).

import { api } from '@/lib/api';
import {
  normalizeContentPage,
  normalizeContentStatus,
  type ProductContentPageSummary,
  type ProductContentStatus,
} from '@/lib/productContentCard';

const BASE = '/v2/pages';
const id = (value: string) => encodeURIComponent(value);

/** Whether the app is on, a template is published, and the product's content page (if any). Creates nothing. */
export async function getProductContentStatus(token: string, productId: string): Promise<ProductContentStatus> {
  const status = normalizeContentStatus(
    await api<unknown>(`${BASE}/mine/product-content?product_id=${id(productId)}`, { token }),
  );
  // An answer that is not a status is a failed read, never "no content".
  if (!status) throw new Error('Unexpected response');
  return status;
}

/** Finds or creates the product's content page and returns its id (needs the app on). */
export async function ensureProductContent(token: string, productId: string): Promise<string> {
  const page = await api<{ id?: unknown } | null>(`${BASE}/mine/product-content/ensure`, {
    method: 'POST',
    token,
    body: JSON.stringify({ product_id: productId }),
  });
  if (!page || typeof page.id !== 'string' || !page.id) throw new Error('Unexpected response');
  return page.id;
}

/** Takes the published content off the storefront. The draft and its versions are kept. */
export async function unpublishProductContent(token: string, pageId: string): Promise<ProductContentPageSummary | null> {
  return normalizeContentPage(
    await api<unknown>(`${BASE}/${id(pageId)}/unpublish`, { method: 'POST', token, body: JSON.stringify({}) }),
  );
}

/** Deletes the content page with its sections and versions. */
export async function deleteProductContent(token: string, pageId: string): Promise<void> {
  await api<unknown>(`${BASE}/${id(pageId)}`, { method: 'DELETE', token });
}
