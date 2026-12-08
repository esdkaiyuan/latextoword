import type { ReactNode } from 'react';

type Props = {
  icon?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** 紧凑模式：只有一行说明文字，用于面板内的占位与提示 */
  compact?: boolean;
  className?: string;
};

/** 空状态：文档工作区、文件查看器、命令面板与各侧栏模块共用 */
export default function EmptyState({ icon, title, description, action, compact, className }: Props) {
  return (
    <div className={className ? `empty-state ${className}` : 'empty-state'} data-compact={compact ? 'true' : undefined}>
      {icon && <div className="empty-state-icon">{icon}</div>}
      {title && <h2>{title}</h2>}
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
