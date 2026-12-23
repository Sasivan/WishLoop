import { useCallback, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import {
  Bold,
  Check,
  CheckSquare,
  Code,
  Columns2,
  Copy,
  Eye,
  FileText,
  Heading2,
  Italic,
  Link2,
  List,
  Minus,
  Pencil,
  Quote,
  Strikethrough,
  Table2,
} from 'lucide-react';
import { sanitizeExternalHref } from '../../utils/urlSafety';
import { CODE_THEMES, type HomeBlock } from './homeCanvasTypes';

type MdPalette = (typeof CODE_THEMES)[keyof typeof CODE_THEMES];
type MdViewMode = 'preview' | 'split' | 'write';

interface MarkdownPreviewProps {
  content: string;
  palette: MdPalette;
  fontSize?: number;
  lineHeight?: number;
  wordWrap?: boolean;
  onToggleTaskAt?: (taskIndex: number) => void;
  className?: string;
}

export function toggleMarkdownTaskLine(markdown: string, taskIndex: number): string {
  let seen = 0;
  return markdown.replace(/^(\s*[-*+]\s+\[)([ xX])(\])/gm, (match, prefix, state, suffix) => {
    const current = seen++;
    if (current !== taskIndex) return match;
    const nextState = state.toLowerCase() === 'x' ? ' ' : 'x';
    return `${prefix}${nextState}${suffix}`;
  });
}

function isLightPalette(palette: MdPalette): boolean {
  const hex = palette.bg.replace('#', '');
  if (hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

export function MarkdownPreview({
  content,
  palette,
  fontSize = 13,
  lineHeight = 1.6,
  wordWrap = true,
  onToggleTaskAt,
  className = '',
}: MarkdownPreviewProps) {
  const light = isLightPalette(palette);
  const checkboxCounter = { current: 0 };

  if (!content.trim()) {
    return (
      <div
        className={`text-xs italic select-none ${className}`}
        style={{ color: palette.muted }}
      >
        Empty Markdown note. Switch to Write mode to start typing headings, checklists, tables, or notes.
      </div>
    );
  }

  const subtleSurface = light ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.055)';
  const quoteBar = light ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.22)';

  return (
    <div
      className={`min-w-0 ${wordWrap ? 'break-words' : 'overflow-x-auto'} ${className}`}
      style={{
        color: palette.text,
        fontSize,
        lineHeight,
      }}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          h1: ({ children }) => (
            <h1
              className="font-bold tracking-tight mt-2 mb-2 first:mt-0"
              style={{ fontSize: Math.round(fontSize * 1.45), lineHeight: 1.25, color: palette.text }}
            >
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2
              className="font-semibold tracking-tight mt-3 mb-1.5 pb-1 first:mt-0"
              style={{
                fontSize: Math.round(fontSize * 1.22),
                lineHeight: 1.3,
                color: palette.text,
                borderBottom: `1px solid ${palette.border}`,
              }}
            >
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3
              className="font-semibold mt-2.5 mb-1 first:mt-0"
              style={{ fontSize: Math.round(fontSize * 1.08), lineHeight: 1.35, color: palette.text }}
            >
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          ul: ({ children, className: ulClass }) => {
            const isTask = typeof ulClass === 'string' && ulClass.includes('contains-task-list');
            return (
              <ul
                className={
                  isTask
                    ? 'space-y-1 mb-2 last:mb-0 list-none pl-0'
                    : 'list-disc pl-5 space-y-0.5 mb-2 last:mb-0'
                }
              >
                {children}
              </ul>
            );
          },
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-0.5 mb-2 last:mb-0">{children}</ol>
          ),
          li: ({ children, className: liClass }) => {
            const isTask = typeof liClass === 'string' && liClass.includes('task-list-item');
            return (
              <li className={isTask ? 'flex items-start gap-2 list-none' : 'leading-relaxed'}>
                {children}
              </li>
            );
          },
          input: ({ type, checked }) => {
            if (type !== 'checkbox') return null;
            const idx = checkboxCounter.current++;
            const isChecked = Boolean(checked);
            return (
              <input
                type="checkbox"
                checked={isChecked}
                disabled={!onToggleTaskAt}
                onChange={() => onToggleTaskAt?.(idx)}
                aria-label={`Toggle task ${idx + 1}`}
                className="mt-1 h-3.5 w-3.5 rounded accent-[#FF2469] shrink-0 cursor-pointer disabled:cursor-default"
              />
            );
          },
          blockquote: ({ children }) => (
            <blockquote
              className="pl-3 py-1 my-2 rounded-r italic"
              style={{
                borderLeft: `3px solid ${quoteBar}`,
                backgroundColor: subtleSurface,
                color: palette.muted,
              }}
            >
              {children}
            </blockquote>
          ),
          code: ({ className: codeClass, children }) => {
            const isBlock = Boolean(codeClass && codeClass.startsWith('language-'));
            if (isBlock) {
              return (
                <code className="font-mono text-[0.88em] leading-relaxed" style={{ color: palette.string }}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="font-mono text-[0.86em] px-1.5 py-0.5 rounded"
                style={{ backgroundColor: subtleSurface, color: palette.keyword }}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre
              className="p-2.5 my-2 rounded-lg overflow-x-auto font-mono saasto-scrollbar"
              style={{
                backgroundColor: palette.headerBg,
                border: `1px solid ${palette.border}`,
              }}
            >
              {children}
            </pre>
          ),
          a: ({ href, children }) => {
            const safe = sanitizeExternalHref(href);
            if (!safe) {
              return <span style={{ color: palette.muted }}>{children}</span>;
            }
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:opacity-80"
                style={{ color: '#FF4081' }}
              >
                {children}
              </a>
            );
          },
          hr: () => <hr className="my-3" style={{ borderColor: palette.border }} />,
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto saasto-scrollbar">
              <table
                className="w-full text-left border-collapse text-[0.92em]"
                style={{ borderColor: palette.border }}
              >
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th
              className="px-2 py-1.5 font-semibold"
              style={{
                backgroundColor: subtleSurface,
                border: `1px solid ${palette.border}`,
              }}
            >
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-2 py-1.5" style={{ border: `1px solid ${palette.border}` }}>
              {children}
            </td>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold" style={{ color: palette.text }}>
              {children}
            </strong>
          ),
          del: ({ children }) => (
            <del className="opacity-65" style={{ color: palette.muted }}>
              {children}
            </del>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

interface MarkdownNoteBlockProps {
  block: HomeBlock;
  interactive: boolean;
  isPreview?: boolean;
  copiedId?: string | null;
  onUpdateBlock?: (id: string, patch: Partial<HomeBlock>) => void;
  onCopyCode?: (block: HomeBlock) => void;
}

export function MarkdownNoteBlock({
  block,
  interactive,
  isPreview = false,
  copiedId,
  onUpdateBlock,
  onCopyCode,
}: MarkdownNoteBlockProps) {
  const s = block.style || {};
  const palette = CODE_THEMES[s.codeTheme || 'obsidian'] || CODE_THEMES.obsidian;
  const showHeader = s.showHeader !== false;
  const showCopy = s.showCopyButton !== false;
  const wordWrap = s.wordWrap !== false;
  const fontSize = s.fontSize ?? 13;
  const lineHeight = s.lineHeight ?? 1.6;
  const [viewMode, setViewMode] = useState<MdViewMode>(interactive ? 'split' : 'preview');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const effectiveMode: MdViewMode = interactive ? viewMode : 'preview';
  const markdownText = block.content || '';

  const applySnippet = useCallback(
    (prefix: string, suffix = '', placeholder = '') => {
      if (!onUpdateBlock) return;
      const el = textareaRef.current;
      const current = markdownText;
      if (!el) {
        onUpdateBlock(block.id, {
          content: `${current}${current && !current.endsWith('\n') ? '\n' : ''}${prefix}${placeholder}${suffix}`,
        });
        return;
      }
      const start = el.selectionStart ?? current.length;
      const end = el.selectionEnd ?? current.length;
      const selected = current.slice(start, end) || placeholder;
      const next = current.slice(0, start) + prefix + selected + suffix + current.slice(end);
      onUpdateBlock(block.id, { content: next });
      requestAnimationFrame(() => {
        el.focus();
        const cursorStart = start + prefix.length;
        el.setSelectionRange(cursorStart, cursorStart + selected.length);
      });
    },
    [block.id, markdownText, onUpdateBlock]
  );

  const handleToggleTask = useCallback(
    (taskIndex: number) => {
      if (!onUpdateBlock) return;
      const updated = toggleMarkdownTaskLine(markdownText, taskIndex);
      onUpdateBlock(block.id, { content: updated });
    },
    [block.id, markdownText, onUpdateBlock]
  );

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applySnippet('**', '**', 'bold');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applySnippet('*', '*', 'italic');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      applySnippet('  ');
    }
  };

  return (
    <div
      className="h-full flex flex-col min-h-0 overflow-hidden"
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        borderRadius: Math.max(0, (s.borderRadius ?? 12) - 1),
      }}
    >
      {showHeader && (
        <div
          className="px-3 py-2 flex items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: palette.headerBg,
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: palette.muted }} />
            {interactive ? (
              <input
                type="text"
                value={block.title || ''}
                onChange={(e) => onUpdateBlock!(block.id, { title: e.target.value })}
                placeholder="Untitled note.md"
                aria-label="Markdown note title"
                style={{ color: palette.text }}
                className="min-w-0 w-36 text-xs font-medium bg-transparent focus:outline-none truncate"
              />
            ) : (
              <span className="text-xs font-medium truncate" style={{ color: palette.text }}>
                {block.title || 'Markdown Note'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {interactive ? (
              <div
                className="inline-flex items-center rounded-md p-0.5"
                style={{ backgroundColor: 'rgba(128,128,128,0.14)' }}
                role="tablist"
                aria-label="Markdown view mode"
              >
                {(
                  [
                    { id: 'write', icon: Pencil, label: 'Write' },
                    { id: 'split', icon: Columns2, label: 'Split' },
                    { id: 'preview', icon: Eye, label: 'Preview' },
                  ] as const
                ).map(({ id, icon: Icon, label }) => {
                  const active = viewMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      title={label}
                      aria-label={label}
                      onClick={() => setViewMode(id)}
                      className="w-6 h-5 rounded flex items-center justify-center transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? '#FF2469' : 'transparent',
                        color: active ? '#FFFFFF' : palette.muted,
                      }}
                    >
                      <Icon className="w-3 h-3" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="font-mono text-[10px]" style={{ color: palette.muted }}>
                md
              </span>
            )}
            {showCopy && onCopyCode && !isPreview && (
              <button
                type="button"
                onClick={() => onCopyCode(block)}
                title="Copy Markdown"
                aria-label="Copy Markdown"
                style={{ color: palette.muted }}
                className="w-6 h-6 rounded flex items-center justify-center hover:bg-white/10 cursor-pointer"
              >
                {copiedId === block.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Notion/Obsidian Markdown Formatting Toolbar */}
      {interactive && effectiveMode !== 'preview' && (
        <div
          className="px-2 py-1 flex items-center gap-0.5 overflow-x-auto saasto-scrollbar shrink-0"
          style={{
            backgroundColor: palette.headerBg,
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          {[
            { icon: Heading2, title: 'Heading', onClick: () => applySnippet('## ', '', 'Heading') },
            { icon: Bold, title: 'Bold (Ctrl+B)', onClick: () => applySnippet('**', '**', 'bold') },
            { icon: Italic, title: 'Italic (Ctrl+I)', onClick: () => applySnippet('*', '*', 'italic') },
            { icon: Strikethrough, title: 'Strikethrough', onClick: () => applySnippet('~~', '~~', 'text') },
            { icon: List, title: 'Bullet list', onClick: () => applySnippet('- ', '', 'List item') },
            { icon: CheckSquare, title: 'Task checkbox', onClick: () => applySnippet('- [ ] ', '', 'Task') },
            { icon: Quote, title: 'Quote', onClick: () => applySnippet('> ', '', 'Quote') },
            { icon: Code, title: 'Code block', onClick: () => applySnippet('\n```\n', '\n```\n', 'snippet') },
            {
              icon: Table2,
              title: 'Table',
              onClick: () =>
                applySnippet('\n| Column | Notes |\n| --- | --- |\n| Item | Detail |\n'),
            },
            { icon: Link2, title: 'Link', onClick: () => applySnippet('[', '](https://example.com)', 'link') },
            { icon: Minus, title: 'Divider', onClick: () => applySnippet('\n---\n') },
          ].map(({ icon: Icon, title, onClick }) => (
            <button
              key={title}
              type="button"
              title={title}
              aria-label={title}
              onClick={onClick}
              style={{ color: palette.muted }}
              className="w-6 h-6 rounded flex items-center justify-center hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className={`flex-1 min-h-0 flex ${effectiveMode === 'split' ? 'divide-x' : ''}`} style={{ borderColor: palette.border }}>
        {effectiveMode !== 'preview' && (
          <textarea
            ref={textareaRef}
            value={markdownText}
            onChange={(e) => onUpdateBlock!(block.id, { content: e.target.value, language: 'md' })}
            onKeyDown={handleEditorKeyDown}
            placeholder="# Notes\n\nWrite Markdown like Notion or Obsidian...\n- [ ] Add ideas\n- [x] Compare options"
            aria-label="Markdown editor"
            spellCheck
            style={{
              backgroundColor: palette.bg,
              color: palette.text,
              fontSize: Math.max(11, fontSize - 1),
              lineHeight,
              whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
              borderColor: palette.border,
            }}
            className="flex-1 min-w-0 min-h-0 w-full resize-none p-3 font-mono focus:outline-none saasto-scrollbar"
          />
        )}

        {effectiveMode !== 'write' && (
          <div className="flex-1 min-w-0 min-h-0 overflow-auto p-3.5 saasto-scrollbar">
            <MarkdownPreview
              content={markdownText}
              palette={palette}
              fontSize={fontSize}
              lineHeight={lineHeight}
              wordWrap={wordWrap}
              onToggleTaskAt={onUpdateBlock && !isPreview ? handleToggleTask : undefined}
            />
          </div>
        )}
      </div>
    </div>
  );
}
