/**
 * 工作区分栏拖拽。
 *
 * 三条分隔条（侧栏宽度、编辑区宽度、编辑区高度）共用一套指针事件处理，
 * 且都要在拖拽期间锁定光标与文本选中，逻辑内聚故独立成hook。
 */

import { useEffect, useState } from 'react';

export type ResizeHandle = 'sidebar' | 'editor' | 'height';

export type SplitRatios = { sidebar: number; editor: number };

export type SplitResizing = {
  splitRatios: SplitRatios;
  splitVertical: number;
  /** 当前正在拖动的分隔条，null 表示未在拖拽 */
  resizing: ResizeHandle | null;
  isResizing: boolean;
  beginResize: (handle: ResizeHandle) => void;
  workspaceRef: React.RefObject<HTMLElement | null>;
};

export function useSplitResizing(): SplitResizing {
  const [splitRatios, setSplitRatios] = useState<SplitRatios>({ sidebar: 0.19, editor: 0.4 });
  const [splitVertical, setSplitVertical] = useState(0.52);
  const [resizing, setResizing] = useState<ResizeHandle | null>(null);
  const [workspaceRef] = useState<React.RefObject<HTMLElement | null>>(() => ({ current: null }));

  useEffect(() => {
    if (!resizing) return;
    const onPointerMove = (event: PointerEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (resizing === 'height') {
        setSplitVertical(Math.max(0.2, Math.min(0.8, (event.clientY - rect.top) / rect.height)));
        return;
      }
      const position = Math.max(0, Math.min(rect.width, event.clientX - rect.left)) / rect.width;
      setSplitRatios((current) => {
        if (resizing === 'sidebar') {
          const maxSidebar = Math.max(0.12, 1 - current.editor - 0.28);
          return { ...current, sidebar: Math.max(0.12, Math.min(maxSidebar, position)) };
        }
        const editor = position - current.sidebar;
        const maxEditor = Math.max(0.28, 1 - current.sidebar - 0.3);
        return { ...current, editor: Math.max(0.28, Math.min(maxEditor, editor)) };
      });
    };
    const onPointerUp = () => setResizing(null);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      // { once: true } 只保证触发后自我移除；若拖拽期间 resizing 被重置或组件卸载，
      // 监听器会残留并在之后任意一次 pointerup 中写入过期状态，必须显式移除
      window.removeEventListener('pointerup', onPointerUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [resizing, workspaceRef]);

  return {
    splitRatios, splitVertical,
    resizing, isResizing: resizing !== null,
    beginResize: setResizing,
    workspaceRef
  };
}