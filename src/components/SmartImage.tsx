import { useEffect, useState } from 'react';
import { Link2, Layers, MessageSquare } from 'lucide-react';
import { isSafeMediaUrl, isVideoMediaUrl } from '../utils/urlSafety';
import type { NodeType } from '../types/wishloop';

interface SmartImageProps {
  src?: string;
  alt: string;
  source?: string;
  nodeType?: NodeType;
  fit?: 'cover' | 'contain';
  eager?: boolean;
  className?: string;
}

const SAFE_IMAGE_DATA_URL =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp|tiff|x-icon|vnd\.microsoft\.icon);(charset=utf-8;)?base64,/i;

function isSafeImageSrc(value?: string): boolean {
  if (!value) return false;
  if (SAFE_IMAGE_DATA_URL.test(value)) return true;
  if (isSafeMediaUrl(value)) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  return false;
}

export function SmartImage({
  src,
  alt,
  source,
  nodeType = 'loop',
  fit = 'cover',
  eager = false,
  className = 'w-full h-40',
}: SmartImageProps) {
  const [attempt, setAttempt] = useState<'direct' | 'proxy' | 'failed'>('direct');

  useEffect(() => {
    setAttempt('direct');
  }, [src]);

  const validSrc = isSafeImageSrc(src) ? src!.trim() : '';
  const isVideo = Boolean(validSrc && isVideoMediaUrl(validSrc));
  const isExternalHttp = Boolean(validSrc && /^https?:\/\//i.test(validSrc));

  if (validSrc && isVideo && attempt !== 'failed') {
    return (
      <div className={`relative overflow-hidden bg-zinc-950 ${className}`}>
        <video
          src={validSrc}
          controls
          playsInline
          muted
          loop
          preload="metadata"
          onError={() => setAttempt('failed')}
          className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
        />
      </div>
    );
  }

  const effectiveSrc =
    attempt === 'proxy' && isExternalHttp
      ? `/api/proxy-image?url=${encodeURIComponent(validSrc)}`
      : validSrc;

  if (effectiveSrc && attempt !== 'failed') {
    return (
      <div className={`relative overflow-hidden bg-zinc-100 dark:bg-[#111113] ${className}`}>
        <img
          src={effectiveSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => {
            if (attempt === 'direct' && isExternalHttp) {
              setAttempt('proxy');
            } else {
              setAttempt('failed');
            }
          }}
          className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
        />
      </div>
    );
  }

  const Icon = nodeType === 'subtopic' ? MessageSquare : nodeType === 'variant' ? Layers : Link2;

  return (
    <div
      className={`relative overflow-hidden flex flex-col items-center justify-center gap-2 px-4 text-center bg-gradient-to-br from-zinc-100 via-zinc-50 to-zinc-200/70 dark:from-[#0D0D10] dark:via-[#080808] dark:to-[#121216] border-b border-zinc-200/80 dark:border-white/10 ${className}`}
    >
      <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-white/10 bg-white/90 dark:bg-[#141418] flex items-center justify-center text-zinc-500 dark:text-zinc-400">
        <Icon className="w-4 h-4" />
      </div>
      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 truncate max-w-full">
        {source || alt}
      </span>
    </div>
  );
}
