'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { api } from '@/lib/api';
import { sanitizeStoreApps, setCachedStoreApps } from '@/lib/useStoreApps';
import { Skeleton } from '@/components/ui/skeleton';
import { useTransientFlag } from '@/lib/useTransientFlag';
import {
  indexErrorKind,
  indexPhase,
  isIndexSettled,
  isSearchLive,
  nextPollDelay,
  normalizeIndexStatus,
  normalizeSemanticStatus,
  semanticNeedsPoll,
  semanticPhase,
  smartSearchSettingsBody,
  type SemanticPhase,
  type SmartSearchSemanticStatus,
  type SmartSearchIndexPhase,
  type SmartSearchIndexStatus as IndexStatus,
} from '@/lib/smartSearch';
import { smartSearchApi } from './smartSearch.api';

interface SmartSearchIndexStatusProps {
  token: string;
  /** Current `settings` of the smart_search app (MyStoreAppView.settings). */
  settings: Record<string, unknown>;
}

const SEMANTIC_STYLES: Record<SemanticPhase, string> = {
  ready: 'text-emerald-700',
  building: 'text-sky-700',
  waiting: 'text-sky-700',
  failed: 'text-amber-700',
  unavailable: 'text-amber-700',
  off: 'text-muted-foreground',
  empty: 'text-muted-foreground',
};

const PHASE_STYLES: Record<SmartSearchIndexPhase, string> = {
  ready: 'text-emerald-700',
  building: 'text-sky-700',
  queued: 'text-sky-700',
  failed: 'text-amber-700',
  empty: 'text-muted-foreground',
};

function PhaseIcon({ phase }: { phase: SmartSearchIndexPhase }) {
  if (phase === 'ready') return <CheckCircle2 className="size-3.5 shrink-0" />;
  if (phase === 'building') return <Loader2 className="size-3.5 shrink-0 animate-spin" />;
  if (phase === 'failed') return <AlertTriangle className="size-3.5 shrink-0" />;
  return <Clock className="size-3.5 shrink-0" />;
}

/**
 * Index block of the smart_search app card (stage 1a): state of the store's
 * search index, number of search entries, time of the last build, and the
 * "Rebuild index" button. The worker builds in the background (a pass every
 * 30 seconds), so the block re-asks the status until the index is settled;
 * see nextPollDelay for the pace and the stop.
 */
export function SmartSearchIndexStatus({ token, settings }: SmartSearchIndexStatusProps) {
  const t = useTranslations('creator.smartSearch');
  const locale = useLocale();

  const [status, setStatus] = useState<IndexStatus | null>(null);
  const [semantic, setSemantic] = useState<SmartSearchSemanticStatus | null>(null);
  const [savingSemantic, setSavingSemantic] = useState(false);
  // The settings as the API last returned them. The prop is the snapshot of
  // the page load: after a save here it is out of date, and the API replaces
  // the whole settings object on every PUT.
  const [savedSettings, setSavedSettings] = useState<Record<string, unknown> | null>(null);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Polls done since the last load / rebuild / manual refresh.
  const [attempt, setAttempt] = useState(0);
  const [requested, flashRequested] = useTransientFlag(6000);

  const describe = useCallback((err: unknown) => t(`errors.${indexErrorKind(err)}`), [t]);

  const adopt = useCallback((raw: unknown): boolean => {
    const next = normalizeIndexStatus(raw);
    if (!next) return false;
    setStatus(next);
    setSemantic(normalizeSemanticStatus(raw));
    return true;
  }, []);

  // First load.
  useEffect(() => {
    let cancelled = false;
    smartSearchApi
      .status(token)
      .then((raw) => {
        if (cancelled) return;
        if (!adopt(raw)) setLoadError(t('errors.generic'));
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(describe(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per token; translators are stable for the mounted locale
  }, [token]);

  // Background polls while a build runs or waits. A failed poll is silent
  // (the last known state stays on screen) and counts as an attempt.
  const delay = nextPollDelay(status, attempt, semanticNeedsPoll(semantic));
  useEffect(() => {
    if (delay === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      smartSearchApi
        .status(token)
        .then((raw) => {
          if (!cancelled) adopt(raw);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setAttempt((n) => n + 1);
        });
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [delay, attempt, token, adopt]);

  const toggleSemantic = async (next: boolean) => {
    if (savingSemantic) return;
    setSavingSemantic(true);
    setSemanticError(null);
    try {
      const result = await api<unknown>('/stores/my/apps/smart_search', {
        method: 'PUT',
        token,
        body: JSON.stringify(smartSearchSettingsBody(savedSettings ?? settings, { semantic: next })),
      });
      const refreshed = sanitizeStoreApps(result);
      if (refreshed) {
        setCachedStoreApps(refreshed);
        const row = refreshed.find((a) => a.key === 'smart_search');
        if (row && row.settings && typeof row.settings === 'object') setSavedSettings(row.settings);
      }
      // Optimistic local copy until the next status answer.
      setSemantic((prev) => (prev ? { ...prev, enabled: next } : prev));
      const fresh = await smartSearchApi.status(token).catch(() => null);
      if (fresh) {
        adopt(fresh);
        setAttempt(0);
      }
    } catch {
      setSemanticError(t('semantic.saveFailed'));
    } finally {
      setSavingSemantic(false);
    }
  };

  const refresh = async () => {
    if (refreshing || rebuilding) return;
    setRefreshing(true);
    setActionError(null);
    setLoadError(null);
    try {
      if (adopt(await smartSearchApi.status(token))) setAttempt(0);
      else if (status) setActionError(t('errors.generic'));
      else setLoadError(t('errors.generic'));
    } catch (err) {
      if (status) setActionError(describe(err));
      else setLoadError(describe(err));
    } finally {
      setRefreshing(false);
    }
  };

  const rebuild = async () => {
    if (rebuilding || refreshing) return;
    setRebuilding(true);
    setActionError(null);
    try {
      if (adopt(await smartSearchApi.rebuild(token))) {
        setAttempt(0);
        flashRequested();
      } else {
        setActionError(t('errors.generic'));
      }
    } catch (err) {
      setActionError(describe(err));
    } finally {
      setRebuilding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-2 border-t pt-3" aria-busy="true">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    );
  }

  if (!status) {
    return (
      <div className="space-y-2 border-t pt-3">
        <p className="text-xs font-semibold">{t('title')}</p>
        <p className="text-[11px] text-red-600" role="alert">
          {loadError ?? t('errors.generic')}
        </p>
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={() => void refresh()}>
            {refreshing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {t('retry')}
          </Button>
        </div>
      </div>
    );
  }

  const phase = indexPhase(status);
  const busy = phase === 'building' || phase === 'queued';
  // Still not settled, but the card stopped asking on its own.
  const stalled = busy && !isIndexSettled(status) && delay === null;
  const builtAt = status.built_at
    ? new Date(status.built_at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    : t('neverBuilt');

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="space-y-1" role="status" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold">{t('title')}</p>
          <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${PHASE_STYLES[phase]}`}>
            <PhaseIcon phase={phase} /> {t(`phase.${phase}`)}
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {busy && isSearchLive(status) ? t('hint.refreshing') : t(`hint.${phase}`)}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">{t('documents')}</dt>
          <dd className="font-medium tabular-nums">{status.doc_count.toLocaleString(locale)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">{t('builtAt')}</dt>
          <dd className="font-medium tabular-nums">{builtAt}</dd>
        </div>
      </dl>
      <p className="text-[11px] text-muted-foreground">{t('documentsHint')}</p>

      {semantic && (
        <SemanticBlock
          semantic={semantic}
          locale={locale}
          saving={savingSemantic}
          error={semanticError}
          onToggle={(next) => void toggleSemantic(next)}
        />
      )}

      {stalled && <p className="text-[11px] text-amber-700">{t('stalled')}</p>}
      {requested && !actionError && <p className="text-[11px] text-emerald-700">{t('rebuildRequested')}</p>}
      {actionError && (
        <p className="text-[11px] text-red-600" role="alert">
          {actionError}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {stalled && (
          <Button type="button" size="sm" variant="ghost" disabled={refreshing || rebuilding} onClick={() => void refresh()}>
            {refreshing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {t('refresh')}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" disabled={rebuilding || refreshing || (busy && !stalled)} onClick={() => void rebuild()}>
          {rebuilding ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {t('rebuild')}
        </Button>
      </div>
    </div>
  );
}

function SemanticBlock({
  semantic,
  locale,
  saving,
  error,
  onToggle,
}: {
  semantic: SmartSearchSemanticStatus;
  locale: string;
  saving: boolean;
  error: string | null;
  onToggle: (next: boolean) => void;
}) {
  const t = useTranslations('creator.smartSearch.semantic');
  const phase = semanticPhase(semantic);
  const showDetails = semantic.enabled && semantic.available;
  const builtAt = semantic.built_at
    ? new Date(semantic.built_at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    : null;
  const hintKey = phase === 'off' ? null : phase;

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold">{t('title')}</p>
          <p className="text-[11px] text-muted-foreground">{t('toggleHint')}</p>
        </div>
        <ToggleSwitch
          checked={semantic.enabled}
          disabled={saving || (!semantic.available && !semantic.enabled)}
          onChange={onToggle}
          label={t('toggleLabel')}
        />
      </div>
      <div className="space-y-1" role="status" aria-live="polite">
        <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${SEMANTIC_STYLES[phase]}`}>
          {phase === 'ready' ? (
            <CheckCircle2 className="size-3.5 shrink-0" />
          ) : phase === 'building' ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin" />
          ) : phase === 'failed' || phase === 'unavailable' ? (
            <AlertTriangle className="size-3.5 shrink-0" />
          ) : (
            <Clock className="size-3.5 shrink-0" />
          )}{' '}
          {t(`phase.${phase}`)}
        </span>
        {hintKey && <p className="text-[11px] text-muted-foreground">{t(`hint.${hintKey}`)}</p>}
      </div>
      {showDetails && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div className="min-w-0">
            <dt className="text-[11px] text-muted-foreground">{t('vectors')}</dt>
            <dd className="font-medium tabular-nums">{semantic.vector_count.toLocaleString(locale)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] text-muted-foreground">{t('pending')}</dt>
            <dd className="font-medium tabular-nums">{semantic.pending_count.toLocaleString(locale)}</dd>
          </div>
          {builtAt && (
            <div className="col-span-2 min-w-0">
              <dt className="text-[11px] text-muted-foreground">{t('builtAt')}</dt>
              <dd className="font-medium tabular-nums">{builtAt}</dd>
            </div>
          )}
        </dl>
      )}
      {error && (
        <p className="text-[11px] text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
