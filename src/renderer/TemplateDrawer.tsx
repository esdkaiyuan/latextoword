/**
 * 公式模板抽屉。
 *
 * 覆盖式面板，展示全部模板并支持按分类浏览与搜索。
 */

import { useEffect, useRef } from 'react';
import { Button } from '@fluentui/react-components';
import { BookOpen } from 'lucide-react';
import { TEMPLATE_CATEGORIES, type TemplateCategory, type TemplateItem } from '../domain/templates';
import { TemplateCardPreview } from './FormulaPreviews';
import PanelHeader from './components/PanelHeader';
import SearchField from './components/SearchField';
import EmptyState from './components/EmptyState';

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
  const contentRef = useRef<HTMLDivElement>(null);

  // 打开后把焦点送进搜索框，键盘用户不必从功能区逐个 Tab 才能浏览模板。
  // 用被动 effect：浮层栈在 layout effect 里记录打开前的焦点，关闭时才能归还到标签页。
  useEffect(() => {
    containerRef.current?.querySelector<HTMLInputElement>('.search-field input')?.focus();
  }, [containerRef]);

  // 切换分类或搜索词后回到顶部，否则会停在上一个列表的滚动位置，看起来像空白
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [activeCategory, search]);

  return (
    <section className="template-drawer" ref={containerRef} role="dialog" aria-label="公式模板" tabIndex={-1}>
      <PanelHeader icon={<BookOpen size={17} />} title="公式模板" meta="选择模板插入当前公式" actions={<><Button appearance="primary" size="small" onClick={onCreate}>新建模板</Button><Button appearance="subtle" onClick={onClose}>关闭</Button></>} />
      <div className="template-body">
        <div className="template-nav">
          {TEMPLATE_CATEGORIES.map((category) => (
            <button key={category} className={activeCategory === category ? 'active' : ''} aria-pressed={activeCategory === category} onClick={() => onCategoryChange(category)}>
              {category}<span>{categoryCounts[category] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="template-content" ref={contentRef}>
          <SearchField value={search} onChange={onSearchChange} placeholder="搜索模板" />
          {visibleTemplates.length === 0 && <EmptyState compact description="没有匹配的模板" />}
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