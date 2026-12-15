import { useEffect, useRef } from 'react';

/* ==========================================
   KEYBOARD SHORTCUT TYPES
   ========================================== */

export interface KeyboardShortcut {
  key: string;
  action: (event: KeyboardEvent) => void;

  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;

  enabled?: boolean;
  allowInInput?: boolean;
  allowRepeat?: boolean;
  preventDefault?: boolean;

  description?: string;
}

interface KeyboardShortcutOptions {
  enabled?: boolean;
}

/* ==========================================
   CHECK EDITABLE ELEMENT
   ========================================== */

const isEditableElement = (
  target: EventTarget | null,
): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"]',
      ),
    )
  );
};

/* ==========================================
   GLOBAL KEYBOARD SHORTCUT HOOK
   ========================================== */

export const useKeyboardShortcuts = (
  shortcuts: KeyboardShortcut[],
  options: KeyboardShortcutOptions = {},
): void => {
  const { enabled = true } = options;

  const shortcutsRef = useRef(shortcuts);

  /* Keep shortcut actions up to date */

  useEffect(() => {
    shortcutsRef.current = shortcuts;
  }, [shortcuts]);

  /* Register keyboard listener */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (
      event: KeyboardEvent,
    ): void => {
      if (
        event.defaultPrevented ||
        event.isComposing
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      const isEditable = isEditableElement(
        event.target,
      );

      for (const shortcut of shortcutsRef.current) {
        if (shortcut.enabled === false) {
          continue;
        }

        if (
          shortcut.key.toLowerCase() !== key
        ) {
          continue;
        }

        /* Check modifier keys */

        if (
          event.ctrlKey !== Boolean(shortcut.ctrl) ||
          event.altKey !== Boolean(shortcut.alt) ||
          event.shiftKey !== Boolean(shortcut.shift) ||
          event.metaKey !== Boolean(shortcut.meta)
        ) {
          continue;
        }

        /* Protect normal text input */

        if (
          isEditable &&
          !shortcut.allowInInput
        ) {
          continue;
        }

        /* Prevent repeated actions */

        if (
          event.repeat &&
          !shortcut.allowRepeat
        ) {
          if (shortcut.preventDefault !== false) {
            event.preventDefault();
          }

          return;
        }

        /* Prevent browser default behaviour */

        if (shortcut.preventDefault !== false) {
          event.preventDefault();
        }

        /* Execute matching shortcut */

        shortcut.action(event);

        break;
      }
    };

    window.addEventListener(
      'keydown',
      handleKeyDown,
    );

    return () => {
      window.removeEventListener(
        'keydown',
        handleKeyDown,
      );
    };
  }, [enabled]);
};

export default useKeyboardShortcuts;