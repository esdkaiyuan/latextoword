/**
 * 公式列表侧栏模块。
 *
 * 只负责当前项目的公式列表：搜索、多选批量操作与拖拽排序。
 * 公式模板统一放在模板抽屉，避免两处重复。
 */

import { useEffect, useRef } from 'react';
import { Button } from '@fluentui/react-components';
import { Copy, Download, Plus, Trash2, WandSparkles } from 'lucide-react';
import PanelHeader from '../components/PanelHeader';
import SearchField from '../components/SearchField';
import EmptyState from '../components/EmptyState';
import type { FormulaItem } from '../../domain/project';

export type FormulaListModuleProps = {
  formulas: FormulaItem[];
  /** 搜索命中的项目公式 */
  visibleFormulas: FormulaItem[];
  selectedId: string;
  batchIds: string[];
  search: string;
  onSearchChange: (value: string) => void;
  onSelect: (id: string) => void;
  /** Ctrl/⌘ + 点击切换多选 */
  onToggleBatch: (id: string) => void;
  onAddFormula: () => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onReorder: (targetId: string) => void;
  onClearBatch: () => void;
  onCopyBatch: () => void;
  onExportBatch: () => void;
  onApplyStyleToBatch: () => void;
  onRemoveBatch: () => void;
};

export function FormulaListModule(props: FormulaListModuleProps) {
  const {
    formulas, visibleFormulas, selectedId, batchIds, search,
    onSearchChange, onSelect, onToggleBatch, onAddFormula, onDragStart, onDragEnd, onReorder,
    onClearBatch, onCopyBatch, onExportBatch, onApplyStyleToBatch, onRemoveBatch
  } = props;

  const listRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 搜索条件变化后先回到顶部，否则结果变少时会停在一片空白上
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [search]);

  // 从命令面板或状态栏切换公式时，让选中项滚回可视区
  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-formula-id="${selectedId}"]`);
    if (typeof node?.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
  }, [selectedId, search]);

  return (
    <div className="formula-module">
      <PanelHeader variant="sidebar" title="公式集合" actions={<Button appearance="subtle" size="small" icon={<Plus size={15} />} onClick={onAddFormula} title="新建公式" aria-label="新建公式" />} />
      <SearchField value={search} onChange={onSearchChange} placeholder="搜索公式名称或 LaTeX" />
      {batchIds.length > 0 && (
        <div className="batch-bar">
          <span className="batch-count">已选 {batchIds.length} 条</span>
          <div className="batch-actions">
            <Button size="small" appearance="subtle" icon={<Copy size={13} />} onClick={onCopyBatch}>复制</Button>
            <Button size="small" appearance="subtle" icon={<Download size={13} />} onClick={onExportBatch}>导出</Button>
            <Button size="small" appearance="subtle" icon={<WandSparkles size={13} />} onClick={onApplyStyleToBatch}>同步样式</Button>
            <Button size="small" appearance="subtle" icon={<Trash2 size={13} />} onClick={onRemoveBatch}>删除</Button>
            <Button size="small" appearance="subtle" onClick={onClearBatch}>取消</Button>
          </div>
        </div>
      )}
      <div className="formula-collection-scroll" ref={scrollRef}>
        <div className="collection-section-title">当前项目 · {formulas.length}</div>
        <div className="formula-list project-formula-list" ref={listRef}>
          {visibleFormulas.length === 0 && <EmptyState compact description={search ? '没有匹配的公式' : '项目里还没有公式'} />}
          {visibleFormulas.map((formula) => (
            <button
              key={formula.id}
              data-formula-id={formula.id}
              className={`formula-item ${formula.id === selectedId ? 'selected' : ''} ${batchIds.includes(formula.id) ? 'batch-selected' : ''}`}
              onClick={(event) => { if (event.ctrlKey || event.metaKey) onToggleBatch(formula.id); else onSelect(formula.id); }}
              title="拖拽可调整顺序，Ctrl/⌘ + 点击可多选"
              draggable
              onDragStart={(event) => {
                // jsdom 的合成事件没有 dataTransfer，判空以避免测试环境抛错
                event.dataTransfer?.setData('text/plain', formula.id);
                if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
                onDragStart(formula.id);
              }}
              onDragEnd={onDragEnd}
              onDragOver={(event) => {
                event.preventDefault();
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(event) => { event.preventDefault(); onReorder(formula.id); }}
            >
              <div className="formula-item-title">{formula.name}</div>
              <div className="formula-item-preview">{formula.latex}</div>
              <div className="formula-item-meta">{formula.displayMode === 'block' ? '块级' : '行内'} · {formula.updatedAt.slice(11, 16)}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}