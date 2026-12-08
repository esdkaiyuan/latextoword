import type { ReactNode } from 'react';

type Props = {
  title: ReactNode;
  meta?: ReactNode;
  icon?: ReactNode;
  leading?: ReactNode;
  actions?: ReactNode;
  variant?: 'panel' | 'sidebar' | 'document';
};

/** 面板标题栏：侧栏模块、主面板与文档面板共用同一结构与样式 */
export default function PanelHeader({ title, meta, icon, leading, actions, variant = 'panel' }: Props) {
  return (
    <div className="panel-header" data-variant={variant}>
      {leading}
      <div className="panel-header-title">{icon}<span className="panel-header-name">{title}</span></div>
      {meta && <span className="panel-header-meta">{meta}</span>}
      {actions && <div className="panel-header-actions">{actions}</div>}
    </div>
  );
}
