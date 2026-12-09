/**
 * 浮层栈。
 *
 * 界面上的浮层（模板抽屉、主题浮层、设置、查看器、导入复核、命令面板）此前各自处理
 * Esc 与外部点击，顺序靠 if 链硬编码。这里统一成「栈」：越靠后的条目越靠上，
 * Esc 与外部点击都只作用于最顶层，关闭后把焦点还给打开前的元素。
 */

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export type OverlayEntry = {
  /** 仅用于识别条目，不参与逻辑 */
  id: string;
  open: boolean;
  onClose: () => void;
  /** 层容器：指针落在容器外即视为「点击外部」 */
  containerRef?: RefObject<HTMLElement | null>;
  /** 触发按钮：点击它不算外部点击，交给按钮自己的 onClick 切换，避免刚关掉又被重新打开 */
  triggerRef?: RefObject<HTMLElement | null> | Array<RefObject<HTMLElement | null>>;
  /** 自行处理 Esc 的层（如命令面板的输入框）：它压在更低的层之上，但 Esc 交给它自己 */
  handlesEscape?: boolean;
};

export function useOverlayStack(entries: OverlayEntry[]) {
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const previousOpen = useRef<Record<string, boolean>>({});
  const focusBeforeOpen = useRef<Record<string, HTMLElement | null>>({});

  // 记录打开前的焦点元素，关闭时归还；元素已卸载（例如切换了面板）时跳过。
  // 必须用 layout effect：浮层常在自己的 passive effect 里自动聚焦输入框，
  // 用普通 effect 会把浮层内部的输入框误记为「打开前的焦点」。
  useLayoutEffect(() => {
    for (const entry of entriesRef.current) {
      const wasOpen = previousOpen.current[entry.id] ?? false;
      if (entry.open && !wasOpen) {
        focusBeforeOpen.current[entry.id] = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      if (!entry.open && wasOpen) {
        const previous = focusBeforeOpen.current[entry.id];
        delete focusBeforeOpen.current[entry.id];
        if (previous?.isConnected) previous.focus();
      }
      previousOpen.current[entry.id] = entry.open;
    }
  });

  useEffect(() => {
    const topmost = () => {
      const open = entriesRef.current.filter((entry) => entry.open);
      return open.length ? open[open.length - 1] : null;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Esc 也可能用于取消输入法候选，不要连带关闭浮层
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Escape') return;
      const top = topmost();
      if (!top || top.handlesEscape) return;
      event.preventDefault();
      top.onClose();
    };
    const onPointerDown = (event: PointerEvent) => {
      const top = topmost();
      if (!top?.containerRef) return;
      const target = event.target as Node;
      const triggers = top.triggerRef
        ? (Array.isArray(top.triggerRef) ? top.triggerRef : [top.triggerRef])
        : [];
      if (top.containerRef.current?.contains(target) || triggers.some((ref) => ref.current?.contains(target))) return;
      top.onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);
}
