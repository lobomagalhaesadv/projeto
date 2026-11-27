"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import DOMPurify from "dompurify";
import { Bold, Italic, List, ListOrdered, Heading3, Quote, Undo2, Redo2 } from "lucide-react";
import { useEffect, useMemo } from "react";
import { cx } from "@/lib/format";

const ALLOWED = { ALLOWED_TAGS: ["p", "br", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "h3", "blockquote", "a", "code"], ALLOWED_ATTR: ["href", "target", "rel"] };

export function sanitize(html: string) {
  if (typeof window === "undefined") return "";
  return DOMPurify.sanitize(html, ALLOWED);
}

export function RichView({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitize(html), [html]);
  return <div className={cx("rich text-sm", className)} dangerouslySetInnerHTML={{ __html: clean }} />;
}

export function RichEditor({
  value, onChange, placeholder, minHeight = "10rem", autofocus,
}: { value: string; onChange: (html: string, text: string) => void; placeholder?: string; minHeight?: string; autofocus?: boolean }) {
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autofocus ? "end" : false,
    extensions: [
      StarterKit.configure({ heading: { levels: [3] } }),
      Placeholder.configure({ placeholder: placeholder ?? "Escreva aqui…" }),
    ],
    content: value,
    editorProps: { attributes: { class: "rich text-sm px-3 py-2", style: `min-height:${minHeight}` } },
    onUpdate: ({ editor }) => onChange(editor.getHTML(), editor.getText()),
  });

  // Atualiza o conteúdo quando o valor externo muda (ex.: troca de registro)
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  const B = ({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) => (
    <button type="button" onClick={on} title={label} aria-label={label}
      className={cx("rounded p-1.5 text-muted hover:bg-surface-2 hover:text-ink", active && "bg-surface-2 text-ink")}>
      {children}
    </button>
  );

  return (
    <div className="rounded-lg border border-line bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30">
      <div className="flex flex-wrap gap-0.5 border-b border-line px-1.5 py-1">
        <B label="Negrito (Ctrl+B)" on={() => editor?.chain().focus().toggleBold().run()} active={editor?.isActive("bold")}><Bold className="size-4" /></B>
        <B label="Itálico (Ctrl+I)" on={() => editor?.chain().focus().toggleItalic().run()} active={editor?.isActive("italic")}><Italic className="size-4" /></B>
        <B label="Subtítulo" on={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} active={editor?.isActive("heading")}><Heading3 className="size-4" /></B>
        <B label="Lista" on={() => editor?.chain().focus().toggleBulletList().run()} active={editor?.isActive("bulletList")}><List className="size-4" /></B>
        <B label="Lista numerada" on={() => editor?.chain().focus().toggleOrderedList().run()} active={editor?.isActive("orderedList")}><ListOrdered className="size-4" /></B>
        <B label="Citação" on={() => editor?.chain().focus().toggleBlockquote().run()} active={editor?.isActive("blockquote")}><Quote className="size-4" /></B>
        <span className="mx-1 w-px bg-line" />
        <B label="Desfazer" on={() => editor?.chain().focus().undo().run()}><Undo2 className="size-4" /></B>
        <B label="Refazer" on={() => editor?.chain().focus().redo().run()}><Redo2 className="size-4" /></B>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
