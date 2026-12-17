import React, { useMemo } from 'react';
import { sanitizeRichHtml } from '../../utils/richText';

interface RichTextContentProps {
  html?: string | null;
  fallback?: string;
  className?: string;
}

/**
 * Renderiza contenido HTML enriquecido (o texto plano legado) de forma segura contra XSS.
 */
export const RichTextContent: React.FC<RichTextContentProps> = ({
  html,
  fallback = '',
  className = '',
}) => {
  const sanitizedHtml = useMemo(() => {
    const clean = sanitizeRichHtml(html);
    if (clean) return clean;
    return fallback ? sanitizeRichHtml(fallback) : '';
  }, [html, fallback]);

  if (!sanitizedHtml) return null;

  return (
    <div
      className={`openlms-rte-content break-words ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
};
