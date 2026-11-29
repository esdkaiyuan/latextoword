/**
 * 编辑区与预览区的双向滚动同步。
 *
 * 这是最容易出回环的部分，故独立成hook：
 * 两侧滚动会互相触发，必须用「来源锁」在同一帧内阻断回环，
 * 且锁的释放必须取消上一次未执行的 rAF，否则连续两次同步会让锁提前失效、
 * 造成画面在两侧之间抖动。
 */

import { useCallback, useEffect, useRef } from 'react';
import type { EditorView } from '@codemirror/view';

type SyncSource = 'editor' | 'preview' | null;

export type ScrollSync = {
  editorViewRef: React.RefObject<EditorView | null>;
  previewStageRef: React.RefObject<HTMLDivElement | null>;
  onEditorScroll: (ratio: number) => void;
  onPreviewScroll: (event: React.UIEvent<HTMLDivElement>) => void;
  /** 切换公式时把预览滚回顶部，需在 App 的 selectedId effect 里调用 */
  resetPreviewScroll: () => void;
  /** 预览 HTML 变化后按记录的比例恢复滚动位置，避免打字时画面跳动 */
  restorePreviewScroll: (dependency: string) => void;
};

export function useScrollSync(): ScrollSync {
  const editorViewRef = useRef<EditorView | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const syncSourceRef = useRef<SyncSource>(null);
  const syncReleaseRef = useRef<number | null>(null);
  const previewRatioRef = useRef(0);

  /**
   * 设置防回环锁，并在下一帧释放。
   * 必须先取消上一个未执行的 rAF：两次滚动同步落在同一帧时，
   * 先前的释放回调会提前把锁置空，导致滚动在编辑区与预览区之间来回抖动。
   */
  const lockSyncSource = useCallback((source: Exclude<SyncSource, null>) => {
    if (syncReleaseRef.current) cancelAnimationFrame(syncReleaseRef.current);
    syncSourceRef.current = source;
    syncReleaseRef.current = requestAnimationFrame(() => {
      syncSourceRef.current = null;
      syncReleaseRef.current = null;
    });
  }, []);

  const scrollPreviewToRatio = useCallback((ratio: number) => {
    const stage = previewStageRef.current;
    if (!stage) return;
    const max = stage.scrollHeight - stage.clientHeight;
    if (max <= 0) return;
    lockSyncSource('editor');
    stage.scrollTop = ratio * max;
  }, [lockSyncSource]);

  const scrollEditorToRatio = useCallback((ratio: number) => {
    const view = editorViewRef.current;
    if (!view) return;
    const max = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
    if (max <= 0) return;
    lockSyncSource('preview');
    view.scrollDOM.scrollTop = ratio * max;
  }, [lockSyncSource]);

  const onEditorScroll = useCallback((ratio: number) => {
    if (syncSourceRef.current === 'preview') return;
    previewRatioRef.current = ratio;
    scrollPreviewToRatio(ratio);
  }, [scrollPreviewToRatio]);

  const onPreviewScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    if (syncSourceRef.current === 'editor') return;
    const stage = event.currentTarget;
    const max = stage.scrollHeight - stage.clientHeight;
    if (max <= 0) return;
    const ratio = stage.scrollTop / max;
    previewRatioRef.current = ratio;
    scrollEditorToRatio(ratio);
  }, [scrollEditorToRatio]);

  const resetPreviewScroll = useCallback(() => {
    previewRatioRef.current = 0;
    if (previewStageRef.current) previewStageRef.current.scrollTop = 0;
  }, []);

  // 用 ref 保存上一次的依赖，避开把字符串塞进依赖数组的绕行写法
  const lastDependencyRef = useRef<string | null>(null);
  const restorePreviewScroll = useCallback((dependency: string) => {
    lastDependencyRef.current = dependency;
    const stage = previewStageRef.current;
    if (!stage) return;
    const max = stage.scrollHeight - stage.clientHeight;
    if (max > 0) stage.scrollTop = previewRatioRef.current * max;
  }, []);

  useEffect(() => () => {
    if (syncReleaseRef.current) cancelAnimationFrame(syncReleaseRef.current);
  }, []);

  return {
    editorViewRef, previewStageRef,
    onEditorScroll, onPreviewScroll,
    resetPreviewScroll, restorePreviewScroll
  };
}