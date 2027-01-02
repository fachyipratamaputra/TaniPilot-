import React from 'react';

interface FormattedAiMessageProps {
  text: string;
}

/**
 * Merender teks jawaban asisten dengan rapi (paragraf, bold **teks**, daftar poin/angka)
 * secara aman menggunakan elemen React murni tanpa dangerouslySetInnerHTML.
 */
function renderInlineContent(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[#1F2D24]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (/^https?:\/\//.test(part)) {
      const cleaned = part.replace(/[.,;]+$/, '');
      const trailing = part.slice(cleaned.length);
      return (
        <React.Fragment key={`${keyPrefix}-l-${idx}`}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-[#245B35] underline hover:text-[#15572e]"
          >
            {cleaned}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

function renderInlineBold(line: string, keyPrefix: string): React.ReactNode[] {
  return renderInlineContent(line, keyPrefix);
}

export const FormattedAiMessage: React.FC<FormattedAiMessageProps> = ({ text }) => {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyIdx: number) => {
    if (!listBuffer) return;
    const { ordered, items } = listBuffer;
    if (ordered) {
      blocks.push(
        <ol key={`ol-${keyIdx}`} className="my-1.5 ml-5 list-decimal space-y-1 text-sm text-slate-800">
          {items.map((item, i) => (
            <li key={`oli-${keyIdx}-${i}`}>{renderInlineBold(item, `oli-${keyIdx}-${i}`)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={`ul-${keyIdx}`} className="my-1.5 ml-5 list-disc space-y-1 text-sm text-slate-800">
          {items.map((item, i) => (
            <li key={`uli-${keyIdx}-${i}`}>{renderInlineBold(item, `uli-${keyIdx}-${i}`)}</li>
          ))}
        </ul>,
      );
    }
    listBuffer = null;
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList(index);
      return;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList(index);
      blocks.push(
        <p key={`h-${index}`} className="mt-2.5 mb-1 text-sm font-bold text-[#1F2D24]">
          {renderInlineBold(headingMatch[1], `h-${index}`)}
        </p>,
      );
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listBuffer || listBuffer.ordered) {
        flushList(index);
        listBuffer = { ordered: false, items: [] };
      }
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (!listBuffer || !listBuffer.ordered) {
        flushList(index);
        listBuffer = { ordered: true, items: [] };
      }
      listBuffer.items.push(orderedMatch[1]);
      return;
    }

    flushList(index);
    blocks.push(
      <p key={`p-${index}`} className="my-1 text-sm leading-relaxed text-slate-800">
        {renderInlineBold(trimmed, `p-${index}`)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
};
