import type { ReactNode } from 'react';

type Props = {
  tone?: 'info' | 'warning' | 'danger';
  title?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** 通知条：格式提示、解析错误与 PDF 错误共用 */
export default function NoticeBar({ tone = 'info', title, children, className }: Props) {
  return (
    <div className={className ? `notice-bar ${className}` : 'notice-bar'} data-tone={tone}>
      {title && <strong>{title}</strong>}
      <span>{children}</span>
    </div>
  );
}
