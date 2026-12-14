'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Pencil, Plus, RotateCw, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useApiError } from '@/lib/useApiError';
import { cn } from '@/lib/utils';
import {
  INTERNAL_NOTE_MAX,
  internalNoteChanged,
  internalNoteErrorKey,
  internalNotePayload,
  readInternalNote,
  rowHasInternalNote,
  type InternalNoteState,
} from '@/lib/orderInternalNote';

interface OrderInternalNoteProps {
  /** Order detail payload (reads id + the three internal_note fields). */
  order: { id: string; internal_note?: string | null; internal_note_updated_at?: string | null; internal_note_updated_by?: string | null };
  token: string | null | undefined;
  /** Editing is off on a soft-deleted order (the API answers ORDER_DELETED). */
  readOnly?: boolean;
  /** Reload the whole order (used by the conflict message's Reload action). */
  onReload?: () => void;
  className?: string;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Internal staff note pinned at the top of the order page (M187): a big amber
 * banner so whoever packs the order reads it at once (e.g. the weight).
 * Staff only; the customer never sees it. Saves with PUT
 * /orders/:id/internal-note and updates local state without a page reload.
 */
export function OrderInternalNote({ order, token, readOnly, onReload, className }: OrderInternalNoteProps) {
  const t = useTranslations('creator.orderDetail.internalNote');
  const format = useFormatter();
  const describeError = useApiError();
  const [state, setState] = useState<InternalNoteState>(() => readInternalNote(order));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);

  // A reloaded order (other actions on the page) replaces the local copy,
  // unless the user is typing. A reload that arrives while editing is
  // applied once the editor closes (Cancel), so the next save does not send
  // a stale stamp. syncedKey remembers the last order copy applied, so
  // closing the editor after a successful save keeps the saved value.
  const loadedKey = `${order.id}|${order.internal_note ?? ''}|${order.internal_note_updated_at ?? ''}`;
  const syncedKey = useRef(loadedKey);
  useEffect(() => {
    if (editing || syncedKey.current === loadedKey) return;
    syncedKey.current = loadedKey;
    setState(readInternalNote(order));
    setConflict(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKey, editing]);

  const startEdit = () => {
    setDraft(state.internal_note ?? '');
    setError('');
    setConflict(false);
    setEditing(true);
  };

  const cancel = () => {
    if (busy) return;
    setEditing(false);
    setError('');
  };

  const save = async () => {
    if (!token || busy) return;
    if (!internalNoteChanged(draft, state.internal_note)) {
      setEditing(false);
      return;
    }
    setBusy(true);
    setError('');
    setConflict(false);
    try {
      const res = await api<Partial<InternalNoteState>>(`/orders/${order.id}/internal-note`, {
        method: 'PUT',
        token,
        body: JSON.stringify(internalNotePayload(draft, state.internal_note_updated_at)),
      });
      setState(readInternalNote(res));
      // The server answer is newer than the loaded order copy: do not let
      // the sync effect replace it when the editor closes.
      syncedKey.current = loadedKey;
      setEditing(false);
    } catch (err) {
      const key = internalNoteErrorKey(err);
      if (key === 'errorChanged') setConflict(true);
      setError(key ? t(key) : describeError(err) || t('failed'));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  };

  const formatWhen = (iso: string | null): string | null => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const now = new Date();
    return Math.abs(now.getTime() - d.getTime()) < WEEK_MS
      ? format.relativeTime(d, now)
      : format.dateTime(d, { dateStyle: 'medium', timeStyle: 'short' });
  };

  if (editing) {
    return (
      <div className={cn('rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3 text-amber-950', className)}>
        <label htmlFor={`internal-note-${order.id}`} className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
          <StickyNote aria-hidden className="size-4" />
          {t('title')}
        </label>
        <Textarea
          id={`internal-note-${order.id}`}
          autoFocus
          rows={4}
          maxLength={INTERNAL_NOTE_MAX}
          value={draft}
          dir="auto"
          placeholder={t('placeholder')}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={busy}
          className="bg-white text-base"
        />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900/80">
          <span>{t('hint')}</span>
          <span className="tabular-nums" dir="ltr">
            {t('counter', { count: draft.length, max: INTERNAL_NOTE_MAX })}
          </span>
        </div>
        {error && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>{error}</span>
            {conflict && onReload && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setEditing(false);
                  setError('');
                  onReload();
                }}
              >
                <RotateCw aria-hidden className="size-3.5" />
                {t('reload')}
              </Button>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => void save()} disabled={busy || !token}>
            {busy ? t('saving') : t('save')}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={cancel} disabled={busy}>
            {t('cancel')}
          </Button>
          <span className="hidden text-xs text-amber-900/70 sm:inline">{t('shortcut')}</span>
        </div>
      </div>
    );
  }

  if (!state.internal_note) {
    if (readOnly) return null;
    return (
      <button
        type="button"
        onClick={startEdit}
        disabled={!token}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md border border-dashed border-amber-400 px-3 py-1.5 text-sm font-medium text-amber-800 transition hover:bg-amber-50 disabled:opacity-50',
          className,
        )}
      >
        <Plus aria-hidden className="size-4" />
        {t('add')}
      </button>
    );
  }

  const when = formatWhen(state.internal_note_updated_at);
  const meta = state.internal_note_updated_by
    ? t('updatedBy', { name: state.internal_note_updated_by, date: when ?? '—' })
    : when
      ? t('updatedAt', { date: when })
      : null;

  return (
    <section
      aria-label={t('title')}
      className={cn('flex items-start gap-3 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm', className)}
    >
      <StickyNote aria-hidden className="mt-1 size-6 shrink-0 text-amber-700" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">{t('title')}</p>
        <p className="whitespace-pre-wrap break-words text-lg font-semibold md:text-xl" dir="auto">
          {state.internal_note}
        </p>
        {meta && <p className="mt-1 text-xs text-amber-900/70">{meta}</p>}
      </div>
      {!readOnly && (
        <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 border-amber-300 bg-white text-xs" onClick={startEdit} disabled={!token}>
          <Pencil aria-hidden className="size-3.5" />
          {t('edit')}
        </Button>
      )}
    </section>
  );
}

/** Small StickyNote marker for order list rows that carry an internal note. */
export function InternalNoteIcon({ row }: { row: { has_internal_note?: boolean | null; internal_note?: string | null } }) {
  const t = useTranslations('creator.orderDetail.internalNote');
  if (!rowHasInternalNote(row)) return null;
  return (
    <span title={t('listIcon')} className="inline-flex text-amber-600">
      <StickyNote aria-hidden className="size-3.5" />
      <span className="sr-only">{t('listIcon')}</span>
    </span>
  );
}
