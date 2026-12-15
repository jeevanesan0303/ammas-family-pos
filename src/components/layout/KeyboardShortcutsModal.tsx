import React, { useEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  onClose: () => void;
  dark: boolean;
}

const sections = [
  { title: 'POS & Billing', items: [
    ['Search products', 'F2'], ['Search customers', 'F3'],
    ['Hold order', 'F4'], ['Held orders', 'F6'],
    ['Apply discount', 'F7'], ['Open payment', 'F8']
  ] },
  { title: 'Payment', items: [
    ['Cash payment', 'Alt + C'], ['Card payment', 'Alt + D'],
    ['QR payment', 'Alt + Q'], ['Bank transfer', 'Alt + B'],
    ['Exact cash amount', 'Alt + E'], ['Confirm payment', 'Ctrl + Enter']
  ] },
  { title: 'Printing', items: [
    ['Print complete bill', 'Enter / F9']
  ] },
  { title: 'Navigation', items: [
    ['Open help', 'F1'], ['Next control', 'Tab'],
    ['Previous control', 'Shift + Tab'], ['Close active window', 'Esc']
  ] }
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ onClose, dark }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog?.showModal();

    // Capture shortcuts before the underlying POS window listeners.
    const handleKey = (event: KeyboardEvent) => {
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) closeRef.current();
      } else if (/^F\d+$/.test(event.key) || event.altKey || event.ctrlKey || event.metaKey) {
        event.preventDefault();
      } else if (event.key === 'Enter' && event.repeat) {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      dialog?.close();
      previousFocus?.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="keyboard-help-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[90dvh] overflow-hidden rounded-3xl border shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      style={{ background: dark ? '#29201D' : '#FFFCF7', color: dark ? '#FFF5E7' : '#321710', borderColor: dark ? '#51413B' : '#E8DDCC' }}
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex shrink-0 items-center gap-3 border-b border-amber-500/20 p-5">
          <div className="rounded-xl bg-[#900910] p-3 text-[#F9EDCF]">
            <Keyboard size={24} />
          </div>
          <div className="flex-1">
            <h2 id="keyboard-help-title" className="text-lg font-extrabold">Keyboard Shortcuts</h2>
            <p className="text-xs opacity-70">Work faster with quick keyboard controls</p>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close keyboard shortcuts" className="rounded-xl p-2 hover:bg-amber-500/15 focus-visible:ring-2 focus-visible:ring-amber-500">
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
          {sections.map(section => (
            <section key={section.title} className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: dark ? '#E8BD65' : '#900910' }}>{section.title}</h3>
              {section.items.map(([label, shortcut]) => (
                <div key={shortcut} className="flex items-center justify-between gap-2 text-xs py-1">
                  <span>{label}</span>
                  <kbd className="shrink-0 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono font-bold">{shortcut}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
        <div className="shrink-0 border-t border-amber-500/20 p-4 text-center text-xs opacity-75">
          Shortcuts depend on the active window, permissions and browser support.
          <p className="mt-1 font-semibold">Amma Family Restaurant · POS System</p>
        </div>
      </div>
    </dialog>
  );
};
