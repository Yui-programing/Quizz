interface FormattedTextProps {
  text: string;
  className?: string;
  compact?: boolean;
}

type Segment =
  | { kind: 'text'; content: string }
  | { kind: 'code'; content: string };

const CODE_LINE_HINT =
  /^(?:import\s+|from\s+\S+\s+import|def\s+|for\s+\w+\s+in\s+|model\s*=|loss_fn\s*=|optimizer\s*=|\[\[|#\s)/;

function splitCodeSegments(raw: string): Segment[] {
  const fenceRegex = /```(?:\w+)?\n?([\s\S]*?)```/g;
  const matches = [...raw.matchAll(fenceRegex)];

  if (matches.length > 0) {
    const segments: Segment[] = [];
    let cursor = 0;
    for (const m of matches) {
      const start = m.index ?? 0;
      if (start > cursor) {
        const prose = raw.slice(cursor, start).trim();
        if (prose) segments.push({ kind: 'text', content: prose });
      }
      const code = m[1].replace(/^\n+|\n+$/g, '');
      if (code) segments.push({ kind: 'code', content: code });
      cursor = start + m[0].length;
    }
    if (cursor < raw.length) {
      const tail = raw.slice(cursor).trim();
      if (tail) segments.push({ kind: 'text', content: tail });
    }
    return segments;
  }

  // Fallback tự động phát hiện khối code cho các file PDF khác chưa được bọc dấu ```
  const lines = raw.split('\n');
  if (lines.length >= 2 && lines.some((l) => CODE_LINE_HINT.test(l.trim()))) {
    const segments: Segment[] = [];
    let buf: string[] = [];
    let mode: 'text' | 'code' = CODE_LINE_HINT.test(lines[0].trim())
      ? 'code'
      : 'text';

    const flush = () => {
      const content = buf.join('\n').trim();
      if (content) segments.push({ kind: mode, content });
      buf = [];
    };

    for (const line of lines) {
      const looksLikeCode =
        CODE_LINE_HINT.test(line.trim()) ||
        (mode === 'code' && (/^\s{2,}/.test(line) || line.trim() === ''));
      const nextMode: 'text' | 'code' = looksLikeCode ? 'code' : 'text';
      if (nextMode !== mode) {
        flush();
        mode = nextMode;
      }
      buf.push(line);
    }
    flush();
    return segments;
  }

  return [{ kind: 'text', content: raw }];
}

export function FormattedText({
  text,
  className = '',
  compact = false,
}: FormattedTextProps) {
  const segments = splitCodeSegments(text);

  return (
    <div className={className}>
      {segments.map((seg, idx) =>
        seg.kind === 'code' ? (
          <pre
            key={idx}
            className={`${
              compact
                ? 'my-1.5 px-2.5 py-2 text-[11.5px] sm:px-3 sm:text-xs'
                : 'my-3 px-3 py-2.5 text-xs sm:px-4 sm:py-3 sm:text-sm'
            } max-w-full overflow-x-auto rounded-lg border border-[#2D384B] bg-[#1E2633] font-mono leading-relaxed text-[#E2E8F0]`}
          >
            <code>{seg.content}</code>
          </pre>
        ) : (
          <p key={idx} className="whitespace-pre-line">
            {seg.content}
          </p>
        )
      )}
    </div>
  );
}
