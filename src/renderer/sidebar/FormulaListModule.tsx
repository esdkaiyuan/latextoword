/**
 * 公式列表侧栏模块。
 *
 * 包含项目公式列表（含多选批量操作与拖拽排序）、批量操作栏与内置公式库。
 */

import { Button } from '@fluentui/react-components';
import { Copy, Download, Plus, Trash2, WandSparkles } from 'lucide-react';
import PanelHeader from '../components/PanelHeader';
import SearchField from '../components/SearchField';
import EmptyState from '../components/EmptyState';
import { BUILT_IN_TEMPLATES, type TemplateItem } from '../../domain/templates';
import type { FormulaItem } from '../../domain/project';

export type FormulaListModuleProps = {
  formulas: FormulaItem[];
  /** 搜索命中的项目公式 */
  visibleFormulas: FormulaItem[];
  /** 搜索命中的内置公式库条目 */
  visibleCatalog: TemplateItem[];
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
  onInsertTemplate: (latex: string, name: string) => void;
  renderSymbol: (latex: string) => string;
};

export function FormulaListModule(props: FormulaListModuleProps) {
  const {
    formulas, visibleFormulas, visibleCatalog, selectedId, batchIds, search,
    onSearchChange, onSelect, onToggleBatch, onAddFormula, onDragStart, onDragEnd, onReorder,
    onClearBatch, onCopyBatch, onExportBatch, onApplyStyleToBatch, onRemoveBatch,
    onInsertTemplate, renderSymbol
  } = props;

  return (
    <div className="formula-module">
      <PanelHeader variant="sidebar" title="公式集合" actions={<Button appearance="subtle" size="small" icon={<Plus size={15} />} onClick={onAddFormula} />} />
      <SearchField value={search} onChange={onSearchChange} placeholder="搜索公式、分类或 LaTeX" />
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
      <div className="formula-collection-scroll">
        <div className="collection-section-title">当前项目 · {formulas.length}</div>
        <div className="formula-list project-formula-list">
          {visibleFormulas.length === 0 && <EmptyState compact description={search ? '没有匹配的公式' : '项目里还没有公式'} />}
          {visibleFormulas.map((formula) => (
            <button
              key={formula.id}
              className={`formula-item ${formula.id === selectedId ? 'selected' : ''} ${batchIds.includes(formula.id) ? 'batch-selected' : ''}`}
              onClick={(event) => { if (event.ctrlKey || event.metaKey) onToggleBatch(formula.id); else onSelect(formula.id); }}
              title="拖拽可调整顺序，Ctrl/⌘ + 点击可多选"
              draggable
              onDragStart={() => onDragStart(formula.id)}
              onDragEnd={onDragEnd}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => onReorder(formula.id)}
            >
              <div className="formula-item-title">{formula.name}</div>
              <div className="formula-item-preview">{formula.latex}</div>
              <div className="formula-item-meta">{formula.displayMode === 'block' ? '块级' : '行内'} · {formula.updatedAt.slice(11, 16)}</div>
            </button>
          ))}
        </div>
        <div className="collection-section-title builtin-title">内置公式库 · {visibleCatalog.length}</div>
        <div className="formula-catalog-list">
          {visibleCatalog.length === 0 && <EmptyState compact description="内置公式库中没有匹配项" />}
          {visibleCatalog.map((template) => (
            <button key={template.id} className="formula-catalog-item" onClick={() => onInsertTemplate(template.latex, template.name)}>
              <span className="catalog-preview" dangerouslySetInnerHTML={{ __html: renderSymbol(template.latex) }} />
              <span className="catalog-info"><strong>{template.name}</strong><small>{template.category}</small></span>
            </button>
          ))}
        </div>
      </div>
      <div className="sidebar-footer">
        <span>{formulas.length} 条公式 · {BUILT_IN_TEMPLATES.length} 条内置</span>
      </div>
    </div>
  );
}