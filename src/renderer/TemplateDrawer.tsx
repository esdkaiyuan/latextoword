/**
 * 公式模板抽屉。
 *
 * 覆盖式面板，展示全部模板并支持按分类浏览与搜索。
 */

import { Button } from '@fluentui/react-components';
import { BookOpen, Search } from 'lucide-react';
import { TEMPLATE_CATEGORIES, type TemplateCategory, type TemplateItem } from '../domain/templates';
import { TemplateCardPreview } from './FormulaPreviews';

export type TemplateDrawerProps = {
  activeCategory: TemplateCategory;
  visibleTemplates: TemplateItem[];
  /** 每个分类下的模板数量，用于分类列表的计数徽标 */
  categoryCounts: Record<string, number>;
  search: string;
  macros: Record<string, string>;
  onCategoryChange: (category: TemplateCategory) => void;
  onSearchChange: (value: string) => void;
  onInsert: (latex: string, name: string) => void;
  onCreate: () => void;
  onClose: () => void;
  containerRef: React.RefObject<HTMLElement | null>;
};

export function TemplateDrawer({ activeCategory, visibleTemplates, categoryCounts, search, macros, onCategoryChange, onSearchChange, onInsert, onCreate, onClose, containerRef }: TemplateDrawerProps) {
  return (
    <section className="template-drawer" ref={containerRef} role="dialog" aria-label="公式模板">
      <div className="template-header">
        <div>
          <div className="template-title"><BookOpen size={17} />公式模板</div>
          <div className="template-subtitle">选择模板插入当前公式</div>
        </div>
        <div className="panel-actions">
          <Button appearance="primary" size="small" onClick={onCreate}>新建模板</Button>
          <Button appearance="subtle" onClick={onClose}>关闭</Button>
        </div>
      </div>
      <div className="template-body">
        <div className="template-nav">
          {TEMPLATE_CATEGORIES.map((category) => (
            <button key={category} className={activeCategory === category ? 'active' : ''} onClick={() => onCategoryChange(category)}>
              {category}<span>{categoryCounts[category] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="template-content">
          <div className="template-search"><Search size={14} /><input placeholder="搜索模板" value={search} onChange={(event) => onSearchChange(event.target.value)} /></div>
          <div className="template-grid">
            {visibleTemplates.map((template) => (
              <button className="template-card" key={template.id} onClick={() => onInsert(template.latex, template.name)}>
                <div className="template-card-preview"><TemplateCardPreview latex={template.latex} macros={macros} fallback={template.latex} /></div>
                <div className="template-card-name">{template.name}</div>
                <div className="template-card-code">{template.latex}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}