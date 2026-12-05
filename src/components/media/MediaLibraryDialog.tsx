'use client';

/**
 * Media library dialog (M179): "This product" (images of the open product
 * form), "All media" (the store's listing, `GET /media`) and "Upload new".
 *
 * Single-select callers: one click on a tile picks it and closes. Multi-select
 * callers: a click toggles, the bar shows the count and "Insert". Every way
 * out goes through `settleMediaLibrary`, so the caller's promise always
 * settles (see mediaLibraryStore.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ImageIcon, Search, TriangleAlert, X } from 'lucide-react';
import { ACCESS_TOKEN_KEY, API_URL, authFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { mediaOwnOrigins, setMediaLibraryOff } from '@/lib/mediaLibraryConfig';
import {
  LIST_PAGE_SIZE, buildListQuery, isLibraryOffResponse, isLowRes, mergeItems, normalizeSearch, parseListResponse,
  resolveInitialTab, selectionFull, selectionReducer, toPicked, uploadKeyOf, uploadOutcome,
  type LibraryItem, type MediaSort, type MediaSourceFilter, type MediaTab,
} from '@/lib/mediaLibrary';
import { MediaGrid, MediaGridSkeleton } from './MediaGrid';
import {
  MEDIA_ERROR_GIF, MEDIA_ERROR_TOO_LARGE, MEDIA_ERROR_TYPE, uploadMedia, type MediaUploadError,
} from './MediaPicker';
import { MediaUploadTab, type UploadFileError } from './MediaUploadTab';
import { settleMediaLibrary, type MediaLibraryRequest } from './mediaLibraryStore';

const SEARCH_DEBOUNCE_MS = 300;
const SOURCES: MediaSourceFilter[] = ['all', 'products', 'content', 'imports', 'store'];
/** The caller whose own images cannot be added twice. */
const GALLERY_SOURCE = 'product-gallery';

const SELECT_CLASS = 'h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface ListState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: LibraryItem[];
  nextCursor: string | null;
  loadingMore: boolean;
  /** "Load more" failed; the loaded pages stay. */
  moreFailed: boolean;
}

const EMPTY_LIST: ListState = { status: 'idle', items: [], nextCursor: null, loadingMore: false, moreFailed: false };

function readToken(): string | null {
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** The listing refused: the library is off for this account. */
class MediaLibraryOffError extends Error {}

/**
 * One page of `GET /media`; throws on any answer that is not a 2xx
 * (`MediaLibraryOffError` when the API says the library is off).
 */
async function fetchPage(query: string): Promise<{ items: LibraryItem[]; nextCursor: string | null }> {
  const token = readToken();
  if (!token) throw new Error('no session');
  const res = await authFetch(`${API_URL}/media?${query}`, token);
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    if (isLibraryOffResponse(res.status, json)) throw new MediaLibraryOffError(`media list ${res.status}`);
    throw new Error(`media list ${res.status}`);
  }
  return parseListResponse(json, mediaOwnOrigins());
}

function EmptyState({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-3 px-4 py-10 text-center">
      <ImageIcon className="size-8 text-muted-foreground/60" aria-hidden="true" />
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

export function MediaLibraryDialogBody({ request }: { request: MediaLibraryRequest }) {
  const t = useTranslations('media');
  const tComp = useTranslations('components');
  const tErr = useTranslations('errors');
  const { multiple, max, folder, scope } = request;
  const selectionOptions = useMemo(() => ({ multiple, max }), [multiple, max]);
  const fromGallery = request.context.source === GALLERY_SOURCE;

  // Images of the open product form, read once when the dialog opens.
  const [localItems] = useState<LibraryItem[]>(() => {
    try {
      return scope?.getLocalItems() ?? [];
    } catch {
      return [];
    }
  });
  const hasScope = scope !== null;

  const [tab, setTab] = useState<MediaTab>(() =>
    resolveInitialTab(request.defaultTab, { hasScope, localCount: localItems.length, allCount: null }),
  );
  // Once the user chooses a tab, the dialog never moves them again.
  const tabTouched = useRef(false);
  // The listing is asked for when "All media" is first shown.
  const [listWanted, setListWanted] = useState(tab === 'all');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [source, setSource] = useState<MediaSourceFilter>('all');
  const [sort, setSort] = useState<MediaSort>('newest');
  const [reload, setReload] = useState(0);
  const [list, setList] = useState<ListState>(EMPTY_LIST);
  const listSeq = useRef(0);

  const [selected, setSelectedState] = useState<string[]>([]);
  // The selection as it is NOW, for code that runs after an await (an upload
  // that ends while the user kept clicking tiles). Written with the state.
  const selectedRef = useRef<string[]>([]);
  const setSelected = useCallback((next: string[]) => {
    selectedRef.current = next;
    setSelectedState(next);
  }, []);
  const [sessionUploads, setSessionUploads] = useState<LibraryItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<UploadFileError[]>([]);
  const [uploadSummary, setUploadSummary] = useState<{ done: number; total: number } | null>(null);
  const [maxNotice, setMaxNotice] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  // Every item the dialog has shown, by key (a selection can span tabs and searches).
  const known = useRef<Map<string, LibraryItem> | null>(null);
  if (known.current === null) known.current = new Map(localItems.map((item) => [item.key, item]));
  const knownItems = known.current;
  /** Keep what is known of an item and fill in the facts a newer copy brings. */
  const remember = useCallback(
    (items: readonly LibraryItem[]) => {
      for (const item of items) {
        const found = knownItems.get(item.key);
        knownItems.set(item.key, found ? mergeItems([found], [item])[0]! : item);
      }
    },
    [knownItems],
  );

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const finish = useCallback(
    (keys: readonly string[]) => {
      const capped = multiple ? (max ? keys.slice(0, max) : keys) : keys.slice(0, 1);
      const items = capped.flatMap((key) => {
        const item = knownItems.get(key);
        return item ? [toPicked(item)] : [];
      });
      settleMediaLibrary(items, request.id);
    },
    [multiple, max, request.id, knownItems],
  );
  const cancel = useCallback(() => settleMediaLibrary([], request.id), [request.id]);
  /**
   * The switch was turned off since the config was read: a retry can only
   * fail again, so the dialog closes with an empty pick, and the controls
   * that open the library hide themselves (`useMediaLibraryEnabled`).
   */
  const closeAsOff = useCallback(() => {
    setMediaLibraryOff();
    settleMediaLibrary([], request.id);
  }, [request.id]);

  // ── Listing ───────────────────────────────────────────────────────────────

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(normalizeSearch(search)), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [search]);

  const filtered = debouncedSearch !== '' || source !== 'all';

  useEffect(() => {
    if (!listWanted) return;
    const seq = (listSeq.current += 1);
    setList((prev) => ({ ...prev, status: 'loading', loadingMore: false, moreFailed: false }));
    fetchPage(buildListQuery({ q: debouncedSearch, source, sort, limit: LIST_PAGE_SIZE }))
      .then((page) => {
        if (!alive.current || seq !== listSeq.current) return;
        remember(page.items);
        setList({ status: 'ready', items: page.items, nextCursor: page.nextCursor, loadingMore: false, moreFailed: false });
        setAnnouncement(t('resultCount', { count: page.items.length }));
        // A store with nothing to pick from opens on the next non-empty tab.
        if (!tabTouched.current && !filtered && page.items.length === 0) {
          setTab((current) =>
            current === 'all'
              ? resolveInitialTab('all', { hasScope, localCount: localItems.length, allCount: 0 })
              : current,
          );
        }
      })
      .catch((error: unknown) => {
        if (!alive.current || seq !== listSeq.current) return;
        if (error instanceof MediaLibraryOffError) {
          closeAsOff();
          return;
        }
        setList({ status: 'error', items: [], nextCursor: null, loadingMore: false, moreFailed: false });
      });
    // `filtered` and the tab facts are read at answer time on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listWanted, debouncedSearch, source, sort, reload]);

  const loadMore = () => {
    if (list.status !== 'ready' || !list.nextCursor || list.loadingMore) return;
    const seq = listSeq.current;
    const cursor = list.nextCursor;
    setList((prev) => ({ ...prev, loadingMore: true, moreFailed: false }));
    fetchPage(buildListQuery({ q: debouncedSearch, source, sort, cursor, limit: LIST_PAGE_SIZE }))
      .then((page) => {
        if (!alive.current || seq !== listSeq.current) return;
        remember(page.items);
        // `list` is the state this request started from: the sequence check
        // above means no other listing answer came in between.
        const items = mergeItems(list.items, page.items);
        setList({ status: 'ready', items, nextCursor: page.nextCursor, loadingMore: false, moreFailed: false });
        setAnnouncement(t('resultCount', { count: items.length }));
      })
      .catch((error: unknown) => {
        if (!alive.current || seq !== listSeq.current) return;
        if (error instanceof MediaLibraryOffError) {
          closeAsOff();
          return;
        }
        setList((prev) => ({ ...prev, loadingMore: false, moreFailed: true }));
      });
  };

  // ── Selection ─────────────────────────────────────────────────────────────

  const localKeys = useMemo(() => new Set(localItems.map((i) => i.key)), [localItems]);
  // The gallery caller cannot add an image it already has.
  const disabledKeys = useMemo(
    () => new Set(fromGallery ? localItems.filter((i) => i.origins?.includes('gallery')).map((i) => i.key) : []),
    [fromGallery, localItems],
  );

  const toggle = (item: LibraryItem) => {
    if (disabledKeys.has(item.key)) return;
    remember([item]);
    if (!multiple) {
      finish([item.key]);
      return;
    }
    const current = selectedRef.current;
    const blocked = !current.includes(item.key) && selectionFull(current, selectionOptions);
    setMaxNotice(blocked);
    if (blocked) {
      setAnnouncement(t('maxReached', { max: max ?? 0 }));
      return;
    }
    const next = selectionReducer(current, { type: 'toggle', key: item.key }, selectionOptions);
    setSelected(next);
    setAnnouncement(t('selectedCount', { count: next.length }));
  };

  /** Enter: the current selection, or the focused tile when nothing is selected. */
  const confirm = (item: LibraryItem) => {
    if (disabledKeys.has(item.key)) return;
    remember([item]);
    if (!multiple || selected.length === 0) finish([item.key]);
    else finish(selected);
  };

  // ── Upload ────────────────────────────────────────────────────────────────

  const describeUploadError = useCallback(
    (error: MediaUploadError): string => {
      const name = error.fileName;
      if (error.code === MEDIA_ERROR_TYPE) return tComp('rteNoticeImageType', { name });
      if (error.code === MEDIA_ERROR_GIF) return tComp('rteNoticeImageGif', { name });
      if (error.code === MEDIA_ERROR_TOO_LARGE) return tComp('rteNoticeImageTooLarge', { name, max: error.maxMb ?? 0 });
      const failed = t('upload.failedFile', { name });
      if (error.code === 'UPLOAD_FILE_TOO_LARGE' && error.maxMb) return `${failed} ${tErr('UPLOAD_FILE_TOO_LARGE_MAX', { max: error.maxMb })}`;
      if (error.code && tErr.has(error.code)) return `${failed} ${tErr(error.code)}`;
      return failed;
    },
    [t, tComp, tErr],
  );

  const handleFiles = async (incoming: File[]) => {
    if (uploading || incoming.length === 0) return;
    // Single pick: one file. Multiple: no more than the selection can still take.
    const room = multiple ? (max ? Math.max(0, max - selectedRef.current.length) : incoming.length) : 1;
    if (room === 0) {
      setMaxNotice(true);
      setAnnouncement(t('maxReached', { max: max ?? 0 }));
      return;
    }
    const files = incoming.slice(0, room);
    setUploading(true);
    setUploadErrors([]);
    setUploadSummary(null);
    const failures: MediaUploadError[] = [];
    let stored: Awaited<ReturnType<typeof uploadMedia>> = [];
    try {
      stored = await uploadMedia(files, folder, { onError: (error) => failures.push(error) });
    } catch {
      stored = [];
    }
    if (!alive.current) return;
    setUploading(false);
    const items: LibraryItem[] = stored.map((file) => {
      const key = uploadKeyOf(file.url, mediaOwnOrigins()) ?? file.url;
      return { key, url: file.url, width: file.width, height: file.height, name: file.name, folder };
    });
    remember(items);
    const keys = items.map((i) => i.key);
    // Decided from the selection as it is now: tiles stay clickable while
    // files upload, so the list this upload started with may be out of date.
    const outcome = uploadOutcome(selectedRef.current, keys, failures.length, selectionOptions);
    if (outcome.kind === 'finish') {
      finish(outcome.keys);
      return;
    }
    if (items.length > 0) {
      setSessionUploads((prev) => mergeItems(items, prev));
      setSelected(outcome.selected);
      setAnnouncement(t('selectedCount', { count: outcome.selected.length }));
    }
    setUploadErrors(failures.map((error) => ({ fileName: error.fileName, message: describeUploadError(error) })));
    setUploadSummary(failures.length > 0 && files.length > 1 ? { done: items.length, total: files.length } : null);
  };

  const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');

  // ── Tabs ──────────────────────────────────────────────────────────────────

  const showTab = (next: MediaTab) => {
    tabTouched.current = true;
    setTab(next);
    if (next === 'all') setListWanted(true);
  };

  // Form-state items carry no size or name; the listing fills them in when it has the file.
  const productItems = useMemo(
    () => mergeItems(localItems, list.items.filter((i) => localKeys.has(i.key))),
    [localItems, list.items, localKeys],
  );
  const allItems = useMemo(() => mergeItems(sessionUploads, list.items), [sessionUploads, list.items]);

  const lowRes = fromGallery && selected.some((key) => {
    const item = knownItems.get(key);
    return item ? isLowRes(item) : false;
  });

  const clearSearch = () => {
    setSearch('');
    setDebouncedSearch('');
    setSource('all');
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        const files = Array.from(event.dataTransfer.files ?? []);
        tabTouched.current = true;
        setTab('upload');
        void handleFiles(files);
      }}
    >
      <DialogHeader className="px-4 pt-4 pb-3 pe-12">
        <DialogTitle>{t('title')}</DialogTitle>
      </DialogHeader>

      <Tabs value={tab} onValueChange={(value) => showTab(value as MediaTab)} className="min-h-0 flex-1 gap-0">
        <div className="border-b px-4 pb-3">
          <TabsList className="w-full sm:w-fit">
            {hasScope && <TabsTrigger value="product" className="px-3">{t('tabs.product')}</TabsTrigger>}
            <TabsTrigger value="all" className="px-3">{t('tabs.all')}</TabsTrigger>
            <TabsTrigger value="upload" className="px-3">{t('tabs.upload')}</TabsTrigger>
          </TabsList>
        </div>

        {hasScope && (
          <TabsContent value="product" className="min-h-0 overflow-y-auto p-4">
            {productItems.length === 0 ? (
              <EmptyState text={scope?.productId ? t('empty.product') : t('empty.productNew')}>
                <Button type="button" variant="outline" onClick={() => showTab('upload')}>{t('tabs.upload')}</Button>
              </EmptyState>
            ) : (
              <MediaGrid
                items={productItems}
                selected={selected}
                multiple={multiple}
                disabledKeys={disabledKeys}
                onToggle={toggle}
                onConfirm={confirm}
              />
            )}
          </TabsContent>
        )}

        <TabsContent value="all" className="flex min-h-0 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <div className="relative min-w-40 flex-1">
              <Search className="pointer-events-none absolute top-1/2 inset-s-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="text"
                inputMode="search"
                value={search}
                maxLength={80}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('search.placeholder')}
                aria-label={t('search.placeholder')}
                className="ps-8 pe-8"
              />
              {search !== '' && (
                <button
                  type="button"
                  onClick={() => { setSearch(''); setDebouncedSearch(''); }}
                  aria-label={t('search.clear')}
                  title={t('search.clear')}
                  className="absolute top-1/2 inset-e-1.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <select
              className={SELECT_CLASS}
              value={source}
              aria-label={t('source.label')}
              title={t('source.label')}
              onChange={(event) => setSource(event.target.value as MediaSourceFilter)}
            >
              {SOURCES.map((value) => (
                <option key={value} value={value}>{t(`source.${value}`)}</option>
              ))}
            </select>
            <select
              className={SELECT_CLASS}
              value={sort}
              aria-label={t('sort.label')}
              title={t('sort.label')}
              onChange={(event) => setSort(event.target.value as MediaSort)}
            >
              <option value="newest">{t('sort.newest')}</option>
              <option value="oldest">{t('sort.oldest')}</option>
            </select>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4" aria-busy={list.status === 'loading'}>
            {list.status === 'error' ? (
              <EmptyState text={t('error.load')}>
                <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>{t('error.retry')}</Button>
              </EmptyState>
            ) : (list.status === 'loading' || list.status === 'idle') && allItems.length === 0 ? (
              <MediaGridSkeleton />
            ) : allItems.length === 0 ? (
              filtered ? (
                <EmptyState text={t('empty.search')}>
                  <Button type="button" variant="outline" onClick={clearSearch}>{t('search.clear')}</Button>
                </EmptyState>
              ) : (
                <EmptyState text={t('empty.all')}>
                  <Button type="button" variant="outline" onClick={() => showTab('upload')}>{t('tabs.upload')}</Button>
                </EmptyState>
              )
            ) : (
              <div className={list.status === 'loading' ? 'opacity-60 transition-opacity' : undefined}>
                <MediaGrid
                  items={allItems}
                  selected={selected}
                  multiple={multiple}
                  productKeys={localKeys}
                  disabledKeys={disabledKeys}
                  onToggle={toggle}
                  onConfirm={confirm}
                />
                {list.moreFailed && (
                  <p role="alert" className="mt-3 text-center text-xs text-red-700">{t('error.load')}</p>
                )}
                {list.nextCursor && (
                  <div className="mt-4 flex justify-center">
                    <Button type="button" variant="outline" onClick={loadMore} disabled={list.loadingMore || list.status === 'loading'}>
                      {list.moreFailed ? t('error.retry') : t('loadMore')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="upload" className="min-h-0 overflow-y-auto p-4">
          <MediaUploadTab
            folder={folder}
            multiple={multiple}
            uploading={uploading}
            errors={uploadErrors}
            summary={uploadSummary}
            onFiles={(files) => void handleFiles(files)}
          />
        </TabsContent>
      </Tabs>

      {/* Selection bar: last row of the dialog, so it stays in view on a phone. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-muted/50 px-4 py-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          {multiple && <p className="text-sm font-medium">{t('selectedCount', { count: selected.length })}</p>}
          {lowRes && (
            <p className="flex items-start gap-1 text-xs text-amber-700">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {t('warn.lowRes')}
            </p>
          )}
          {maxNotice && <p className="text-xs text-amber-700">{t('maxReached', { max: max ?? 0 })}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={cancel}>{t('cancel')}</Button>
          {multiple && (
            <Button type="button" disabled={selected.length === 0 || uploading} onClick={() => finish(selected)}>
              {selected.length > 0 ? t('insertCount', { count: selected.length }) : t('insert')}
            </Button>
          )}
        </div>
      </div>

      <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    </div>
  );
}
