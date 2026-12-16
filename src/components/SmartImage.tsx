import { useState } from 'react';
import { Link2, Layers, MessageSquare } from 'lucide-react';
import { isSafeHttpUrl } from '../utils/urlSafety';
import type { NodeType } from '../types/wishloop';

interface SmartImageProps {
  src?: string;
  alt: string;
  source?: string;
  nodeType?: NodeType;
  className?: string;
}

export function SmartImage({
  src,
  alt,
  source,
  nodeType = 'loop',
  className = 'w-full h-40',
}: SmartImageProps) {
  const [failed, setFailed] = useState(false);
  const validSrc = src && isSafeHttpUrl(src) ? src : '';

  if (validSrc && !failed) {
    return (
      <div className={`relative overflow-hidden bg-zinc-100 dark:bg-[#111113] ${className}`}>
        <img
          src={validSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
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
