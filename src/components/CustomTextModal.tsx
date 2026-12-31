import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, Sparkles, X } from 'lucide-react';
import { parseCustomTextToSegments } from '../analysis/corpusLoader';
import {
  loadCustomLibrary,
  removeCustomDocument,
  type SavedCustomDocument,
} from '../hooks/useUrlSync';
import { trapFocusInDialog } from '../utils/browserActions';

interface CustomTextModalProps {
  isOpen: boolean;
  initialTitle: string;
  initialText: string;
  onClose: () => void;
  onApply: (title: string, text: string) => void;
}

const SAMPLE_PASSAGE = `Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up,
Doth not behave itself unseemly, seeketh not her own, is not easily provoked, thinketh no evil;
Rejoiceth not in iniquity, but rejoiceth in the truth;
Beareth all things, believeth all things, hopeth all things, endureth all things.
Charity never faileth: but whether there be prophecies, they shall fail; whether there be tongues, they shall cease; whether there be knowledge, it shall vanish away.
For we know in part, and we prophesy in part.
But when that which is perfect is come, then that which is in part shall be done away.
When I was a child, I spake as a child, I understood as a child, I thought as a child: but when I became a man, I put away childish things.
For now we see through a glass, darkly; but then face to face: now I know in part; but then shall I know even as also I am known.
And now abideth faith, hope, charity, these three; but the greatest of these is charity.`;

export const CustomTextModal: React.FC<CustomTextModalProps> = ({
  isOpen,
  initialTitle,
  initialText,
  onClose,
  onApply,
}) => {
  const [title, setTitle] = useState(initialTitle || 'My Custom Text');
  const [text, setText] = useState(initialText || '');
  const [error, setError] = useState<string | null>(null);
  const [library, setLibrary] = useState<SavedCustomDocument[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setTitle(initialTitle || 'My Custom Text');
      setText(initialText || '');
      setError(null);
      setIsDragging(false);
      setLibrary(loadCustomLibrary());
      titleInputRef.current?.focus();
    } else if (!isOpen && wasOpenRef.current) {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialTitle, initialText]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        trapFocusInDialog(e, dialogRef.current);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const sectionCount = useMemo(
    () => (isOpen ? parseCustomTextToSegments(text, title || 'Custom Text').length : 0),
    [isOpen, text, title]
  );

  if (!isOpen) return null;

  const handleFileUpload = async (file: File) => {
    setError(null);
    try {
      const content = await file.text();
      if (content.includes('\u0000')) {
        setError('Could not read that file as plain text. Please upload a .txt, .md, or .csv file.');
        return;
      }
      setText(content);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      if (baseName) setTitle(baseName);
    } catch {
      setError('Could not read that file. Please try a plain .txt or .md file.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError('Please paste some text or upload a file to analyze.');
      return;
    }
    onApply(title.trim() || 'Custom Text', text);
    onClose();
  };

  const trimmedText = text.trim();
  const wordCount = trimmedText ? trimmedText.split(/\s+/).length : 0;

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileUpload(file);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-text-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5DDD0] bg-[#FDFBF7] shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-[#E6DEC8] bg-white px-5 py-4">
          <div>
            <h2
              id="custom-text-modal-title"
              className="font-serif-editorial text-xl font-semibold text-[#1F1C18]"
            >
              Analyze Your Own Text
            </h2>
            <p className="text-xs text-[#7A6F61]">
              Paste any chapter, talk, poem, or upload a .txt / .md file.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#7A6F61] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {library.length > 0 && (
            <div className="rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] px-3 py-2">
              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#7A6F61]">
                <BookOpen className="h-3 w-3 text-[#B45309]" />
                Saved Custom Texts ({library.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {library.map((doc) => {
                  const isCurrentDoc = doc.title === title && doc.text === text;
                  return (
                  <div
                    key={doc.id}
                    className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] font-medium ${
                      isCurrentDoc
                        ? 'border-[#B45309] bg-[#FEF3C7]/70 text-[#92400E]'
                        : 'border-[#DFD6C7] bg-white text-[#3B342C]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isCurrentDoc}
                      onClick={() => {
                        setTitle(doc.title);
                        setText(doc.text);
                        setError(null);
                      }}
                      className="max-w-[160px] truncate hover:text-[#B45309]"
                    >
                      {doc.title}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove saved ${doc.title}`}
                      onClick={() => {
                        const remaining = removeCustomDocument(doc.id);
                        setLibrary(remaining);
                        if (remaining.length === 0) {
                          titleInputRef.current?.focus();
                        }
                      }}
                      className="rounded-full p-0.5 text-[#9E9384] hover:bg-[#FEF2F2] hover:text-[#B84A39]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[220px] flex-1">
              <label
                htmlFor="custom-title-input"
                className="mb-1 block text-xs font-semibold text-[#4A4238]"
              >
                Document Title
              </label>
              <input
                ref={titleInputRef}
                id="custom-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., 1 Corinthians 13 or Study Notes"
                className="w-full rounded-xl border border-[#DFD6C7] bg-white px-3 py-2 text-sm text-[#1F1C18] focus:border-[#B45309] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.text"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleFileUpload(file);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-white px-3 py-2 text-xs font-semibold text-[#4A4238] transition hover:border-[#B45309] hover:text-[#92400E]"
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload File
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitle('1 Corinthians 13 (Charity)');
                  setText(SAMPLE_PASSAGE);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD6C7] bg-[#FAF4E8] px-3 py-2 text-xs font-semibold text-[#92400E] transition hover:bg-[#FEF3C7]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load Sample
              </button>
              {text.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTitle('My Custom Text');
                    setText('');
                    setError(null);
                    textAreaRef.current?.focus();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-2 text-xs font-semibold text-[#6E655A] transition hover:border-[#B84A39]/50 hover:text-[#B84A39]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDropFile}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="custom-content-textarea"
                className="block text-xs font-semibold text-[#4A4238]"
              >
                Text Content
              </label>
              <span className="text-[11px] font-medium text-[#7A6F61]">
                {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'} ·{' '}
                {sectionCount.toLocaleString()} {sectionCount === 1 ? 'section' : 'sections'}
              </span>
            </div>
            <textarea
              ref={textAreaRef}
              id="custom-content-textarea"
              rows={10}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              placeholder="Paste any text here, or drag & drop a .txt, .md, or .csv file..."
              className={`w-full rounded-xl border bg-white p-3.5 font-serif-editorial text-[15px] leading-relaxed text-[#1F1C18] placeholder-[#A49888] transition focus:border-[#B45309] focus:outline-none ${
                isDragging ? 'border-dashed border-[#B45309] bg-[#FEF3C7]/25' : 'border-[#DFD6C7]'
              }`}
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#B84A39]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-[#6E655A] transition hover:bg-[#EFE7DA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#B45309] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#92400E]"
            >
              Analyze Text
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
