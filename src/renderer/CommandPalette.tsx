import { useEffect, useRef } from 'react';
import { Search } from 'lucide-react';
import type { SearchHit } from '../domain/search';
import EmptyState from './components/EmptyState';
import { useFocusTrap } from './useFocusTrap';

const KIND_LABEL: Record<SearchHit['kind'], string> = {
  project: '项目',
  library: '公式模板',
  symbol: '符号',
  template: '模板'
};

type Props = {
  query: string;
  hits: SearchHit[];
  activeIndex: number;
  onQuery: (query: string) => void;
  onActiveIndex: (index: number) => void;
  onPick: (hit: SearchHit) => void;
  onClose: () => void;
};

export default function CommandPalette({ query, hits, activeIndex, onQuery, onActiveIndex, onPick, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  /** 结果可能因项目变化而减少，键盘索引要收敛到有效范围 */
  const safeIndex = hits.length === 0 ? 0 : Math.min(activeIndex, hits.length - 1);
  useFocusTrap(dialogRef);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // 键盘上下移动时让选中项保持在可视区内
  useEffect(() => {
    const node = resultsRef.current?.querySelector<HTMLElement>(`[data-index="${safeIndex}"]`);
    if (typeof node?.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, hits.length]);

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" ref={dialogRef} onMouseDown={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="全局搜索面板">
        <div className="palette-input-row">
          <Search size={15} />
          <input
            ref={inputRef}
            value={query}
            placeholder="搜索公式、符号、模板（↑↓ 选择，Enter 插入）"
            aria-label="全局搜索"
            onChange={(event) => { onQuery(event.target.value); onActiveIndex(0); }}
            onKeyDown={(event) => {
              // 中文输入法用 Enter 上屏时不能顺手选中结果
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                onActiveIndex(Math.min(safeIndex + 1, Math.max(0, hits.length - 1)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                onActiveIndex(Math.max(safeIndex - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                const hit = hits[safeIndex];
                if (hit) onPick(hit);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
          />
          <span className="palette-hint">Esc 关闭</span>
        </div>
        <div className="palette-results" ref={resultsRef}>
          {hits.length === 0 && <EmptyState compact description="没有匹配结果" />}
          {hits.map((hit, index) => (
            <button
              type="button"
              key={`${hit.kind}-${hit.id}`}
              data-index={index}
              className={`palette-item ${index === safeIndex ? 'active' : ''}`}
              // 用 mousemove 而不是 mouseenter：方向键滚动列表时，静止的鼠标不应抢走选中项
              onMouseMove={() => onActiveIndex(index)}
              onClick={() => onPick(hit)}
            >
              <span className={`palette-kind kind-${hit.kind}`}>{KIND_LABEL[hit.kind]}</span>
              <span className="palette-title">{hit.title}</span>
              <span className="palette-subtitle">{hit.subtitle}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
