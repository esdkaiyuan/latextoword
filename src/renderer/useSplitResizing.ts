/**
 * 工作区分栏拖拽。
 *
 * 三条分隔条（侧栏宽度、编辑区宽度、编辑区高度）共用一套指针事件处理，
 * 且都要在拖拽期间锁定光标与文本选中，逻辑内聚故独立成hook。
 *
 * 比例按工作区模式隔离：整文档工作区没有侧栏，编辑区占比的含义与公式工作台不同，
 * 混用同一份数值会让两个工作区互相牵制。
 */

import { useCallback, useEffect, useState } from 'react';

export type ResizeHandle = 'sidebar' | 'editor' | 'height';
export type SplitMode = 'formulas' | 'documents';

export type SplitRatios = { sidebar: number; editor: number };

type ModeRatios = SplitRatios & { vertical: number };

const DEFAULT_RATIOS: Record<SplitMode, ModeRatios> = {
  formulas: { sidebar: 0.19, editor: 0.4, vertical: 0.52 },
  documents: { sidebar: 0.19, editor: 0.4, vertical: 0.52 }
};

export type SplitResizing = {
  splitRatios: SplitRatios;
  splitVertical: number;
  /** 当前正在拖动的分隔条，null 表示未在拖拽 */
  resizing: ResizeHandle | null;
  isResizing: boolean;
  /** sidebarVisible=false 用于没有侧栏的整文档工作区，编辑区宽度不再扣掉侧栏占比 */
  beginResize: (handle: ResizeHandle, options?: { sidebarVisible?: boolean }) => void;
  /** 键盘调整分隔条：delta 为比例增量，正值向右/向下 */
  resizeBy: (handle: ResizeHandle, delta: number, options?: { sidebarVisible?: boolean }) => void;
  workspaceRef: React.RefObject<HTMLElement | null>;
};

export function useSplitResizing(mode: SplitMode = 'formulas'): SplitResizing {
  const [ratiosByMode, setRatiosByMode] = useState<Record<SplitMode, ModeRatios>>(DEFAULT_RATIOS);
  const [resizing, setResizing] = useState<ResizeHandle | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [workspaceRef] = useState<React.RefObject<HTMLElement | null>>(() => ({ current: null }));

  const beginResize = useCallback((handle: ResizeHandle, options?: { sidebarVisible?: boolean }) => {
    setSidebarVisible(options?.sidebarVisible ?? true);
    setResizing(handle);
  }, []);

  const resizeBy = useCallback((handle: ResizeHandle, delta: number, options?: { sidebarVisible?: boolean }) => {
    const sidebarIsVisible = options?.sidebarVisible ?? sidebarVisible;
    setRatiosByMode((all) => {
      const current = all[mode];
      if (handle === 'height') {
        return { ...all, [mode]: { ...current, vertical: Math.max(0.2, Math.min(0.8, current.vertical + delta)) } };
      }
      if (handle === 'sidebar') {
        const maxSidebar = Math.max(0.12, 1 - current.editor - 0.28);
        return { ...all, [mode]: { ...current, sidebar: Math.max(0.12, Math.min(maxSidebar, current.sidebar + delta)) } };
      }
      const sidebar = sidebarIsVisible ? current.sidebar : 0;
      const maxEditor = Math.max(0.28, 1 - sidebar - 0.3);
      return { ...all, [mode]: { ...current, editor: Math.max(0.28, Math.min(maxEditor, current.editor + delta)) } };
    });
  }, [mode, sidebarVisible]);

  useEffect(() => {
    if (!resizing) return;
    const onPointerMove = (event: PointerEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (!rect) return;
      setRatiosByMode((all) => {
        const current = all[mode];
        if (resizing === 'height') {
          const vertical = Math.max(0.2, Math.min(0.8, (event.clientY - rect.top) / rect.height));
          return { ...all, [mode]: { ...current, vertical } };
        }
        const position = Math.max(0, Math.min(rect.width, event.clientX - rect.left)) / rect.width;
        if (resizing === 'sidebar') {
          const maxSidebar = Math.max(0.12, 1 - current.editor - 0.28);
          return { ...all, [mode]: { ...current, sidebar: Math.max(0.12, Math.min(maxSidebar, position)) } };
        }
        const sidebar = sidebarVisible ? current.sidebar : 0;
        const editor = position - sidebar;
        const maxEditor = Math.max(0.28, 1 - sidebar - 0.3);
        return { ...all, [mode]: { ...current, editor: Math.max(0.28, Math.min(maxEditor, editor)) } };
      });
    };
    const onPointerUp = () => setResizing(null);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
    // 指针被系统取消或窗口失焦时不会再有 pointerup，必须同样结束拖拽
    window.addEventListener('pointercancel', onPointerUp, { once: true });
    window.addEventListener('blur', onPointerUp);
    document.body.style.cursor = resizing === 'height' ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      // { once: true } 只保证触发后自我移除；若拖拽期间 resizing 被重置或组件卸载，
      // 监听器会残留并在之后任意一次 pointerup 中写入过期状态，必须显式移除
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onPointerUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [resizing, sidebarVisible, workspaceRef, mode]);

  const { vertical, ...splitRatios } = ratiosByMode[mode];

  return {
    splitRatios, splitVertical: vertical,
    resizing, isResizing: resizing !== null,
    beginResize, resizeBy,
    workspaceRef
  };
}
