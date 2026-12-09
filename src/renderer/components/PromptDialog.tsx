/**
 * 应用内输入对话框。
 *
 * Electron 桌面端不支持 window.prompt，新建公式集、新建模板与 PDF 批注
 * 原先依赖它，在桌面版里点了没有任何反应。这里用普通模态框替代：
 * 支持多字段、必填校验、Enter 提交（多行用 Ctrl/⌘ + Enter）与 Esc 取消。
 */

import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Button } from '@fluentui/react-components';

export type PromptField = {
  key: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  multiline?: boolean;
  required?: boolean;
};

type Props = {
  title: string;
  description?: string;
  fields: PromptField[];
  confirmLabel?: string;
  onConfirm: (values: Record<string, string>) => void;
  onCancel: () => void;
};

export default function PromptDialog({ title, description, fields, confirmLabel, onConfirm, onCancel }: Props) {
  const baseId = useId();
  const [values, setValues] = useState<Record<string, string>>(
    () => Object.fromEntries(fields.map((field) => [field.key, field.defaultValue ?? '']))
  );
  /** 关闭后把焦点还给打开前的元素，避免键盘用户丢失位置 */
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const firstFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const dialogRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // 不用 autoFocus：它在提交阶段就抢焦点，会让浮层栈把对话框自己的输入框误记为「打开前的焦点」
    const node = firstFieldRef.current;
    if (node) {
      node.focus();
      if (node instanceof HTMLInputElement) node.select();
      else node.setSelectionRange(node.value.length, node.value.length);
    }
    return () => {
      if (restoreFocusRef.current?.isConnected) restoreFocusRef.current.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const trimmedValues = () => Object.fromEntries(fields.map((field) => [field.key, (values[field.key] ?? '').trim()]));
  const canConfirm = fields.every((field) => !field.required || (values[field.key] ?? '').trim() !== '');

  function submit() {
    if (!canConfirm) return;
    onConfirm(trimmedValues());
  }

  /** 模态对话框内循环 Tab，避免焦点跑到背后的工作区 */
  function onDialogKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Tab') return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('input, textarea, button:not([disabled])');
    if (!focusables?.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="prompt-backdrop" onMouseDown={onCancel} onPointerDown={(event) => event.stopPropagation()}>
      <form
        ref={dialogRef}
        className="prompt-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={onDialogKeyDown}
        onSubmit={(event) => { event.preventDefault(); submit(); }}
      >
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {fields.map((field, index) => {
          const id = `${baseId}-${field.key}`;
          const value = values[field.key] ?? '';
          const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            setValues((current) => ({ ...current, [field.key]: event.target.value }));
          };
          return (
            <label key={field.key} htmlFor={id}>
              <span>{field.label}</span>
              {field.multiline
                ? (
                  <textarea
                    id={id}
                    ref={index === 0 ? (node) => { firstFieldRef.current = node; } : undefined}
                    rows={3}
                    value={value}
                    placeholder={field.placeholder}
                    onChange={onChange}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        submit();
                      }
                    }}
                  />
                )
                : <input id={id} ref={index === 0 ? (node) => { firstFieldRef.current = node; } : undefined} value={value} placeholder={field.placeholder} onChange={onChange} />}
            </label>
          );
        })}
        <footer>
          <Button appearance="secondary" type="button" onClick={onCancel}>取消</Button>
          <Button appearance="primary" type="submit" disabled={!canConfirm}>{confirmLabel ?? '确定'}</Button>
        </footer>
      </form>
    </div>
  );
}
