import type { ReactNode } from 'react';

export type SegmentedOption<T extends string> = { value: T; label: ReactNode; title?: string; ariaLabel?: string };

type Props<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  role?: 'group' | 'tablist';
  size?: 'sm' | 'md';
  /** 让每个选项等分可用宽度（侧栏里的模式切换） */
  stretch?: boolean;
  className?: string;
};

/** 分段切换：工作区切换、显示方式、符号模式与状态栏布局共用 */
export default function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, role = 'group', size = 'sm', stretch, className }: Props<T>) {
  return (
    <div className={className ? `segmented ${className}` : 'segmented'} data-size={size} data-stretch={stretch ? 'true' : undefined} role={role} aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role={role === 'tablist' ? 'tab' : undefined}
          aria-selected={role === 'tablist' ? value === option.value : undefined}
          className={value === option.value ? 'active' : ''}
          title={option.title}
          aria-label={option.ariaLabel}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
