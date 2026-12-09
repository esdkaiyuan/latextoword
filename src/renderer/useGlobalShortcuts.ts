/**
 * 全局快捷键注册表。
 *
 * 此前 Ctrl+K、Ctrl+Shift+V 与工作台快捷键分散在三个 window 监听器加一个 div 的
 * onKeyDown 里，各自判断工作区模式与可编辑目标。这里统一成一张表：
 * 一处注册、一处判断作用域与可编辑豁免，文档模式的 Ctrl+S / Ctrl+O 也不会重复触发。
 */

import { useEffect, useRef } from 'react';

export type Shortcut = {
  /** 小写键名，如 'k'、'enter'、'z' */
  key: string;
  /** 是否要求同时按下 Shift，缺省为不要求 */
  shift?: boolean;
  /** 作用域：只在当前作用域匹配时触发，缺省表示任何模式都触发 */
  scope?: string;
  /**
   * 可编辑目标（输入框 / 文本域 / 下拉 / 富文本）中的行为：
   * false（缺省）= 不触发，true = 照常触发，'code-editor' = 仅在非普通输入框时触发。
   */
  editable?: boolean | 'code-editor';
  /** 模态浮层打开时仍生效；只用于命令面板的开关，其余快捷键应让位给浮层 */
  alwaysActive?: boolean;
  run: () => void;
};

function inPlainField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select')) || (target.isContentEditable && !target.closest('.cm-editor'));
}

function inEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

export function useGlobalShortcuts(scope: string, shortcuts: Shortcut[]) {
  const latest = useRef({ scope, shortcuts });
  latest.current = { scope, shortcuts };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 输入法组合过程中（keyCode 229）的按键属于候选词操作，不能当快捷键处理
      if (event.isComposing || event.keyCode === 229) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const { scope: currentScope, shortcuts: list } = latest.current;
      // 模态浮层（命令面板、导入复核、识别设置、输入对话框）打开时，
      // 只允许显式声明 alwaysActive 的快捷键，避免在浮层后面误触保存/打开/新建。
      const blocked = Boolean(document.querySelector('[aria-modal="true"]'));
      for (const shortcut of list) {
        if (shortcut.key !== key || (shortcut.shift ?? false) !== event.shiftKey) continue;
        if (shortcut.scope !== undefined && shortcut.scope !== currentScope) continue;
        if (blocked && !shortcut.alwaysActive) continue;
        const editable = shortcut.editable ?? false;
        if (editable === false && inEditable(event.target)) continue;
        if (editable === 'code-editor' && inPlainField(event.target)) continue;
        event.preventDefault();
        shortcut.run();
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
