'use client';

/**
 * "Upload new" tab of the media library dialog (M179): a drop zone and a file
 * button. The upload itself runs in the dialog (files dropped anywhere on the
 * dialog take the same path); this tab shows its state and per-file errors.
 */
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { policyMaxMb, uploadPolicyFor } from './uploadPolicy';

export interface UploadFileError {
  fileName: string;
  message: string;
}

interface MediaUploadTabProps {
  /** Folder the files go to; it decides the accepted types and the size cap. */
  folder: string;
  multiple: boolean;
  uploading: boolean;
  /** Files of the last run that failed, with a message ready to show. */
  errors: UploadFileError[];
  /** Result of the last run when some files failed. */
  summary: { done: number; total: number } | null;
  onFiles: (files: File[]) => void;
}

export function MediaUploadTab({ folder, multiple, uploading, errors, summary, onFiles }: MediaUploadTabProps) {
  const t = useTranslations('media');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  const policy = uploadPolicyFor(folder);
  const hint = policy.kind === 'content'
    ? t('upload.hintContent', { max: policyMaxMb(policy) })
    : t('upload.hint', { max: policyMaxMb(policy) });

  return (
    <div className="flex h-full flex-col gap-3">
      <div
        onDragEnter={() => setOver(true)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={() => setOver(false)}
        aria-busy={uploading}
        className={cn(
          'flex min-h-56 flex-1 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition',
          over ? 'border-primary bg-primary/5' : 'border-border',
        )}
      >
        {uploading ? (
          <>
            <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-muted-foreground" role="status">{t('upload.uploading')}</p>
          </>
        ) : (
          <>
            <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">{t('upload.drop')}</p>
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
              {t('upload.choose')}
            </Button>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          tabIndex={-1}
          accept={policy.accept}
          multiple={multiple}
          onChange={(event) => {
            const files = event.target.files ? Array.from(event.target.files) : [];
            // Reset so the same file can be chosen again after an error.
            event.target.value = '';
            if (files.length) onFiles(files);
          }}
        />
      </div>

      {(errors.length > 0 || summary) && (
        <div role="alert" className="space-y-1 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {summary && <p className="font-medium">{t('upload.partial', { done: summary.done, total: summary.total })}</p>}
          {errors.length > 0 && (
            <ul className="space-y-0.5">
              {errors.map((error, i) => (
                <li key={`${error.fileName}-${i}`} dir="auto">{error.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
