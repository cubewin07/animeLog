import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { imageFiles } from './files';
import './dropzone.css';

interface DropzoneProps {
  onFiles: (files: File[]) => void;
  /** The sentence saying what happens ("Drop or paste screenshots here, or click to choose."). */
  children: ReactNode;
  multiple?: boolean;
  /** Take ⌘V pastes from anywhere on the page while this is mounted (not while typing). */
  catchPaste?: boolean;
  disabled?: boolean;
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** File picker, drag and drop, and paste in one box (DESIGN §6 Dropzone). */
export function Dropzone({ onFiles, children, multiple = true, catchPaste = false, disabled = false }: DropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const onFilesRef = useRef(onFiles);

  useEffect(() => {
    onFilesRef.current = onFiles;
  }, [onFiles]);

  useEffect(() => {
    if (!catchPaste || disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target)) return;
      const files = imageFiles(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        onFilesRef.current(multiple ? files : files.slice(0, 1));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [catchPaste, disabled, multiple]);

  const take = (files: File[]) => {
    if (files.length && !disabled) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <label
      htmlFor={inputId}
      className={`dropzone${over ? ' is-over' : ''}${disabled ? ' is-disabled' : ''}`}
      onDragEnter={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(imageFiles(event.dataTransfer));
      }}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        multiple={multiple}
        disabled={disabled}
        className="visually-hidden"
        onChange={(event) => {
          take(imageFiles(event.target.files));
          event.target.value = '';
        }}
      />
      {children}
    </label>
  );
}
