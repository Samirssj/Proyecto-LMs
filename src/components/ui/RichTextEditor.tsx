import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import FontFamily from '@tiptap/extension-font-family';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { FontSizeExtension } from './tiptapFontSize';
import { stripHtmlToPlainText, toEditorInitialHtml } from '../../utils/richText';

interface RichTextEditorProps {
  id?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClassName?: string;
  ariaLabel?: string;
}

const FONT_FAMILY_OPTIONS = [
  { label: 'Predeterminada (Sistema)', value: '' },
  { label: 'Arial / Sans', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia / Serif', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Monospace', value: '"JetBrains Mono", ui-monospace, monospace' },
];

const FONT_SIZE_OPTIONS = [
  { label: 'Tamaño', value: '' },
  { label: '12px', value: '12px' },
  { label: '14px', value: '14px' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
  { label: '20px', value: '20px' },
  { label: '24px', value: '24px' },
  { label: '30px', value: '30px' },
];

const QUICK_COLOR_SWATCHES = [
  { label: 'Texto principal', cssVar: '--rte-swatch-1' },
  { label: 'Gris neutro', cssVar: '--rte-swatch-2' },
  { label: 'Verde', cssVar: '--rte-swatch-3' },
  { label: 'Ámbar', cssVar: '--rte-swatch-4' },
  { label: 'Rojo', cssVar: '--rte-swatch-5' },
  { label: 'Azul', cssVar: '--rte-swatch-6' },
  { label: 'Cian', cssVar: '--rte-swatch-7' },
  { label: 'Violeta', cssVar: '--rte-swatch-8' },
];

function resolveCssVarColor(cssVar: string): string {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  id,
  value,
  onChange,
  placeholder = 'Escribe contenido con formato visual...',
  minHeightClassName = 'min-h-[140px]',
  ariaLabel = 'Editor de texto enriquecido',
}) => {
  const lastEmittedRef = useRef<string>(value || '');
  const [, setSelectionTick] = useState(0);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
      }),
      TextStyle,
      Color.configure({ types: ['textStyle'] }),
      FontFamily.configure({ types: ['textStyle'] }),
      FontSizeExtension,
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: toEditorInitialHtml(value),
    editorProps: {
      attributes: {
        id: id || '',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': ariaLabel,
        class: `px-3.5 py-3 text-xs sm:text-sm ${minHeightClassName}`,
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      const html = activeEditor.getHTML();
      const plain = stripHtmlToPlainText(html);
      const nextValue = plain.length > 0 ? html : '';
      lastEmittedRef.current = nextValue;
      onChange(nextValue);
      setSelectionTick((t) => t + 1);
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
  });

  // Sincronizar cuando el padre cambia de curso o lección en edición
  useEffect(() => {
    if (!editor) return;
    const incoming = value || '';
    if (incoming === lastEmittedRef.current) return;

    const normalized = toEditorInitialHtml(incoming);
    if (editor.getHTML() !== normalized) {
      editor.commands.setContent(normalized || '', { emitUpdate: false });
    }
    lastEmittedRef.current = incoming;
  }, [value, editor]);

  if (!editor) {
    return (
      <div
        className={`rounded-2xl openlms-rte-shell ${minHeightClassName} animate-pulse`}
        aria-busy="true"
      />
    );
  }

  const currentAttrs = editor.getAttributes('textStyle') as {
    fontFamily?: string;
    fontSize?: string;
    color?: string;
  };
  const activeFontFamily = currentAttrs.fontFamily || '';
  const activeFontSize = currentAttrs.fontSize || '';
  const activeColorValue =
    currentAttrs.color && currentAttrs.color.startsWith('#')
      ? currentAttrs.color
      : resolveCssVarColor('--text-primary') || '';

  const isEmpty = stripHtmlToPlainText(editor.getHTML()).length === 0;

  const toolBtnClass = (isActive: boolean) =>
    `min-h-[32px] min-w-[32px] px-2 py-1 rounded-lg inline-flex items-center justify-center text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] disabled:opacity-40 ${
      isActive ? 'openlms-rte-btn-active' : 'openlms-rte-btn'
    }`;

  return (
    <div className="rounded-2xl openlms-rte-shell overflow-hidden min-w-0 max-w-full">
      {/* Barra de herramientas compacta, responsive (wrap limpio desde 280px) y accesible */}
      <div
        role="toolbar"
        aria-label={`Barra de herramientas de ${ariaLabel}`}
        className="openlms-rte-toolbar px-2 py-2 flex flex-wrap items-center gap-1"
      >
        {/* Tipo de letra */}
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
          className="h-8 px-2 rounded-lg openlms-input text-[11px] sm:text-xs font-medium max-w-[140px] sm:max-w-[165px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
        >
          {FONT_FAMILY_OPTIONS.map((opt) => (
            <option key={opt.label} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Tamaño de letra */}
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
          className="h-8 px-2 rounded-lg openlms-input text-[11px] sm:text-xs font-medium w-[78px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
        >
          {FONT_SIZE_OPTIONS.map((opt) => (
            <option key={opt.label} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <span
          className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
          aria-hidden="true"
        />

        {/* Estilos de texto */}
        <button
          type="button"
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
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          aria-label="Subrayado"
          title="Subrayado (Ctrl+U)"
          aria-pressed={editor.isActive('underline')}
          className={toolBtnClass(editor.isActive('underline'))}
        >
          <UnderlineIcon className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          aria-label="Tachado"
          title="Tachado"
          aria-pressed={editor.isActive('strike')}
          className={toolBtnClass(editor.isActive('strike'))}
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <span
          className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
          aria-hidden="true"
        />

        {/* Color de texto: selector nativo + paleta rápida + restablecer */}
        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg openlms-surface-2">
          <label
            title="Elegir color personalizado"
            className="w-6 h-6 rounded-md overflow-hidden border border-[var(--border-strong)] cursor-pointer inline-flex items-center justify-center shrink-0"
          >
            <input
              type="color"
              aria-label="Selector de color de texto"
              value={activeColorValue}
              onChange={(e) => {
                editor.chain().focus().setColor(e.target.value).run();
              }}
              className="w-8 h-8 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>

          <div className="inline-flex items-center gap-1 flex-wrap">
            {QUICK_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.cssVar}
                type="button"
                aria-label={`Color ${swatch.label}`}
                title={`Aplicar color: ${swatch.label}`}
                onClick={() => {
                  const resolved = resolveCssVarColor(swatch.cssVar);
                  if (resolved) {
                    editor.chain().focus().setColor(resolved).run();
                  }
                }}
                className="w-4 h-4 rounded-full border border-[var(--border-strong)] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] shrink-0"
                style={{ backgroundColor: `var(${swatch.cssVar})` }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => editor.chain().focus().unsetColor().run()}
            aria-label="Quitar color de texto"
            title="Quitar color / Restablecer"
            className="min-h-[26px] min-w-[26px] px-1 rounded-md openlms-rte-btn inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>

        <span
          className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
          aria-hidden="true"
        />

        {/* Listas */}
        <button
          type="button"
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
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          aria-label="Lista numerada"
          title="Lista numerada"
          aria-pressed={editor.isActive('orderedList')}
          className={toolBtnClass(editor.isActive('orderedList'))}
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>

        <span
          className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
          aria-hidden="true"
        />

        {/* Alineación */}
        <button
          type="button"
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
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          aria-label="Centrar texto"
          title="Centrar"
          aria-pressed={editor.isActive({ textAlign: 'center' })}
          className={toolBtnClass(editor.isActive({ textAlign: 'center' }))}
        >
          <AlignCenter className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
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
          onClick={() => editor.chain().focus().setTextAlign('justify').run()}
          aria-label="Justificar texto"
          title="Justificar"
          aria-pressed={editor.isActive({ textAlign: 'justify' })}
          className={toolBtnClass(editor.isActive({ textAlign: 'justify' }))}
        >
          <AlignJustify className="w-3.5 h-3.5" />
        </button>

        <span
          className="hidden sm:inline-block w-px h-5 bg-[var(--border-subtle)] mx-0.5"
          aria-hidden="true"
        />

        {/* Historial y limpiar formato */}
        <button
          type="button"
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
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
          aria-label="Rehacer"
          title="Rehacer (Ctrl+Y)"
          className={toolBtnClass(false)}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() =>
            editor
              .chain()
              .focus()
              .unsetAllMarks()
              .clearNodes()
              .unsetTextAlign()
              .run()
          }
          aria-label="Limpiar formato"
          title="Limpiar formato"
          className={toolBtnClass(false)}
        >
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Área editable con placeholder accesible */}
      <div className="relative openlms-rte-editor">
        {isEmpty && (
          <span
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-3 left-3.5 right-3.5 text-xs sm:text-sm text-[var(--text-secondary)] truncate"
          >
            {placeholder}
          </span>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
};
