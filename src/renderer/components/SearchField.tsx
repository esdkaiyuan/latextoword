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
      <input placeholder={placeholder} aria-label={ariaLabel ?? placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
