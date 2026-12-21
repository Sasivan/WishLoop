import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Code2, Copy } from 'lucide-react';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import { CODE_THEMES, type CodeThemeOption } from '../home/homeCanvasTypes';

export type ChatAccentOption = 'rose' | 'cobalt' | 'emerald' | 'slate' | 'violet';
export type ChatLayoutOption = 'bubbles' | 'compact';
export type ChatBackdropOption = 'clean' | 'dots' | 'grid' | 'tint';
export type ChatDensityOption = 'comfortable' | 'compact';

export interface ChatStylePrefs {
  accent: ChatAccentOption;
  layout: ChatLayoutOption;
  backdrop: ChatBackdropOption;
  density: ChatDensityOption;
  codeTheme: CodeThemeOption;
  codeLineNumbers: boolean;
  codeWordWrap: boolean;
}

export const DEFAULT_CHAT_STYLE_PREFS: ChatStylePrefs = {
  accent: 'rose',
  layout: 'bubbles',
  backdrop: 'clean',
  density: 'comfortable',
  codeTheme: 'obsidian',
  codeLineNumbers: true,
  codeWordWrap: false,
};

const CHAT_PREFS_STORAGE_KEY = 'wishloop_messages_style_v1';
const RECENT_EMOJIS_KEY = 'wishloop_recent_emojis_v1';

export const CHAT_ACCENTS: Record<
  ChatAccentOption,
  {
    label: string;
    swatch: string;
    ownBubbleClass: string;
    sendButtonClass: string;
    mentionClass: string;
    activeTextClass: string;
    activeBorderBgClass: string;
  }
> = {
  rose: {
    label: 'Rose',
    swatch: '#FF2469',
    ownBubbleClass: 'bg-[#FF2469] text-white border-[#FF2469]',
    sendButtonClass: 'bg-[#FF2469] hover:bg-[#E11D58] text-white',
    mentionClass: 'bg-rose-500/12 text-[#E11D58] dark:text-[#FF5C8D]',
    activeTextClass: 'text-[#E11D58] dark:text-[#FF5C8D]',
    activeBorderBgClass:
      'border-[#FF2469]/55 bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]',
  },
  cobalt: {
    label: 'Cobalt',
    swatch: '#2563EB',
    ownBubbleClass: 'bg-blue-600 text-white border-blue-600',
    sendButtonClass: 'bg-blue-600 hover:bg-blue-700 text-white',
    mentionClass: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
    activeTextClass: 'text-blue-700 dark:text-blue-300',
    activeBorderBgClass:
      'border-blue-500/55 bg-blue-50/80 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  emerald: {
    label: 'Emerald',
    swatch: '#059669',
    ownBubbleClass: 'bg-emerald-600 text-white border-emerald-600',
    sendButtonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    mentionClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    activeTextClass: 'text-emerald-700 dark:text-emerald-300',
    activeBorderBgClass:
      'border-emerald-500/55 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  violet: {
    label: 'Violet',
    swatch: '#7C3AED',
    ownBubbleClass: 'bg-violet-600 text-white border-violet-600',
    sendButtonClass: 'bg-violet-600 hover:bg-violet-700 text-white',
    mentionClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
    activeTextClass: 'text-violet-700 dark:text-violet-300',
    activeBorderBgClass:
      'border-violet-500/55 bg-violet-50/80 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  slate: {
    label: 'Slate',
    swatch: '#27272A',
    ownBubbleClass: 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100',
    sendButtonClass: 'bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 text-white dark:text-zinc-900',
    mentionClass: 'bg-zinc-500/12 text-zinc-800 dark:text-zinc-200',
    activeTextClass: 'text-zinc-900 dark:text-zinc-100',
    activeBorderBgClass:
      'border-zinc-400/70 bg-zinc-100 dark:bg-white/15 text-zinc-900 dark:text-white',
  },
};

export function loadChatStylePrefs(): ChatStylePrefs {
  try {
    const raw = window.localStorage.getItem(CHAT_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_CHAT_STYLE_PREFS;
    const parsed = JSON.parse(raw) as Partial<ChatStylePrefs>;
    return {
      accent: parsed.accent && parsed.accent in CHAT_ACCENTS ? parsed.accent : 'rose',
      layout: parsed.layout === 'compact' ? 'compact' : 'bubbles',
      backdrop:
        parsed.backdrop === 'dots' ||
        parsed.backdrop === 'grid' ||
        parsed.backdrop === 'tint' ||
        parsed.backdrop === 'clean'
          ? parsed.backdrop
          : 'clean',
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
      codeTheme: parsed.codeTheme && parsed.codeTheme in CODE_THEMES ? parsed.codeTheme : 'obsidian',
      codeLineNumbers: parsed.codeLineNumbers !== false,
      codeWordWrap: Boolean(parsed.codeWordWrap),
    };
  } catch {
    return DEFAULT_CHAT_STYLE_PREFS;
  }
}

export function saveChatStylePrefs(prefs: ChatStylePrefs): void {
  try {
    window.localStorage.setItem(CHAT_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function loadRecentEmojis(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return ['👍', '❤️', '🔥', '✅', '👀', '🎯'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 12);
    }
  } catch {
    // ignore
  }
  return ['👍', '❤️', '🔥', '✅', '👀', '🎯'];
}

export function pushRecentEmoji(emoji: string): string[] {
  const prev = loadRecentEmojis();
  const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 12);
  try {
    window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getChatBackdropStyle(backdrop: ChatBackdropOption): React.CSSProperties {
  if (backdrop === 'dots') {
    return {
      backgroundImage: 'radial-gradient(circle, rgba(161,161,170,0.28) 1px, transparent 1px)',
      backgroundSize: '20px 20px',
    };
  }
  if (backdrop === 'grid') {
    return {
      backgroundImage:
        'linear-gradient(to right, rgba(161,161,170,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(161,161,170,0.14) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    };
  }
  if (backdrop === 'tint') {
    return {
      backgroundImage:
        'linear-gradient(180deg, rgba(255,36,105,0.03) 0%, rgba(161,161,170,0.04) 100%)',
    };
  }
  return {};
}

/**
 * Pure React syntax tokenizer. Renders static, read-only code safely with zero
 * dangerouslySetInnerHTML, zero eval/Function, and zero external API calls.
 */
function HighlightedCodeLine({
  line,
  palette,
}: {
  line: string;
  palette: (typeof CODE_THEMES)[keyof typeof CODE_THEMES];
}) {
  const trimmed = line.trimStart();
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('# ') ||
    trimmed.startsWith('-- ') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('* ')
  ) {
    return <span style={{ color: palette.comment }}>{line || ' '}</span>;
  }

  const parts = line.split(
    /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b(?:const|let|var|export|import|from|return|function|async|await|type|interface|if|else|for|while|switch|case|default|true|false|null|undefined|SELECT|FROM|WHERE|INSERT|UPDATE|CREATE|def|class|try|catch|new|typeof)\b|\b\d+(?:\.\d+)?\b)/g
  );

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (/^["'`]/.test(part)) {
          return (
            <span key={idx} style={{ color: palette.string }}>
              {part}
            </span>
          );
        }
        if (/^\d+(?:\.\d+)?$/.test(part)) {
          return (
            <span key={idx} style={{ color: palette.number }}>
              {part}
            </span>
          );
        }
        if (
          /^(?:const|let|var|export|import|from|return|function|async|await|type|interface|if|else|for|while|switch|case|default|true|false|null|undefined|SELECT|FROM|WHERE|INSERT|UPDATE|CREATE|def|class|try|catch|new|typeof)$/.test(
            part
          )
        ) {
          return (
            <span key={idx} style={{ color: palette.keyword, fontWeight: 500 }}>
              {part}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

export function StaticCodeBlock({
  code,
  language,
  title,
  theme = 'obsidian',
  showLineNumbers = true,
  wordWrap = false,
  compact = false,
}: {
  code: string;
  language?: string;
  title?: string;
  theme?: CodeThemeOption;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const palette = CODE_THEMES[theme] || CODE_THEMES.obsidian;
  const allLines = code.split('\n');
  const isLong = allLines.length > (compact ? 6 : 14);
  const visibleLines = isLong && !expanded ? allLines.slice(0, compact ? 6 : 12) : allLines;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="rounded-xl overflow-hidden text-left w-full"
      style={{
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        color: palette.text,
      }}
    >
      <div
        className="px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono"
        style={{
          backgroundColor: palette.headerBg,
          borderBottom: `1px solid ${palette.border}`,
          color: palette.muted,
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Code2 className="w-3 h-3 shrink-0" />
          <span className="truncate font-medium" style={{ color: palette.text }}>
            {title || (language ? `snippet.${language}` : 'snippet.txt')}
          </span>
          {language && (
            <span className="opacity-70 shrink-0">· {language}</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline opacity-65">Read-only</span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-white/10 cursor-pointer transition-colors"
            style={{ color: copied ? '#34D399' : palette.text }}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <pre
        className={`p-3 font-mono ${compact ? 'text-[10px]' : 'text-xs'} leading-relaxed overflow-x-auto saasto-scrollbar`}
        style={{
          whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
          wordBreak: wordWrap ? 'break-word' : 'normal',
        }}
      >
        <code>
          {visibleLines.map((line, i) => (
            <div key={i} className="flex">
              {showLineNumbers && (
                <span
                  className="select-none pr-3 text-right shrink-0 tabular-nums"
                  style={{
                    color: palette.lineNum,
                    minWidth: allLines.length >= 10 ? 28 : 20,
                  }}
                >
                  {i + 1}
                </span>
              )}
              <span className="flex-1 min-w-0">
                <HighlightedCodeLine line={line} palette={palette} />
              </span>
            </div>
          ))}
        </code>
      </pre>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="w-full py-1.5 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer hover:bg-white/5 transition-colors"
          style={{
            borderTop: `1px solid ${palette.border}`,
            color: palette.muted,
          }}
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3 h-3" />
              Collapse ({allLines.length} lines)
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              Show all {allLines.length} lines
            </>
          )}
        </button>
      )}
    </div>
  );
}

export function MessageTextContent({
  text,
  isMineBubble,
  mentionClass,
}: {
  text: string;
  isMineBubble: boolean;
  mentionClass: string;
}) {
  const parts = text.split(/(https?:\/\/[^\s<>()]+|@[a-zA-Z0-9_]+)/g);
  return (
    <p
      className={`text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
        isMineBubble ? 'text-current' : 'text-zinc-800 dark:text-zinc-200'
      }`}
    >
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith('@') && part.length > 1) {
          return (
            <span
              key={idx}
              className={`px-1 rounded font-medium ${
                isMineBubble ? 'bg-white/20 text-current' : mentionClass
              }`}
            >
              {part}
            </span>
          );
        }
        if (isSafeHttpUrl(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline underline-offset-2 break-all ${
                isMineBubble
                  ? 'text-current decoration-white/60 hover:decoration-white'
                  : 'text-[#E11D58] dark:text-[#FF5C8D] hover:opacity-80'
              }`}
            >
              {part}
            </a>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </p>
  );
}
