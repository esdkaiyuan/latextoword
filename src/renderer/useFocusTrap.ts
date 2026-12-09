/**
 * 模态浮层的键盘焦点闭环。
 *
 * 带 aria-modal 的对话框打开后，Tab / Shift+Tab 不应把焦点送到背后的工作区，
 * 否则键盘与读屏用户会「跳出」对话框却看不出发生了什么。PromptDialog 自带循环逻辑，
 * 其余浮层共用这个 hook：焦点走到首尾时折返，焦点意外落在浮层外时拉回。
 */

import { useEffect, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function stackLevel(element: HTMLElement): number {
  const value = Number.parseInt(getComputedStyle(element).zIndex, 10);
  return Number.isNaN(value) ? 0 : value;
}

function isTopmostModal(container: HTMLElement): boolean {
  const modals = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'));
  if (modals.length <= 1) return true;
  const owner = modals.find((modal) => modal.contains(container));
  if (!owner) return false;
  const topmost = modals.reduce((top, modal) => (stackLevel(modal) >= stackLevel(top) ? modal : top));
  return topmost === owner;
}

export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.isComposing) return;
      const container = containerRef.current;
      if (!container) return;
      // 多个模态叠放时（如文件查看器上再开导入复核），只有最上层能处理 Tab，
      // 否则背景对话框会把焦点抢回去，导致 Tab 顺序在两层之间来回跳。
      if (!isTopmostModal(container)) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [containerRef, enabled]);
}
