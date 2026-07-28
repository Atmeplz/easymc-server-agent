import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Shared markdown renderer for agent-produced text (chat bubbles, stream
// messages). Raw HTML is intentionally not enabled, so agent output stays
// safe. Styling follows the Material You theme tokens.
const components = {
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  h1: ({ children }) => <h1 className="text-lg font-bold mt-3 mb-1.5 first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="text-base font-bold mt-3 mb-1.5 first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="text-sm font-bold mt-2.5 mb-1 first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="text-sm font-bold mt-2 mb-1 first:mt-0">{children}</h4>,
  ul: ({ children }) => <ul className="list-disc pl-5 my-1.5 space-y-0.5">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 my-1.5 space-y-0.5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-md-primary underline hover:opacity-80">
      {children}
    </a>
  ),
  code: ({ children, className }) => {
    // Fenced blocks carry a language- class; everything else is inline code.
    const isBlock = /language-/.test(className || '');
    if (isBlock) {
      return <code className={`font-mono ${className || ''}`}>{children}</code>;
    }
    return (
      <code className="rounded bg-md-surfaceVariant/70 px-1 py-0.5 text-[0.85em] font-mono">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="bg-md-terminal text-green-200 rounded-xl p-3 my-2 overflow-x-auto text-xs font-mono leading-relaxed">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-md-primary/50 pl-3 my-1.5 text-md-outline">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-md-surfaceVariant" />,
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="text-xs border-collapse">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-md-surfaceVariant bg-md-surfaceVariant/50 px-2 py-1 font-bold text-left">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-md-surfaceVariant px-2 py-1 align-top">{children}</td>
  ),
};

export default function MarkdownText({ content }) {
  return (
    <div className="markdown-text break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
