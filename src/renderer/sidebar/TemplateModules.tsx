/**
 * 侧栏「公式模板」与「数学建模」两个模块。
 *
 * 两者共用同一份 visibleTemplates 与搜索框，样式骨架一致，故放在同一文件。
 */

import { Button } from '@fluentui/react-components';
import type { TemplateItem } from '../../domain/templates';
import PanelHeader from '../components/PanelHeader';
import SearchField from '../components/SearchField';
import EmptyState from '../components/EmptyState';

type TemplateListProps = {
  templates: TemplateItem[];
  search: string;
  onSearchChange: (value: string) => void;
  onInsert: (latex: string, name: string) => void;
};

type TemplatesModuleProps = TemplateListProps & {
  /** 打开完整模板抽屉；侧栏只展示前 12 条 */
  onOpenDrawer: () => void;
};

/** 侧栏「公式模板」：只展示前 12 条，完整列表在模板抽屉里。 */
export function TemplatesModule({ templates, search, onSearchChange, onInsert, onOpenDrawer }: TemplatesModuleProps) {
  return (
    <div className="templates-module">
      <PanelHeader variant="sidebar" title="公式模板" actions={<Button appearance="subtle" size="small" onClick={onOpenDrawer}>展开</Button>} />
      <SearchField value={search} onChange={onSearchChange} placeholder="搜索模板" />
      <div className="sidebar-template-list">
        {templates.length === 0 && <EmptyState compact description="没有匹配的模板" />}
        {templates.slice(0, 12).map((template) => (
          <button key={template.id} className="sidebar-template-card" onClick={() => onInsert(template.latex, template.name)}>
            <span className="template-mini-glyph">{template.name.slice(0, 1)}</span>
            <span><strong>{template.name}</strong><small>{template.latex}</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 侧栏「数学建模」：展示全部匹配项，卡片副标题换成标签。 */
export function ModelingModule({ templates, search, onSearchChange, onInsert }: TemplateListProps) {
  return (
    <div className="templates-module modeling-module">
      <PanelHeader variant="sidebar" title="数学建模公式" meta={<span className="module-count">{templates.length}</span>} />
      <SearchField value={search} onChange={onSearchChange} placeholder="搜索建模公式" />
      <div className="modeling-intro">优化、微分方程、统计推断、数值计算与运筹学</div>
      <div className="sidebar-template-list">
        {templates.length === 0 && <EmptyState compact description="没有匹配的建模公式" />}
        {templates.map((template) => (
          <button key={template.id} className="sidebar-template-card modeling-card" onClick={() => onInsert(template.latex, template.name)}>
            <span className="template-mini-glyph">{template.name.slice(0, 1)}</span>
            <span><strong>{template.name}</strong><small>{template.tags.join(' · ')}</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}