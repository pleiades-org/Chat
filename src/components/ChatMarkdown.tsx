import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import type { Components } from 'react-markdown';

const sharedClasses = {
  root: 'text-text-primary leading-relaxed break-words',
  p: 'whitespace-pre-wrap my-0.5 first:mt-0 last:mb-0',
  strong: 'font-semibold text-text-primary',
  em: 'italic',
  code: 'px-1.5 py-0.5 rounded bg-oled-bg border border-oled-border text-sm font-mono text-text-primary',
  pre: 'my-2 p-3 rounded-lg bg-oled-bg border border-oled-border overflow-x-auto',
  preCode: 'block text-sm font-mono text-text-primary p-0 bg-transparent border-none',
  a: 'text-accent hover:underline break-all',
  ul: 'my-1.5 pl-5 list-disc space-y-0.5',
  ol: 'my-1.5 pl-5 list-decimal space-y-0.5',
  li: 'my-0',
  blockquote: 'border-l-2 border-oled-border pl-3 my-1.5 text-text-secondary italic',
  h1: 'text-lg font-bold mt-2 mb-1 first:mt-0',
  h2: 'text-base font-bold mt-2 mb-1 first:mt-0',
  h3: 'text-sm font-bold mt-1.5 mb-0.5 first:mt-0',
  hr: 'border-oled-border my-2',
};

const components: Components = {
  p: ({ children }) => <span className={sharedClasses.p}>{children}</span>,
  strong: ({ children }) => <strong className={sharedClasses.strong}>{children}</strong>,
  em: ({ children }) => <em className={sharedClasses.em}>{children}</em>,
  code: ({ className, children, ...props }) => {
    const isBlock = className?.includes('language-');
    if (isBlock) {
      return (
        <code className={sharedClasses.preCode} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code className={sharedClasses.code} {...props}>
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className={sharedClasses.pre}>
      {children}
    </pre>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={sharedClasses.a}>
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className={sharedClasses.ul}>{children}</ul>,
  ol: ({ children }) => <ol className={sharedClasses.ol}>{children}</ol>,
  li: ({ children }) => <li className={sharedClasses.li}>{children}</li>,
  blockquote: ({ children }) => <blockquote className={sharedClasses.blockquote}>{children}</blockquote>,
  h1: ({ children }) => <div className={sharedClasses.h1}>{children}</div>,
  h2: ({ children }) => <div className={sharedClasses.h2}>{children}</div>,
  h3: ({ children }) => <div className={sharedClasses.h3}>{children}</div>,
  hr: () => <hr className={sharedClasses.hr} />,
};

interface ChatMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Renders markdown for chat messages with OLED theme styling.
 * Supports GFM (tables, strikethrough, autolinks) and is sanitized for XSS.
 */
export default function ChatMarkdown({ content, className = '' }: ChatMarkdownProps) {
  if (!content || typeof content !== 'string') return null;
  return (
    <div className={`${sharedClasses.root} ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
