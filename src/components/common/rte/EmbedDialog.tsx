'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Trash2, Video } from 'lucide-react';
import { parseEmbedUrl } from '@multi-stores/core/rich-content';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { VideoLinkResult } from '@/lib/useVideoUpload';

/** The embed being edited; `null` fields mean a new one. */
export interface EmbedDialogTarget {
  /** Document position of an existing embed, or null when inserting. */
  pos: number | null;
  /** Watch-page URL shown in the link field. */
  url: string;
  title: string;
  poster: string | null;
}

/** What the dialog hands back: the canonical URL of the API, not an id (review R4). */
export interface EmbedDialogValues {
  url: string;
  title: string;
  poster: string | null;
}

interface EmbedDialogProps {
  /** null closes the dialog. */
  target: EmbedDialogTarget | null;
  dir: 'ltr' | 'rtl';
  /** Display URL of a stored poster path. */
  resolveSrc: (src: string) => string;
  /** Resolves the link on the API (`POST /uploads/video-link`). */
  resolveLink: (url: string) => Promise<VideoLinkResult>;
  /** Localized message of a failed `resolveLink`. */
  describeError: (err: unknown) => string;
  onApply: (values: EmbedDialogValues) => void;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * YouTube / Vimeo video by link inside a description (M176). Same flow as
 * the gallery's VideoLinkDialog: the API checks the link and stores a poster.
 * The preview is that poster only, never an iframe, so the dashboard
 * `frame-src` stays unchanged.
 */
export function EmbedDialog({ target, ...rest }: EmbedDialogProps) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => { if (!open) rest.onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        {/* Remounted per target so the fields start from its values. */}
        {target && <EmbedDialogBody key={`${target.pos ?? 'new'}:${target.url}`} target={target} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function EmbedDialogBody({
  target,
  dir,
  resolveSrc,
  resolveLink,
  describeError,
  onApply,
  onRemove,
  onClose,
}: Omit<EmbedDialogProps, 'target'> & { target: EmbedDialogTarget }) {
  const t = useTranslations();
  const editing = target.pos !== null;
  const [value, setValue] = useState(target.url);
  const [title, setTitle] = useState(target.title);
  // A stored embed is already checked; a changed link must be checked again.
  const [resolved, setResolved] = useState<{ url: string; poster: string | null } | null>(
    editing && target.url ? { url: target.url, poster: target.poster } : null,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async () => {
    const url = value.trim();
    // Same grammar as the sanitiser; the API still has the final word.
    if (!url || !parseEmbedUrl(/^https?:\/\//i.test(url) || url.startsWith('//') ? url : `https://${url}`)) {
      setError(t('image.videoLinkInvalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const link = await resolveLink(url);
      // The stored iframe src is built from this URL, so it must parse here too.
      if (!parseEmbedUrl(link.url)) {
        setResolved(null);
        setError(t('image.videoLinkInvalid'));
        return;
      }
      setResolved({ url: link.url, poster: link.poster_url });
    } catch (err) {
      setResolved(null);
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!resolved) return;
    onApply({ url: resolved.url, title: title.trim(), poster: resolved.poster });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Video className="size-4 text-muted-foreground" />
          {editing ? t('components.rteEmbedSettings') : t('image.addVideoLink')}
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-4 py-1">
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="rte-embed-link">{t('image.videoLinkLabel')}</Label>
          <div className="flex gap-2">
            <Input
              id="rte-embed-link"
              dir="ltr"
              className="h-8 text-sm"
              value={value}
              placeholder={t('image.videoLinkPlaceholder')}
              onChange={(e) => { setValue(e.target.value); setResolved(null); setError(''); }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (resolved) apply();
                else void check();
              }}
            />
            <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" onClick={() => void check()} disabled={busy || !value.trim() || !!resolved}>
              {busy && <Loader2 className="me-1 size-3 animate-spin" />}
              {t('image.videoLinkCheck')}
            </Button>
          </div>
        </div>

        {resolved && (
          <div className="flex items-center gap-3 rounded-lg border p-2">
            <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded bg-zinc-900">
              {resolved.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveSrc(resolved.poster)} alt="" className="h-full w-full object-cover" />
              ) : (
                <Video className="absolute inset-0 m-auto size-6 text-zinc-500" />
              )}
            </div>
            <p className="min-w-0 truncate text-xs text-muted-foreground" dir="ltr">{resolved.url}</p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="rte-embed-title">{t('components.rteEmbedTitle')}</Label>
          <Input id="rte-embed-title" dir={dir} className="h-8 text-sm" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          <p className="text-[11px] text-muted-foreground">{t('components.rteEmbedTitleHint')}</p>
        </div>

        <p className="text-[11px] text-muted-foreground">{t('components.rteEmbedPrivacyHint')}</p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      )}
      <DialogFooter className="gap-2 sm:justify-between">
        {editing ? (
          <Button type="button" variant="ghost" className="text-red-600 hover:text-red-700" onClick={onRemove}>
            <Trash2 className="w-3.5 h-3.5 me-1.5" />
            {t('components.rteEmbedRemove')}
          </Button>
        ) : <span />}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t('components.rteCancel')}</Button>
          <Button type="button" onClick={apply} disabled={!resolved || busy}>
            {editing ? t('components.rteApply') : t('common.add')}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
