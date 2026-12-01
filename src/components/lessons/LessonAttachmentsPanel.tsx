import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Paperclip,
  Presentation,
  X,
} from 'lucide-react';
import { formatFileSizeBytes } from '../../services/hybridFileService';
import type { LessonAttachment, LessonAttachmentCategory } from '../../types/database';

interface LessonAttachmentsPanelProps {
  attachments?: LessonAttachment[] | null;
  isLight?: boolean;
  compact?: boolean;
}

const OFFICE_EXTENSIONS = ['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'];

function getFileExtension(fileName: string): string {
  return fileName.includes('.')
    ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase()
    : '';
}

export function getAttachmentCategoryMeta(category: LessonAttachmentCategory, fileName = '') {
  const ext = getFileExtension(fileName).toUpperCase();
  const neutralBadge =
    'bg-[var(--bg-surface-2)] text-[var(--text-primary)] border-[var(--border-subtle)]';
  switch (category) {
    case 'video':
      return { label: ext || 'VIDEO', Icon: Film, badgeClass: neutralBadge };
    case 'pdf':
      return { label: 'PDF', Icon: FileText, badgeClass: 'status-badge-error' };
    case 'presentation':
      return { label: ext || 'PPT', Icon: Presentation, badgeClass: 'status-badge-warning' };
    case 'document':
      return { label: ext || 'DOC', Icon: FileText, badgeClass: neutralBadge };
    case 'spreadsheet':
      return { label: ext || 'XLSX', Icon: FileSpreadsheet, badgeClass: 'status-badge-success' };
    case 'archive':
      return { label: ext || 'ZIP', Icon: FileArchive, badgeClass: neutralBadge };
    case 'image':
      return { label: ext || 'IMG', Icon: ImageIcon, badgeClass: neutralBadge };
    default:
      return { label: ext || 'ARCHIVO', Icon: Paperclip, badgeClass: neutralBadge };
  }
}

function canPreviewAttachment(att: LessonAttachment): boolean {
  if (att.file_category === 'archive') return false;
  if (['pdf', 'video', 'image'].includes(att.file_category)) return true;
  const ext = getFileExtension(att.file_name);
  if (OFFICE_EXTENSIONS.includes(ext)) return true;
  if (['txt', 'md', 'csv', 'json'].includes(ext)) return true;
  return false;
}

export const LessonAttachmentsPanel: React.FC<LessonAttachmentsPanelProps> = ({
  attachments,
  isLight = false,
  compact = false,
}) => {
  const [previewItem, setPreviewItem] = useState<LessonAttachment | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const list = attachments || [];
  if (list.length === 0) return null;

  const handleDownload = async (att: LessonAttachment) => {
    setDownloadingId(att.id);
    try {
      const response = await fetch(att.file_url);
      if (!response.ok) throw new Error('HTTP error');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = att.file_name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      const link = document.createElement('a');
      link.href = att.file_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = att.file_name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingId(null);
    }
  };

  const renderPreviewBody = (att: LessonAttachment) => {
    const ext = getFileExtension(att.file_name);
    const isOffice = OFFICE_EXTENSIONS.includes(ext);

    if (att.file_category === 'video') {
      return (
        <div className="rounded-2xl overflow-hidden bg-black border border-white/10 aspect-video">
          <video
            src={att.file_url}
            controls
            autoPlay
            playsInline
            preload="metadata"
            className="w-full h-full object-contain"
          />
        </div>
      );
    }

    if (att.file_category === 'image') {
      return (
        <div className="flex items-center justify-center bg-black/50 rounded-2xl border border-white/10 p-3">
          <img
            src={att.file_url}
            alt={att.file_name}
            className="max-h-[70vh] w-auto max-w-full object-contain rounded-xl"
          />
        </div>
      );
    }

    if (att.file_category === 'pdf') {
      return (
        <div className="space-y-3">
          <iframe
            src={att.file_url}
            title={att.file_name}
            className="w-full h-[68vh] rounded-2xl border border-white/10 bg-white"
          />
          <p className="text-xs text-[var(--text-secondary)] text-center">
            Si tu navegador bloquea el visor PDF integrado, usa el botón{' '}
            <strong className="text-[var(--text-primary)]">Descargar</strong> o{' '}
            <strong className="text-[var(--text-primary)]">Abrir en pestaña nueva</strong>.
          </p>
        </div>
      );
    }

    if (isOffice) {
      const officeEmbedUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
        att.file_url
      )}`;
      return (
        <div className="space-y-3">
          <iframe
            src={officeEmbedUrl}
            title={att.file_name}
            className="w-full h-[68vh] rounded-2xl border border-[var(--border-subtle)] bg-white"
          />
          <p className="text-xs text-[var(--text-secondary)] text-center">
            Vista previa generada con Microsoft Office Web Viewer. Si tarda en cargar o deseas editarlo localmente, descárgalo directamente.
          </p>
        </div>
      );
    }

    return (
      <iframe
        src={att.file_url}
        title={att.file_name}
        className="w-full h-[62vh] rounded-2xl border border-[var(--border-subtle)] bg-white"
      />
    );
  };

  return (
    <>
      <div
        className={`rounded-2xl glass-card transition ${
          compact ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-4'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl glass-pill flex items-center justify-center text-[var(--text-primary)]">
              <Paperclip className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                Materiales y Recursos de la Lección ({list.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Archivos complementarios listos para previsualizar o descargar
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          {list.map((att) => {
            const meta = getAttachmentCategoryMeta(att.file_category, att.file_name);
            const Icon = meta.Icon;
            const previewable = canPreviewAttachment(att);
            return (
              <div
                key={att.id}
                className="p-3 sm:p-3.5 rounded-2xl openlms-surface-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p
                      className="text-xs sm:text-sm font-semibold truncate text-[var(--text-primary)]"
                      title={att.file_name}
                    >
                      {att.file_name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {formatFileSizeBytes(att.file_size_bytes)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {previewable && (
                    <button
                      type="button"
                      onClick={() => setPreviewItem(att)}
                      className="touch-target px-3.5 py-2 rounded-full apple-btn-primary text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver / Abrir</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={downloadingId === att.id}
                    onClick={() => handleDownload(att)}
                    className="touch-target px-3.5 py-2 rounded-full apple-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {downloadingId === att.id ? 'Descargando...' : 'Descargar'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal limpio de previsualización de adjunto (Pantalla completa fluida en móvil/plegable) */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-[96vw] h-[88dvh] sm:h-auto sm:max-h-[92dvh] max-w-5xl rounded-2xl sm:rounded-3xl openlms-surface-1 border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 sm:px-5 py-3 sm:py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 sm:gap-4 bg-[var(--bg-surface-2)] shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] truncate">
                  Vista previa de recurso adjunto ·{' '}
                  {formatFileSizeBytes(previewItem.file_size_bytes)}
                </p>
                <h4 className="text-xs sm:text-base font-semibold text-[var(--text-primary)] truncate">
                  {previewItem.file_name}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <a
                  href={previewItem.file_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target px-2.5 sm:px-3 py-1.5 rounded-full apple-btn-secondary text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                  aria-label="Abrir en pestaña"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Abrir en pestaña</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleDownload(previewItem)}
                  className="touch-target px-3 sm:px-3.5 py-1.5 rounded-full apple-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden min-[380px]:inline">Descargar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="touch-target p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition flex items-center justify-center"
                  aria-label="Cerrar vista previa"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-5 flex-1 overflow-y-auto">{renderPreviewBody(previewItem)}</div>
          </div>
        </div>
      )}
    </>
  );
};
