import { Search } from 'lucide-react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  className?: string;
};

/** 搜索框：侧栏模块与模板抽屉共用 */
export default function SearchField({ value, onChange, placeholder, ariaLabel, className }: Props) {
  return (
    <div className={className ? `search-field ${className}` : 'search-field'}>
      <Search size={14} />
      <input
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // 组合输入中的 Esc 属于输入法，不能清空或关闭
          if (event.nativeEvent.isComposing) return;
          // 有内容时 Esc 先清空搜索；为空时留给浮层栈关闭浮层
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            event.stopPropagation();
            onChange('');
          }
        }}
      />
    </div>
  );
}
