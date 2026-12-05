'use client';

/**
 * Module-level registries of the media library dialog (M179).
 *
 * - Opener registry: the layout mounts one `MediaLibraryHost`; `pickMedia`
 *   reaches it from anywhere (the callers are not React children of the host).
 * - Scope registry: an open product form registers its product id and a
 *   function that returns the images it holds right now (saved or not), so the
 *   dialog can show "This product" without a server request.
 *
 * Promise contract of `openMediaLibrary`: the promise always settles. It
 * resolves `[]` when the dialog is dismissed, on a route change, when the
 * host unmounts, and at once for a second call while one is pending.
 */
import { useEffect, useRef } from 'react';
import type { LibraryItem, MediaTab } from '@/lib/mediaLibrary';
import type { MediaPickContext, PickedMedia } from './MediaPicker';

export interface MediaScope {
  /** Saved product id; undefined on a product that is not created yet. */
  productId?: string;
  /** Images of the form state at the moment the dialog opens. */
  getLocalItems: () => LibraryItem[];
}

export interface MediaLibraryRequest {
  id: number;
  multiple: boolean;
  /** Most items of one pick (multiple only); undefined = no cap. */
  max?: number;
  /** Folder the upload tab writes to. */
  folder: string;
  defaultTab?: MediaTab;
  context: MediaPickContext;
  /** Scope of the open product form, when one is registered. */
  scope: MediaScope | null;
  /** Element that had the focus when the dialog was asked for. */
  trigger: HTMLElement | null;
}

export interface OpenMediaLibraryOptions {
  multiple?: boolean;
  max?: number;
  folder: string;
  defaultTab?: MediaTab;
  context?: MediaPickContext;
}

type HostListener = (request: MediaLibraryRequest | null) => void;

let hostListener: HostListener | null = null;
let pending: { request: MediaLibraryRequest; resolve: (items: PickedMedia[]) => void } | null = null;
let requestCounter = 0;
const scopes: MediaScope[] = [];

/** True when a layout has mounted the dialog host. */
export function hasMediaLibraryHost(): boolean {
  return hostListener !== null;
}

/** The scope of the innermost open product form, or null. */
export function currentMediaScope(): MediaScope | null {
  return scopes[scopes.length - 1] ?? null;
}

/**
 * Settle the pending pick with `items` and close the dialog. Safe to call
 * when nothing is pending. `requestId` guards against a late call that
 * belongs to an older dialog.
 */
export function settleMediaLibrary(items: PickedMedia[], requestId?: number): void {
  if (!pending) return;
  if (requestId !== undefined && pending.request.id !== requestId) return;
  const { resolve } = pending;
  pending = null;
  hostListener?.(null);
  resolve(items);
}

/** Called by the host on mount; returns its unregister function. */
export function registerMediaLibraryHost(listener: HostListener): () => void {
  hostListener = listener;
  return () => {
    if (hostListener !== listener) return;
    // The host goes away: a pending pick must not hang.
    settleMediaLibrary([]);
    hostListener = null;
  };
}

/** Open the dialog. Resolves with the picked items in click order, or `[]`. */
export function openMediaLibrary(options: OpenMediaLibraryOptions): Promise<PickedMedia[]> {
  if (!hostListener || pending) return Promise.resolve([]);
  const active = typeof document === 'undefined' ? null : document.activeElement;
  const context = options.context ?? {};
  const scope = currentMediaScope();
  const request: MediaLibraryRequest = {
    id: (requestCounter += 1),
    multiple: options.multiple === true,
    max: options.multiple && typeof options.max === 'number' && options.max > 0 ? Math.floor(options.max) : undefined,
    folder: options.folder,
    defaultTab: options.defaultTab,
    context,
    // A caller that names another product than the open form gets no form scope.
    scope: scope && (!context.productId || !scope.productId || context.productId === scope.productId) ? scope : null,
    trigger: active instanceof HTMLElement ? active : null,
  };
  return new Promise<PickedMedia[]>((resolve) => {
    pending = { request, resolve };
    hostListener!(request);
  });
}

/**
 * Register the open product form as the scope of the dialog. The function is
 * read through a ref, so it always sees the current form state.
 */
export function useMediaScope(scope: MediaScope): void {
  const latest = useRef(scope);
  useEffect(() => {
    latest.current = scope;
  });
  const productId = scope.productId;
  useEffect(() => {
    const entry: MediaScope = {
      productId,
      getLocalItems: () => latest.current.getLocalItems(),
    };
    scopes.push(entry);
    return () => {
      const at = scopes.indexOf(entry);
      if (at >= 0) scopes.splice(at, 1);
    };
  }, [productId]);
}
