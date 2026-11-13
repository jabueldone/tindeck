import React, { useEffect, useRef } from 'react';
import { Moon, Sun, Volume2, VolumeX, X } from 'lucide-react';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  children: React.ReactNode;
}

export function SettingsModal({ open, onClose, darkMode, onToggleTheme, soundMuted, onToggleSound, children }: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[85dvh] overflow-y-auto rounded-2xl border border-outline bg-surface p-0 text-foreground shadow-2xl backdrop:bg-scrim/70"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-outline bg-surface px-5 py-4">
        <h2 id="settings-title" className="text-lg font-semibold">Settings</h2>
        <button type="button" autoFocus aria-label="Close settings" onClick={onClose}
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg hover:bg-subtle">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="space-y-5 p-5">
        <section aria-labelledby="appearance-settings-title" className="flex items-center justify-between gap-4 border-b border-outline pb-5">
          <div>
            <h3 id="appearance-settings-title" className="text-sm font-semibold">Appearance</h3>
            <p className="text-xs text-secondary">{darkMode ? 'Dark mode' : 'Light mode'}</p>
          </div>
          <button type="button" onClick={onToggleTheme}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-outline px-3 py-2 text-xs font-medium">
            {darkMode ? <Sun className="h-4 w-4 text-accent" /> : <Moon className="h-4 w-4" />}
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>
        </section>
        <section aria-labelledby="audio-settings-title" className="flex items-center justify-between gap-4 border-b border-outline pb-5">
          <div>
            <h3 id="audio-settings-title" className="text-sm font-semibold">Sound effects</h3>
            <p className="text-xs text-secondary">Swipe and card interaction audio.</p>
          </div>
          <button type="button" onClick={onToggleSound}
            aria-label={soundMuted ? 'Unmute Audio Effects' : 'Mute Audio Effects'}
            aria-pressed={!soundMuted}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-outline px-3 py-2 text-xs font-medium">
            {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-accent" />}
            {soundMuted ? 'Unmute' : 'Mute'}
          </button>
        </section>
        <h3 className="text-sm font-semibold">Commander browsing</h3>
        {children}
      </div>
    </dialog>
  );
}
