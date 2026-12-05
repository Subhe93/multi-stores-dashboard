'use client';

/**
 * Thumbnail of a library tile (M179). This component alone decides where a
 * thumbnail comes from, so the pipeline can change in this one file.
 *
 * Today: the Next image optimizer of the dashboard (`next.config.ts` allows
 * the API host's `/uploads/**` only, one small size and its 2x). When the
 * optimized image fails, the full file is tried once, then an icon is shown.
 * Images are never mirrored in RTL.
 */
import { useState } from 'react';
import Image from 'next/image';
import { ImageOff } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';

/** Rendered tile width the optimizer is asked for (its 2x is the 640 variant). */
const THUMB_PX = 256;
const THUMB_QUALITY = 70;

export function MediaThumb({ url, alt = '', className }: { url: string; alt?: string; className?: string }) {
  // 0 = optimized thumbnail, 1 = full file, 2 = icon.
  const [stage, setStage] = useState(0);
  const src = resolveMediaUrl(url);

  if (!src || stage >= 2) {
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-muted text-muted-foreground', className)}>
        <ImageOff className="size-6" aria-hidden="true" />
      </div>
    );
  }

  if (stage === 1) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        className={cn('h-full w-full object-contain', className)}
        onError={() => setStage(2)}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={THUMB_PX}
      height={THUMB_PX}
      quality={THUMB_QUALITY}
      loading="lazy"
      draggable={false}
      className={cn('h-full w-full object-contain', className)}
      onError={() => setStage(1)}
    />
  );
}
