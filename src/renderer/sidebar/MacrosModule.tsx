/**
 * 侧栏「宏定义」模块。
 *
 * 从 App 拆出：只依赖宏数据与四个回调，不触碰 App 内部状态。
 */

import { Button } from '@fluentui/react-components';
import { X } from 'lucide-react';
import PanelHeader from '../components/PanelHeader';
import EmptyState from '../components/EmptyState';

export type MacrosModuleProps = {
  macros: Record<string, string>;
  macroName: string;
  macroBody: string;
  onMacroNameChange: (value: string) => void;
  onMacroBodyChange: (value: string) => void;
  onAdd: () => void;
  onRemove: (name: string) => void;
};

export function MacrosModule({ macros, macroName, macroBody, onMacroNameChange, onMacroBodyChange, onAdd, onRemove }: MacrosModuleProps) {
  return (
    <div className="macros-module">
      <PanelHeader variant="sidebar" title="宏定义" meta={<span className="module-count">{Object.keys(macros).length}</span>} />
      <div className="macros-hint">宏在预览、图片与 DOCX 导出中统一生效，例如 <code>{'\\R'}</code> → <code>{'\\mathbb{R}'}</code></div>
      <div className="macro-list">
        {Object.keys(macros).length === 0 && <EmptyState compact description="还没有宏定义，在下方填写名称与内容即可添加" />}
        {Object.entries(macros).map(([name, body]) => (
          <div className="macro-row" key={name}>
            <code className="macro-name">{name}</code>
            <span className="macro-arrow">→</span>
            <code className="macro-body">{body}</code>
            <button type="button" onClick={() => onRemove(name)} aria-label={`删除宏 ${name}`}><X size={12} /></button>
          </div>
        ))}
      </div>
      <div className="macro-editor">
        <input
          placeholder="\R"
          value={macroName}
          onChange={(event) => onMacroNameChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onAdd(); } }}
          aria-label="宏名称"
        />
        <input
          placeholder="\mathbb{R}"
          value={macroBody}
          onChange={(event) => onMacroBodyChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onAdd(); } }}
          aria-label="宏内容"
        />
        <Button appearance="primary" size="small" onClick={onAdd}>添加</Button>
      </div>
    </div>
  );
}