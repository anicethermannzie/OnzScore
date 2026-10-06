import { create } from 'zustand';

export interface ToastMessage {
  id: number;
  message: string;
  href?: string;
  linkLabel?: string;
}

interface ToastState {
  toasts: ToastMessage[];
  showToast: (message: string, href?: string, linkLabel?: string) => void;
  dismissToast: (id: number) => void;
}

// Global, so a confirmation survives whatever local UI triggered it closing
// or clearing itself right after (e.g. a picks panel that empties on save).
export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  showToast: (message, href, linkLabel) => {
    const id = Date.now();
    set((state) => ({ toasts: [...state.toasts, { id, message, href, linkLabel }] }));
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
