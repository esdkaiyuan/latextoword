import type { KeyboardEvent, ReactNode } from 'react';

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
  // tablist 语义下支持方向键切换，符合标签页的键盘预期
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // 输入法组合期间方向键属于候选词选择，不能切换标签
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (role !== 'tablist' || options.length === 0) return;
    const index = Math.max(0, options.findIndex((option) => option.value === value));
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else return;
    event.preventDefault();
    onChange(options[next].value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  return (
    <div className={className ? `segmented ${className}` : 'segmented'} data-size={size} data-stretch={stretch ? 'true' : undefined} role={role} aria-label={ariaLabel} onKeyDown={handleKeyDown}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role={role === 'tablist' ? 'tab' : undefined}
          aria-selected={role === 'tablist' ? value === option.value : undefined}
          // 标签页采用漫游 tabindex：Tab 只停在当前标签，方向键在标签间移动
          tabIndex={role === 'tablist' ? (value === option.value ? 0 : -1) : undefined}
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
