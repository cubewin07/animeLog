import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { isTyping } from './keys';
import './toast.css';

export interface ToastAction {
  label: string;
  run: () => void;
  /** ⌘Z / Ctrl+Z runs it too, while the toast is up and you aren't typing. */
  undo?: boolean;
}

interface ToastMessage {
  id: number;
  text: string;
  action?: ToastAction;
}

type ShowToast = (text: string, action?: ToastAction) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** How long a toast stays: a plain one 2.5s, one with a button 5s, Undo 8s. */
export function toastDuration(action?: ToastAction): number {
  if (!action) return 2500;
  return action.undo ? 8000 : 5000;
}

/**
 * One short sentence at the bottom centre. Confirms; never celebrates (DESIGN §6).
 * The timer stops while the pointer or focus is on the toast, so there's time to reach the button.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [held, setHeld] = useState(false);
  const next = useRef(0);

  const show = useCallback<ShowToast>((text, action) => {
    next.current += 1;
    setToast({ id: next.current, text, action });
    setHeld(false);
  }, []);

  const runAction = useCallback((message: ToastMessage) => {
    setToast(null);
    message.action?.run();
  }, []);

  useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(() => setToast(null), toastDuration(toast.action));
    return () => window.clearTimeout(timer);
  }, [toast, held]);

  useEffect(() => {
    if (!toast?.action?.undo) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || event.shiftKey || !(event.metaKey || event.ctrlKey)) return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      runAction(toast);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toast, runAction]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div
            className="toast"
            key={toast.id}
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
          >
            <span>{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                aria-keyshortcuts={toast.action.undo ? 'Meta+Z Control+Z' : undefined}
                onClick={() => runAction(toast)}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  return useContext(ToastContext);
}
