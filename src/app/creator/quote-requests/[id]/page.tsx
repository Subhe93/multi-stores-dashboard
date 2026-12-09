'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, MessageSquareQuote, Loader2, RefreshCw, Send, Trash2 } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { QuoteMailBadge, QuoteStatusBadge } from '@/components/quote-requests/QuoteBadges';
import { QuoteContactCard, QuoteEventsCard, QuoteLinesCard } from '@/components/quote-requests/QuoteDetailCards';
import { ResendMailDialog } from '@/components/quote-requests/ResendMailDialog';
import { useQuoteError } from '@/components/quote-requests/useQuoteError';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/auth';
import {
  QUOTE_MAX_RESENDS,
  QUOTE_NOTE_MAX,
  QUOTE_REQUESTS_HREF,
  QUOTE_STATUSES,
  formatQuoteDateTime,
  isQuoteNotFound,
  quoteRequestsVisible,
  type QuoteDetail,
  type QuoteResendTarget,
  type QuoteStatus,
} from '@/lib/quoteRequests';
import { deleteQuoteRequest, getQuoteRequest, resendQuoteMail, setQuoteNote, setQuoteStatus } from '@/lib/quoteRequests.api';
import { notifyQuoteRequestsChanged } from '@/lib/useQuoteRequestsNewCount';
import { useStoreApps } from '@/lib/useStoreApps';
import { useTransientFlag } from '@/lib/useTransientFlag';

/**
 * One quote request: who sent it, the lines with the prices the server
 * computed when it arrived, the two mails with their send results, the
 * state, an internal note and the history. Same gate as the list page: no
 * request to the quote request routes unless the app is switched on.
 */
export default function CreatorQuoteRequestPage() {
  const t = useTranslations('quoteRequests.detail');
  const ts = useTranslations('quoteRequests.status');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const { describe } = useQuoteError();
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const visible = quoteRequestsVisible(apps);

  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSaved, flashStatusSaved] = useTransientFlag();
  // Note edits on top of the stored text; null = show the stored one.
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteSaved, flashNoteSaved] = useTransientFlag();
  const [resendOpen, setResendOpen] = useState(false);
  const [resendDone, flashResendDone] = useTransientFlag();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(() => {
    if (!token || !visible || !id) return;
    getQuoteRequest(token, id)
      .then((next) => {
        if (!alive.current) return;
        setDetail(next);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (alive.current) setLoadError(err);
      });
  }, [token, visible, id]);

  useEffect(() => {
    reload();
  }, [reload, attempt]);

  const statusOptions = useMemo(() => QUOTE_STATUSES.map((value) => ({ value, label: ts(value) })), [ts]);

  const changeStatus = async (next: string) => {
    if (!token || !detail || statusBusy || next === detail.status) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      setDetail(await setQuoteStatus(token, detail.id, next as QuoteStatus));
      flashStatusSaved();
      // The menu badge counts NEW requests.
      notifyQuoteRequestsChanged();
    } catch (err) {
      setStatusError(describe(err));
    } finally {
      setStatusBusy(false);
    }
  };

  const note = noteDraft ?? detail?.internal_note ?? '';
  const noteDirty = !!detail && note !== detail.internal_note;

  const saveNote = async () => {
    if (!token || !detail || noteBusy || !noteDirty) return;
    setNoteBusy(true);
    setNoteError(null);
    try {
      setDetail(await setQuoteNote(token, detail.id, note));
      setNoteDraft(null);
      flashNoteSaved();
    } catch (err) {
      setNoteError(describe(err));
    } finally {
      setNoteBusy(false);
    }
  };

  const resend = async (target: QuoteResendTarget): Promise<string | null> => {
    if (!token || !detail) return null;
    try {
      setDetail(await resendQuoteMail(token, detail.id, target));
      flashResendDone();
      return null;
    } catch (err) {
      // The counters may have moved (limit reached meanwhile): show them fresh.
      reload();
      return describe(err);
    }
  };

  const remove = async () => {
    if (!token || !detail || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteQuoteRequest(token, detail.id);
      notifyQuoteRequestsChanged();
      router.push(QUOTE_REQUESTS_HREF);
    } catch (err) {
      if (alive.current) {
        setDeleteError(describe(err));
        setDeleteBusy(false);
      }
    }
  };

  if (!token) return null;

  const header = (
    <AppPageHeader
      icon={MessageSquareQuote}
      title={detail ? t('title', { number: detail.number }) : t('titlePlain')}
      subtitle={t('subtitle')}
      actions={
        <Link href={QUOTE_REQUESTS_HREF} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <ArrowLeft className="rtl:rotate-180" />
          {tc('back')}
        </Link>
      }
    />
  );

  const spinner = (
    <div className="flex justify-center py-12">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  );

  if (appsLoading && !apps) {
    return (
      <div className="space-y-5">
        {header}
        {spinner}
      </div>
    );
  }

  if (!visible) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={MessageSquareQuote} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}

      {!!loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{describe(loadError)}</span>
          {!isQuoteNotFound(loadError) && (
            <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          )}
        </div>
      )}

      {!detail ? (
        !loadError && spinner
      ) : (
        <>
          <Card className="shadow-none">
            <CardContent className="flex flex-wrap items-start justify-between gap-4 py-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <QuoteStatusBadge status={detail.status} />
                  <span>{t('received', { date: formatQuoteDateTime(detail.created_at, locale) ?? '–' })}</span>
                  {detail.locale && <span>{t('language', { locale: detail.locale.toUpperCase() })}</span>}
                  {detail.host && (
                    <span>
                      {t('site')} <span dir="ltr">{detail.host}</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="w-full max-w-60 space-y-1.5">
                <Label htmlFor="quote-status" className="text-xs">
                  {t('statusLabel')}
                </Label>
                <SearchableSelect id="quote-status" options={statusOptions} value={detail.status} onChange={(v) => void changeStatus(v)} />
                <div aria-live="polite" className="min-h-4">
                  {statusBusy && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                  {statusError && <p role="alert" className="text-xs text-red-600">{statusError}</p>}
                  {statusSaved && !statusError && <p className="text-xs font-medium text-emerald-600">{t('statusSaved')}</p>}
                </div>
              </div>
            </CardContent>
          </Card>

          <QuoteContactCard detail={detail} />
          <QuoteLinesCard detail={detail} />

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="shadow-none">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <CardTitle className="text-sm font-semibold">{t('mail.title')}</CardTitle>
                <Button size="sm" variant="outline" onClick={() => setResendOpen(true)}>
                  <Send />
                  {t('mail.resend')}
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {(['owner', 'customer'] as const).map((who) => {
                  const mail = detail.mail[who];
                  const at = formatQuoteDateTime(mail.at, locale);
                  return (
                    <div key={who} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium">{t(`mail.${who}`)}</p>
                        <p className="text-xs text-muted-foreground">
                          {at ?? t('mail.noTime')}
                          {mail.resends > 0 && ` · ${t('mail.resends', { count: mail.resends, max: QUOTE_MAX_RESENDS })}`}
                        </p>
                      </div>
                      <QuoteMailBadge state={mail.state} />
                    </div>
                  );
                })}
                <p className="text-xs text-muted-foreground">{t('mail.hint')}</p>
                <div aria-live="polite">
                  {resendDone && <p className="text-xs font-medium text-emerald-600">{t('mail.resendDone')}</p>}
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">{t('note.title')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Label htmlFor="quote-note" className="text-xs text-muted-foreground">
                  {t('note.hint')}
                </Label>
                <Textarea
                  id="quote-note"
                  dir="auto"
                  rows={5}
                  maxLength={QUOTE_NOTE_MAX}
                  value={note}
                  placeholder={t('note.placeholder')}
                  onChange={(e) => {
                    setNoteError(null);
                    setNoteDraft(e.target.value);
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div aria-live="polite">
                    {noteError && <p role="alert" className="text-xs text-red-600">{noteError}</p>}
                    {noteSaved && !noteError && <p className="text-xs font-medium text-emerald-600">{t('note.saved')}</p>}
                  </div>
                  <div className="ms-auto flex items-center gap-3">
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {note.length} / {QUOTE_NOTE_MAX}
                    </span>
                    <Button size="sm" onClick={() => void saveNote()} disabled={noteBusy || !noteDirty}>
                      {noteBusy && <Loader2 className="animate-spin" />}
                      {tc('save')}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <QuoteEventsCard detail={detail} />

          <div className="flex justify-end">
            <Button size="sm" variant="outline" className="text-red-600" onClick={() => setDeleteOpen(true)}>
              <Trash2 />
              {t('delete.button')}
            </Button>
          </div>

          <ResendMailDialog open={resendOpen} detail={detail} onOpenChange={setResendOpen} onSend={resend} />
          <ConfirmDialog
            open={deleteOpen}
            onOpenChange={(open) => {
              setDeleteOpen(open);
              if (!open) setDeleteError(null);
            }}
            title={t('delete.title', { number: detail.number })}
            description={t('delete.body')}
            confirmLabel={t('delete.confirm')}
            destructive
            busy={deleteBusy}
            busyLabel={t('delete.busy')}
            error={deleteError}
            onConfirm={() => void remove()}
          />
        </>
      )}
    </div>
  );
}
