/**
 * 侧栏「数学符号」模块。
 *
 * 支持两种形态：基础符号网格与组合模板网格，由 symbolPaletteMode 切换。
 */

import { useEffect, useRef } from 'react';
import { MATH_SYMBOLS, MATH_TEMPLATES, SYMBOL_CATEGORIES, type MathSymbol, type MathTemplate } from '../../domain/mathSymbols';
import { FitMathPreview } from '../FormulaPreviews';
import PanelHeader from '../components/PanelHeader';
import SegmentedControl from '../components/SegmentedControl';
import EmptyState from '../components/EmptyState';

export type SymbolsModuleProps = {
  mode: 'symbols' | 'templates';
  activeCategory: string;
  /** 分类 → 该分类下符号数量，用于分类列表的计数徽标 */
  categoryCounts: Record<string, number>;
  symbols: MathSymbol[];
  onModeChange: (mode: 'symbols' | 'templates') => void;
  onCategoryChange: (category: string) => void;
  onInsert: (symbol: MathSymbol | MathTemplate) => void;
  /** 渲染符号字形用的 KaTeX HTML，失败时返回空串 */
  renderSymbol: (latex: string) => string;
  macros: Record<string, string>;
};

export function SymbolsModule({ mode, activeCategory, categoryCounts, symbols, onModeChange, onCategoryChange, onInsert, renderSymbol, macros }: SymbolsModuleProps) {
  const symbolsGridRef = useRef<HTMLDivElement>(null);
  const templatesGridRef = useRef<HTMLDivElement>(null);

  // 切换分类或模式后回到顶部，避免沿用上一个列表的滚动位置
  useEffect(() => {
    if (symbolsGridRef.current) symbolsGridRef.current.scrollTop = 0;
    if (templatesGridRef.current) templatesGridRef.current.scrollTop = 0;
  }, [mode, activeCategory]);

  return (
    <div className="symbols-module">
      <PanelHeader variant="sidebar" title="数学符号" meta={<span className="module-count">{mode === 'symbols' ? MATH_SYMBOLS.length : MATH_TEMPLATES.length}</span>} />
      <SegmentedControl className="symbol-mode-switch" stretch ariaLabel="符号面板模式" value={mode} onChange={onModeChange} options={[{ value: 'symbols', label: '基础符号' }, { value: 'templates', label: '组合模板' }]} />
      {mode === 'symbols' ? (
        <>
          <div className="symbol-category-list">
            {SYMBOL_CATEGORIES.map((category) => (
              <button key={category} className={activeCategory === category ? 'active' : ''} aria-pressed={activeCategory === category} onClick={() => onCategoryChange(category)}>
                {category}<span>{categoryCounts[category] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="sidebar-symbol-grid" ref={symbolsGridRef}>
            {symbols.length === 0 && <EmptyState compact description="该分类下暂无符号" />}
            {symbols.map((symbol) => (
              <button key={symbol.id} className={`symbol-button symbol-${symbol.style}`} onClick={() => onInsert(symbol)} title={`${symbol.label} · ${symbol.insert.trim()}`}>
                <span className="symbol-glyph" dangerouslySetInnerHTML={{ __html: renderSymbol(symbol.latex) }} />
                <span className="symbol-code">{symbol.insert.trim()}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="sidebar-template-grid" ref={templatesGridRef}>
          {MATH_TEMPLATES.map((template) => (
            <button key={template.id} className={`math-template-card math-template-${template.style}`} onClick={() => onInsert(template)} title={template.description}>
              <span className="math-template-info">
                <span className="math-template-label">{template.label}</span>
                <span className="math-template-description">{template.description}</span>
                <code>{template.insert}</code>
              </span>
              <FitMathPreview latex={template.preview} macros={macros} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}