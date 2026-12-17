import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Type,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { FontSizeExtension } from './tiptapFontSize';
import {
  normalizeInlineRichOutput,
  stripHtmlToPlainText,
  toEditorInitialHtml,
} from '../../utils/richText';

interface RichTextEditorProps {
  id?: string;
  variant?: 'full' | 'inline';
  value: string;
  onChange: (html: string) => void;
  onSubmitEnter?: () => void;
  onEscapeKey?: () => void;
  placeholder?: string;
  minHeightClassName?: string;
  ariaLabel?: string;
}

const FONT_FAMILY_OPTIONS = [
  { label: 'Sistema', value: '' },
  { label: 'Calibri', value: 'Calibri, "Segoe UI", sans-serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Courier New / Mono', value: '"Courier New", "JetBrains Mono", ui-monospace, monospace' },
];

const FONT_SIZE_STEPS = [
  '10px',
  '12px',
  '14px',
  '16px',
  '18px',
  '20px',
  '24px',
  '28px',
  '32px',
  '36px',
];

const QUICK_TEXT_SWATCHES = [
  { label: 'Principal', cssVar: '--rte-swatch-1' },
  { label: 'Gris', cssVar: '--rte-swatch-2' },
  { label: 'Verde', cssVar: '--rte-swatch-3' },
  { label: 'Ámbar', cssVar: '--rte-swatch-4' },
  { label: 'Rojo', cssVar: '--rte-swatch-5' },
  { label: 'Azul', cssVar: '--rte-swatch-6' },
  { label: 'Cian', cssVar: '--rte-swatch-7' },
  { label: 'Violeta', cssVar: '--rte-swatch-8' },
];

const QUICK_HIGHLIGHT_SWATCHES = [
  { label: 'Amarillo', cssVar: '--rte-hl-1' },
  { label: 'Verde', cssVar: '--rte-hl-2' },
  { label: 'Celeste', cssVar: '--rte-hl-3' },
  { label: 'Coral', cssVar: '--rte-hl-4' },
  { label: 'Lavanda', cssVar: '--rte-hl-5' },
  { label: 'Neutro', cssVar: '--rte-hl-6' },
];

function resolveCssVarColor(cssVar: string): string {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
}

function getSteppedFontSize(currentSize: string, delta: 1 | -1): string {
  const currentIdx = FONT_SIZE_STEPS.indexOf(currentSize);
  if (currentIdx === -1) {
    // Base predeterminada ~16px (índice 3)
    const fallbackIdx = Math.min(
      FONT_SIZE_STEPS.length - 1,
      Math.max(0, 3 + delta)
    );
    return FONT_SIZE_STEPS[fallbackIdx];
  }
  const nextIdx = Math.min(
    FONT_SIZE_STEPS.length - 1,
    Math.max(0, currentIdx + delta)
  );
  return FONT_SIZE_STEPS[nextIdx];
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  id,
  variant = 'full',
  value,
  onChange,
  onSubmitEnter,
  onEscapeKey,
  placeholder = 'Escribe contenido con formato visual...',
  minHeightClassName,
  ariaLabel = 'Editor de texto enriquecido',
}) => {
  const isInline = variant === 'inline';
  const resolvedMinHeight =
    minHeightClassName || (isInline ? 'min-h-[40px]' : 'min-h-[140px]');

  const shellRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const onSubmitEnterRef = useRef(onSubmitEnter);
  const onEscapeKeyRef = useRef(onEscapeKey);
  onSubmitEnterRef.current = onSubmitEnter;
  onEscapeKeyRef.current = onEscapeKey;

  const [, setSelectionTick] = useState(0);
  const [inlineToolbarOpen, setInlineToolbarOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'textColor' | 'highlight' | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
        heading: isInline ? false : { levels: [1, 2, 3] },
        bulletList: isInline ? false : {},
        orderedList: isInline ? false : {},
        blockquote: isInline ? false : {},
        horizontalRule: false,
        hardBreak: isInline ? false : {},
      }),
      TextStyle,
      Color.configure({ types: ['textStyle'] }),
      FontFamily.configure({ types: ['textStyle'] }),
      FontSizeExtension,
      Underline,
      Highlight.configure({ multicolor: true }),
      ...(!isInline
        ? [
            TextAlign.configure({
              types: ['heading', 'paragraph'],
            }),
          ]
        : []),
    ],
    content: toEditorInitialHtml(value, { inline: isInline }),
    editorProps: {
      attributes: {
        id: id || '',
        role: 'textbox',
        'aria-multiline': isInline ? 'false' : 'true',
        'aria-label': ariaLabel,
        class: isInline
          ? `px-3.5 py-2 pr-12 text-sm ${resolvedMinHeight}`
          : `px-3.5 py-3 text-xs sm:text-sm ${resolvedMinHeight}`,
      },
      handleKeyDown: (_view, event) => {
        if (isInline && event.key === 'Enter') {
          event.preventDefault();
          onSubmitEnterRef.current?.();
          return true;
        }
        if (isInline && event.key === 'Escape') {
          onEscapeKeyRef.current?.();
          return false;
        }
        return false;
      },
    },
    onFocus: () => {
      if (isInline) {
        setInlineToolbarOpen(true);
      }
    },
    onUpdate: ({ editor: activeEditor }) => {
      const rawHtml = activeEditor.getHTML();
      const nextValue = isInline
        ? normalizeInlineRichOutput(rawHtml)
        : stripHtmlToPlainText(rawHtml).length > 0
        ? rawHtml
        : '';
      lastEmittedRef.current = nextValue;
      onChange(nextValue);
      setSelectionTick((t) => t + 1);
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
  });

  // Cerrar menús de color/resaltado y barra inline al hacer clic fuera
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        if (isInline) {
          setInlineToolbarOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isInline]);

  // Sincronizar cuando el padre cambia de curso, sección o lección en edición
  useEffect(() => {
    if (!editor) return;
    const incoming = value || '';
    if (incoming === lastEmittedRef.current) return;

    const normalized = toEditorInitialHtml(incoming, { inline: isInline });
    if (editor.getHTML() !== normalized) {
      editor.commands.setContent(normalized || '', { emitUpdate: false });
    }
    lastEmittedRef.current = incoming;
  }, [value, editor, isInline]);

  if (!editor) {
    return (
      <div
        className={`rounded-2xl openlms-rte-shell ${resolvedMinHeight} animate-pulse`}
        aria-busy="true"
      />
    );
  }

  const currentTextStyle = editor.getAttributes('textStyle') as {
    fontFamily?: string;
    fontSize?: string;
    color?: string;
  };
  const currentHighlight = editor.getAttributes('highlight') as { color?: string };

  const activeFontFamily = currentTextStyle.fontFamily || '';
  const activeFontSize = currentTextStyle.fontSize || '';
  const activeTextColor = currentTextStyle.color || '';
  const activeHighlightColor = currentHighlight.color || '';
  const nativeColorPickerValue = activeTextColor.startsWith('#')
    ? activeTextColor
    : resolveCssVarColor('--text-primary') || '';

  const activeHeadingLevel = editor.isActive('heading', { level: 1 })
    ? '1'
    : editor.isActive('heading', { level: 2 })
    ? '2'
    : editor.isActive('heading', { level: 3 })
    ? '3'
    : '0';

  const isEmpty = stripHtmlToPlainText(editor.getHTML()).length === 0;

  const toolBtnClass = (isActive: boolean) =>
    `min-h-[30px] min-w-[30px] px-1.5 py-1 rounded-lg inline-flex items-center justify-center text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] disabled:opacity-40 ${
      isActive ? 'openlms-rte-btn-active' : 'openlms-rte-btn'
    }`;

  const preventBlur = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const renderColorControls = () => (
    <div className="inline-flex items-center gap-1 relative">
      {/* Botón Color de Texto estilo Word (con barra indicadora de color) */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() =>
            setOpenMenu((prev) => (prev === 'textColor' ? null : 'textColor'))
          }
          aria-label="Color de texto"
          title="Color de texto"
          aria-expanded={openMenu === 'textColor'}
          className={toolBtnClass(openMenu === 'textColor' || Boolean(activeTextColor))}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-[11px] font-bold">A</span>
            <span
              className="w-3.5 h-1 rounded-full mt-0.5"
              style={{
                backgroundColor: activeTextColor || 'var(--text-primary)',
              }}
            />
          </span>
        </button>

        {openMenu === 'textColor' && (
          <div className="absolute left-0 top-full mt-1.5 z-40 w-56 max-w-[85vw] rounded-2xl glass-dropdown p-3 space-y-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Color de fuente
              </span>
              <button
                type="button"
                onMouseDown={preventBlur}
                onClick={() => {
                  editor.chain().focus().unsetColor().run();
                  setOpenMenu(null);
                }}
                className="text-[11px] font-semibold text-[var(--text-primary)] hover:underline inline-flex items-center gap-1"
              >
                <Eraser className="w-3 h-3" />
                <span>Restablecer</span>
              </button>
            </div>

            <div className="grid grid-cols-8 gap-1.5">
              {QUICK_TEXT_SWATCHES.map((swatch) => (
                <button
                  key={swatch.cssVar}
                  type="button"
                  onMouseDown={preventBlur}
                  aria-label={`Color ${swatch.label}`}
                  title={swatch.label}
                  onClick={() => {
                    const resolved = resolveCssVarColor(swatch.cssVar);
                    if (resolved) {
                      editor.chain().focus().setColor(resolved).run();
                    }
                    setOpenMenu(null);
                  }}
                  className="w-5 h-5 rounded-full border border-[var(--border-strong)] transition-transform hover:scale-110"
                  style={{ backgroundColor: `var(${swatch.cssVar})` }}
                />
              ))}
            </div>

            <label className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] cursor-pointer">
              <span>Color personalizado</span>
              <input
                type="color"
                aria-label="Selector personalizado de color de texto"
                value={nativeColorPickerValue}
                onChange={(e) => {
                  editor.chain().focus().setColor(e.target.value).run();
                }}
                className="w-7 h-6 rounded border border-[var(--border-strong)] bg-transparent cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>

      {/* Botón Resaltado / Marcador estilo Word */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() =>
            setOpenMenu((prev) => (prev === 'highlight' ? null : 'highlight'))
          }
          aria-label="Color de resaltado"
          title="Color de resaltado"
          aria-expanded={openMenu === 'highlight'}
          className={toolBtnClass(openMenu === 'highlight' || editor.isActive('highlight'))}
        >
          <span className="flex flex-col items-center leading-none">
            <Highlighter className="w-3 h-3" />
            <span
              className="w-3.5 h-1 rounded-full mt-0.5"
              style={{
                backgroundColor: activeHighlightColor || 'var(--rte-hl-1)',
              }}
            />
          </span>
        </button>

        {openMenu === 'highlight' && (
          <div className="absolute left-0 top-full mt-1.5 z-40 w-52 max-w-[85vw] rounded-2xl glass-dropdown p-3 space-y-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Resaltado
              </span>
              <button
                type="button"
                onMouseDown={preventBlur}
                onClick={() => {
                  editor.chain().focus().unsetHighlight().run();
                  setOpenMenu(null);
                }}
                className="text-[11px] font-semibold text-[var(--text-primary)] hover:underline inline-flex items-center gap-1"
              >
                <Eraser className="w-3 h-3" />
                <span>Sin resaltado</span>
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {QUICK_HIGHLIGHT_SWATCHES.map((swatch) => (
                <button
                  key={swatch.cssVar}
                  type="button"
                  onMouseDown={preventBlur}
                  aria-label={`Resaltar ${swatch.label}`}
                  title={swatch.label}
                  onClick={() => {
                    const resolved = resolveCssVarColor(swatch.cssVar);
                    if (resolved) {
                      editor.chain().focus().setHighlight({ color: resolved }).run();
                    }
                    setOpenMenu(null);
                  }}
                  className="w-6 h-6 rounded-lg border border-[var(--border-strong)] transition-transform hover:scale-110"
                  style={{ backgroundColor: `var(${swatch.cssVar})` }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderRibbonToolbar = () => (
    <div
      role="toolbar"
      aria-label={`Barra de herramientas de ${ariaLabel}`}
      className="openlms-rte-toolbar px-2 py-2 flex flex-wrap items-center gap-1"
    >
      {/* GRUPO 1: Fuente (Tipografía + Tamaño + A+ / A-) */}
      <div className="inline-flex items-center gap-1 flex-wrap">
        <select
          aria-label="Tipo de letra"
          title="Tipo de letra"
          value={activeFontFamily}
          onChange={(e) => {
            const nextFont = e.target.value;
            if (!nextFont) {
              editor.chain().focus().unsetFontFamily().run();
            } else {
              editor.chain().focus().setFontFamily(nextFont).run();
            }
          }}
          className="h-8 px-2 rounded-lg openlms-input text-[11px] sm:text-xs font-medium max-w-[125px] sm:max-w-[148px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
        >
          {FONT_FAMILY_OPTIONS.map((opt) => (
            <option key={opt.label} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Tamaño de letra"
          title="Tamaño de letra"
          value={activeFontSize}
          onChange={(e) => {
            const nextSize = e.target.value;
            if (!nextSize) {
              editor.chain().focus().unsetFontSize().run();
            } else {
              editor.chain().focus().setFontSize(nextSize).run();
            }
          }}
          className="h-8 px-1.5 rounded-lg openlms-input text-[11px] sm:text-xs font-medium w-[72px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
        >
          <option value="">Tam.</option>
          {FONT_SIZE_STEPS.map((sz) => (
            <option key={sz} value={sz}>
              {sz}
            </option>
          ))}
        </select>

        {!isInline && (
          <>
            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() =>
                editor.chain().focus().setFontSize(getSteppedFontSize(activeFontSize, 1)).run()
              }
              aria-label="Aumentar tamaño de fuente"
              title="Aumentar tamaño (A+)"
              className={toolBtnClass(false)}
            >
              <span className="text-[11px] font-bold">A+</span>
            </button>
            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() =>
                editor.chain().focus().setFontSize(getSteppedFontSize(activeFontSize, -1)).run()
              }
              aria-label="Disminuir tamaño de fuente"
              title="Disminuir tamaño (A-)"
              className={toolBtnClass(false)}
            >
              <span className="text-[11px] font-bold">A-</span>
            </button>
          </>
        )}
      </div>

      <span
        className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
        aria-hidden="true"
      />

      {/* GRUPO 2: Estilo de carácter */}
      <div className="inline-flex items-center gap-0.5">
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => editor.chain().focus().toggleBold().run()}
          aria-label="Negrita"
          title="Negrita (Ctrl+B)"
          aria-pressed={editor.isActive('bold')}
          className={toolBtnClass(editor.isActive('bold'))}
        >
          <Bold className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          aria-label="Cursiva"
          title="Cursiva (Ctrl+I)"
          aria-pressed={editor.isActive('italic')}
          className={toolBtnClass(editor.isActive('italic'))}
        >
          <Italic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          aria-label="Subrayado"
          title="Subrayado (Ctrl+U)"
          aria-pressed={editor.isActive('underline')}
          className={toolBtnClass(editor.isActive('underline'))}
        >
          <UnderlineIcon className="w-3.5 h-3.5" />
        </button>

        {!isInline && (
          <button
            type="button"
            onMouseDown={preventBlur}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            aria-label="Tachado"
            title="Tachado"
            aria-pressed={editor.isActive('strike')}
            className={toolBtnClass(editor.isActive('strike'))}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <span
        className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
        aria-hidden="true"
      />

      {/* GRUPO 3: Color estilo Word (Texto + Resaltado) */}
      {renderColorControls()}

      {/* GRUPO 4 y 5: Párrafo, estructura e historial (solo en variant="full") */}
      {!isInline && (
        <>
          <span
            className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
            aria-hidden="true"
          />

          <div className="inline-flex items-center gap-1 flex-wrap">
            <select
              aria-label="Estilo de encabezado"
              title="Estilo de párrafo o encabezado"
              value={activeHeadingLevel}
              onChange={(e) => {
                const lvl = Number(e.target.value);
                if (lvl === 0) {
                  editor.chain().focus().setParagraph().run();
                } else {
                  editor
                    .chain()
                    .focus()
                    .toggleHeading({ level: lvl as 1 | 2 | 3 })
                    .run();
                }
              }}
              className="h-8 px-2 rounded-lg openlms-input text-[11px] sm:text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
            >
              <option value="0">Normal</option>
              <option value="1">Título 1</option>
              <option value="2">Título 2</option>
              <option value="3">Título 3</option>
            </select>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
              aria-label="Alinear a la izquierda"
              title="Alinear a la izquierda"
              aria-pressed={editor.isActive({ textAlign: 'left' })}
              className={toolBtnClass(editor.isActive({ textAlign: 'left' }))}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().setTextAlign('center').run()}
              aria-label="Centrar"
              title="Centrar"
              aria-pressed={editor.isActive({ textAlign: 'center' })}
              className={toolBtnClass(editor.isActive({ textAlign: 'center' }))}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
              aria-label="Alinear a la derecha"
              title="Alinear a la derecha"
              aria-pressed={editor.isActive({ textAlign: 'right' })}
              className={toolBtnClass(editor.isActive({ textAlign: 'right' }))}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().setTextAlign('justify').run()}
              aria-label="Justificar"
              title="Justificar"
              aria-pressed={editor.isActive({ textAlign: 'justify' })}
              className={toolBtnClass(editor.isActive({ textAlign: 'justify' }))}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              aria-label="Lista con viñetas"
              title="Lista con viñetas"
              aria-pressed={editor.isActive('bulletList')}
              className={toolBtnClass(editor.isActive('bulletList'))}
            >
              <List className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              aria-label="Lista numerada"
              title="Lista numerada"
              aria-pressed={editor.isActive('orderedList')}
              className={toolBtnClass(editor.isActive('orderedList'))}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              aria-label="Cita"
              title="Cita"
              aria-pressed={editor.isActive('blockquote')}
              className={toolBtnClass(editor.isActive('blockquote'))}
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
          </div>

          <span
            className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
            aria-hidden="true"
          />

          <div className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onMouseDown={preventBlur}
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
              aria-label="Deshacer"
              title="Deshacer (Ctrl+Z)"
              className={toolBtnClass(false)}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onMouseDown={preventBlur}
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
              aria-label="Rehacer"
              title="Rehacer (Ctrl+Y)"
              className={toolBtnClass(false)}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}

      {/* Borrar todo el formato (siempre presente en full e inline) */}
      <button
        type="button"
        onMouseDown={preventBlur}
        onClick={() => {
          const chain = editor
            .chain()
            .focus()
            .unsetAllMarks()
            .unsetHighlight()
            .clearNodes();
          if (!isInline) {
            chain.unsetTextAlign();
          }
          chain.run();
        }}
        aria-label="Limpiar formato"
        title="Borrar todo el formato"
        className={toolBtnClass(false)}
      >
        <RemoveFormatting className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  return (
    <div
      ref={shellRef}
      className={`${
        isInline ? 'rounded-xl' : 'rounded-2xl'
      } openlms-rte-shell min-w-0 max-w-full relative`}
    >
      {/* En modo full: cinta fija siempre visible; en modo inline: mini barra al enfocar o pulsar "Aa" */}
      {(!isInline || inlineToolbarOpen) && (
        <div className="rounded-t-[inherit]">{renderRibbonToolbar()}</div>
      )}

      {/* Área editable */}
      <div
        className={`relative openlms-rte-editor ${
          isInline ? 'openlms-rte-editor-inline' : ''
        }`}
      >
        {isEmpty && (
          <span
            aria-hidden="true"
            className={`pointer-events-none select-none absolute ${
              isInline ? 'top-2 left-3.5 right-12 text-sm' : 'top-3 left-3.5 right-3.5 text-xs sm:text-sm'
            } text-[var(--text-secondary)] truncate`}
          >
            {placeholder}
          </span>
        )}
        <EditorContent editor={editor} />

        {/* Botón compacto "Aa" en modo inline para abrir/cerrar la mini barra de formato */}
        {isInline && (
          <button
            type="button"
            onMouseDown={preventBlur}
            onClick={() => {
              setInlineToolbarOpen((prev) => !prev);
              editor.commands.focus();
            }}
            aria-label={`Opciones de formato de ${ariaLabel}`}
            title="Formato estilo Word (Aa)"
            aria-pressed={inlineToolbarOpen}
            className={`absolute right-1.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-0.5 transition ${
              inlineToolbarOpen ? 'openlms-rte-btn-active' : 'openlms-rte-btn'
            }`}
          >
            <Type className="w-3 h-3" />
            <span>Aa</span>
          </button>
        )}
      </div>
    </div>
  );
};
