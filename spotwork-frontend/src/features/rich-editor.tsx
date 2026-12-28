'use client';

import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { type Editor, EditorContent, mergeAttributes, Node, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Code, ImagePlus, Italic, Link2, List, ListChecks, ListOrdered, type LucideIcon, Minus, Quote, Redo2, SquareCode, Strikethrough, Table2, Underline, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { Checkbox, Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button } from '@/shared/ui/primitives';
import { completeHref, PagePicture, prose, type RichNode } from './rich-text';

/** A picture among the files of the page, by its id. */
const Picture = Node.create({
  name: 'picture',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ fileId: { default: null }, alt: { default: '' } }),
  // Nothing pasted from another page becomes one: its file would not belong here.
  parseHTML: () => [],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PictureNode),
});
function PictureNode({ node, selected }: NodeViewProps) {
  const { fileId, alt } = node.attrs as { fileId: string; alt: string };
  return (
    <NodeViewWrapper className={cn('w-fit rounded-md', selected && 'outline-2 outline-offset-2 outline-primary')}>
      <PagePicture fileId={fileId} alt={alt} />
    </NodeViewWrapper>
  );
}

export interface PictureChoice {
  id: string;
  name: string;
}

/** For pages and notes. What it makes is checked again by the API, which knows the same kinds of text. */
export function RichEditor({ content, onChange, label, pictures }: {
  /** Only at the start: from then on the writer decides. */
  content: RichNode;
  onChange: (content: RichNode) => void;
  label: string;
  /** Files that can be shown as pictures. Leave out where there are none. */
  pictures?: PictureChoice[];
}) {
  const editor = useEditor({
    immediatelyRender: false,
    content,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['mailto'], isAllowedUri: (url) => completeHref(url) !== null } }),
      TaskList,
      TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => node.textContent || 'Empty line' } }),
      TableKit.configure({ table: { resizable: false } }),
      Picture,
    ],
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: cn(prose, 'min-h-72 px-5 py-4 outline-none') } },
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as RichNode),
  });
  return (
    <div className="rounded-lg border border-control bg-surface focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
      {editor ? <Tools editor={editor} pictures={pictures} /> : <div className="h-12 border-b border-line" />}
      <EditorContent editor={editor} className="overflow-x-auto" />
    </div>
  );
}

const SHAPES = [
  ['0', 'Text'],
  ['2', 'Heading'],
  ['3', 'Smaller heading'],
  ['4', 'Smallest heading'],
] as const;

function Tools({ editor, pictures }: { editor: Editor; pictures?: PictureChoice[] }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      level: [2, 3, 4].find((level) => e.isActive('heading', { level })) ?? 0,
      active: ['bold', 'italic', 'underline', 'strike', 'code', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock', 'link', 'table'].filter((n) => e.isActive(n)),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const inTable = on.active.includes('table');
  return (
    <>
      <div role="toolbar" aria-label="Formatting" className="sticky top-16 z-10 flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-line bg-canvas p-1.5">
        <Select
          aria-label="Kind of text"
          className="mr-1 h-9 w-44"
          value={String(on.level)}
          onChange={(e) => {
            const level = Number(e.target.value);
            if (level) run().setHeading({ level: level as 2 | 3 | 4 }).run();
            else run().setParagraph().run();
          }}
        >
          {SHAPES.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <Tool name="Bold" icon={Bold} on={on.active.includes('bold')} act={() => run().toggleBold().run()} />
        <Tool name="Italic" icon={Italic} on={on.active.includes('italic')} act={() => run().toggleItalic().run()} />
        <Tool name="Underline" icon={Underline} on={on.active.includes('underline')} act={() => run().toggleUnderline().run()} />
        <Tool name="Strike through" icon={Strikethrough} on={on.active.includes('strike')} act={() => run().toggleStrike().run()} />
        <Tool name="Code within a line" icon={Code} on={on.active.includes('code')} act={() => run().toggleCode().run()} />
        <Gap />
        <Tool name="List" icon={List} on={on.active.includes('bulletList')} act={() => run().toggleBulletList().run()} />
        <Tool name="Numbered list" icon={ListOrdered} on={on.active.includes('orderedList')} act={() => run().toggleOrderedList().run()} />
        <Tool name="Checklist" icon={ListChecks} on={on.active.includes('taskList')} act={() => run().toggleTaskList().run()} />
        <Gap />
        <Tool name="Quotation" icon={Quote} on={on.active.includes('blockquote')} act={() => run().toggleBlockquote().run()} />
        <Tool name="Block of code" icon={SquareCode} on={on.active.includes('codeBlock')} act={() => run().toggleCodeBlock().run()} />
        <Tool name="Line across" icon={Minus} act={() => run().setHorizontalRule().run()} />
        <Tool name="Table" icon={Table2} on={inTable} disabled={inTable} act={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
        <LinkTool editor={editor} on={on.active.includes('link')} />
        {pictures ? <PictureTool editor={editor} pictures={pictures} /> : null}
        <Gap />
        <Tool name="Undo" icon={Undo2} disabled={!on.undo} act={() => run().undo().run()} />
        <Tool name="Redo" icon={Redo2} disabled={!on.redo} act={() => run().redo().run()} />
      </div>
      {inTable ? (
        <div role="toolbar" aria-label="Table" className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2">
          <TableTool name="Add row" act={() => run().addRowAfter().run()} />
          <TableTool name="Remove row" act={() => run().deleteRow().run()} />
          <TableTool name="Add column" act={() => run().addColumnAfter().run()} />
          <TableTool name="Remove column" act={() => run().deleteColumn().run()} />
          <TableTool name="Remove table" act={() => run().deleteTable().run()} />
        </div>
      ) : null}
    </>
  );
}

const Gap = () => <span aria-hidden className="mx-1 h-6 w-px bg-line" />;
const TableTool = ({ name, act }: { name: string; act: () => void }) => (
  <Button size="sm" variant="secondary" onClick={act}>
    {name}
  </Button>
);

function Tool({ name, icon: Icon, on, disabled, act }: { name: string; icon: LucideIcon; on?: boolean; disabled?: boolean; act: () => void }) {
  return (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={on}
      disabled={disabled}
      // The selection stays in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={act}
      className={cn('inline-flex size-9 items-center justify-center rounded-md hover:bg-sunken disabled:opacity-40', on && 'bg-primary-soft text-primary dark:text-ink')}
    >
      <Icon aria-hidden className="size-4.5" />
    </button>
  );
}

function LinkTool({ editor, on }: { editor: Editor; on: boolean }) {
  const [open, setOpen] = useState(false);
  const current = open ? String(editor.getAttributes('link').href ?? '') : '';
  return (
    <>
      <Tool name="Link" icon={Link2} on={on} act={() => setOpen(true)} />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={on ? 'Change the link' : 'Add a link'}
        description="To a website, an email address, or a page of SpotWork."
        submit={on ? 'Change' : 'Add link'}
        onSubmit={(v) => {
          if (!v.href) {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            return;
          }
          const href = completeHref(v.href);
          if (!href) throw new Error('That does not look like an address. Copy it from the top of the page you mean.');
          const chain = editor.chain().focus();
          if (editor.state.selection.empty && !on) chain.insertContent({ type: 'text', text: v.words || href, marks: [{ type: 'link', attrs: { href } }] }).run();
          else chain.extendMarkRange('link').setLink({ href }).run();
        }}
      >
        <Field label="Address" hint={on ? 'Leave it empty to remove the link.' : undefined}>
          <Input name="href" maxLength={2000} defaultValue={current} required={!on} />
        </Field>
        {on || !open || !editor.state.selection.empty ? null : (
          <Field label="Words to show" hint="Optional">
            <Input name="words" maxLength={200} />
          </Field>
        )}
      </FormDialog>
    </>
  );
}

function PictureTool({ editor, pictures }: { editor: Editor; pictures: PictureChoice[] }) {
  const [open, setOpen] = useState(false);
  const [plain, setPlain] = useState(false);
  return (
    <>
      <Tool name="Picture" icon={ImagePlus} act={() => setOpen(true)} />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Show a picture"
        description={pictures.length ? 'One of the files of this page.' : 'Add the picture to the files below first. Then choose it here.'}
        submit="Show picture"
        onSubmit={(v) => {
          if (!v.fileId) throw new Error('Add a picture to the files of this page first.');
          editor.chain().focus().insertContent({ type: 'picture', attrs: { fileId: v.fileId, alt: plain ? '' : v.alt } }).run();
        }}
      >
        {pictures.length ? (
          <>
            <Field label="Picture">
              <Select name="fileId" required>
                {pictures.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="What it shows" hint="Read aloud to people who cannot see it.">
              <Input name="alt" required={!plain} disabled={plain} maxLength={300} />
            </Field>
            <Checkbox label="It only decorates the page" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
          </>
        ) : null}
      </FormDialog>
    </>
  );
}
