import { Globe, Music2 } from 'lucide-react';
import type { BlogAuthorLinkKey } from '@/lib/blog';

/**
 * Small monochrome mark of an author profile link (M186). lucide 1.x has no
 * brand icons, so the networks are simple stroke drawings in the lucide
 * style (24 viewBox, currentColor); the website is the lucide globe.
 */
export function BlogAuthorLinkIcon({ kind, className = 'size-4' }: { kind: BlogAuthorLinkKey; className?: string }) {
  if (kind === 'website') return <Globe className={className} aria-hidden />;
  if (kind === 'tiktok') return <Music2 className={className} aria-hidden />;
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (kind) {
    case 'instagram':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <path d="M17.5 6.5h.01" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10.5V17M8 7.5h.01M12 17v-6.5M12 13.5c0-1.7 1-3 2.5-3s2.5 1 2.5 3V17" />
        </svg>
      );
    case 'x':
      return (
        <svg {...common}>
          <path d="M4 4l16 16M20 4L4 20" />
        </svg>
      );
    case 'facebook':
      return (
        <svg {...common}>
          <path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V21M6 11h8" />
        </svg>
      );
    case 'youtube':
      return (
        <svg {...common}>
          <rect x="2" y="5" width="20" height="14" rx="4" />
          <path d="M10 9.5v5l4.5-2.5z" />
        </svg>
      );
    default:
      return <Globe className={className} aria-hidden />;
  }
}
