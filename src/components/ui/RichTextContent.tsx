import React, { useMemo } from 'react';
import { sanitizeRichHtml } from '../../utils/richText';

interface RichTextContentProps {
  html?: string | null;
  fallback?: string;
  inline?: boolean;
  className?: string;
}

/**
 * Renderiza contenido HTML enriquecido (o texto plano legado) de forma segura contra XSS.
 * - `inline={true}`: para títulos (curso, sección, lección) dentro de encabezados o tarjetas.
 * - `inline={false}` (por defecto): para descripciones, notas y artículos multilínea.
 */
export const RichTextContent: React.FC<RichTextContentProps> = ({
  html,
  fallback = '',
  inline = false,
  className = '',
}) => {
  const sanitizedHtml = useMemo(() => {
    const clean = sanitizeRichHtml(html, { inline });
    if (clean) return clean;
    return fallback ? sanitizeRichHtml(fallback, { inline }) : '';
  }, [html, fallback, inline]);

  if (!sanitizedHtml) return null;

  if (inline) {
    return (
      <span
        className={`openlms-rte-content-inline ${className}`}
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />
    );
  }

  return (
    <div
      className={`openlms-rte-content break-words ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
};
