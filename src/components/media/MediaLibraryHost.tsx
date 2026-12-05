'use client';

/**
 * Host of the media library dialog (M179). Mounted once per layout (creator,
 * provider). `pickMedia` opens the dialog through the module-level registry,
 * so a caller needs no provider and no prop.
 *
 * Without this host on a route (admin pages, the page builder) `pickMedia`
 * keeps the plain file picker.
 */
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useAuth } from '@/lib/auth';
import { getMediaLibraryEnabled } from '@/lib/mediaLibraryConfig';
import { MediaLibraryDialogBody } from './MediaLibraryDialog';
import { registerMediaLibraryHost, settleMediaLibrary, type MediaLibraryRequest } from './mediaLibraryStore';

export function MediaLibraryHost() {
  const { token } = useAuth();
  const pathname = usePathname();
  // The last request stays mounted while the dialog closes (exit animation, focus return).
  const [request, setRequest] = useState<MediaLibraryRequest | null>(null);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(
    () =>
      registerMediaLibraryHost((next) => {
        if (next) {
          triggerRef.current = next.trigger;
          setRequest(next);
          setOpen(true);
        } else {
          setOpen(false);
        }
      }),
    [],
  );

  // Ask for the switch as soon as the layout is up, so a pick can read the
  // answer without waiting (the fallback file picker needs the click's activation).
  const signedIn = !!token;
  useEffect(() => {
    if (signedIn) void getMediaLibraryEnabled();
  }, [signedIn]);

  // A route change ends a pending pick with an empty result.
  useEffect(() => {
    return () => settleMediaLibrary([]);
  }, [pathname]);

  if (!request) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Escape, the close button and the backdrop all end here.
        if (!next) settleMediaLibrary([], request.id);
      }}
    >
      <DialogContent
        finalFocus={triggerRef}
        className="flex h-dvh max-h-dvh w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[min(88vh,820px)] sm:max-w-5xl sm:rounded-xl"
      >
        <MediaLibraryDialogBody key={request.id} request={request} />
      </DialogContent>
    </Dialog>
  );
}
