/**
 * 工作台常量与选项表。
 *
 * 这些数据原先内联在 App.tsx 顶部，与组件逻辑混在一起。
 * 抽出后 App 只保留状态编排，选项表可以被多个面板组件直接引用。
 */

import type { ImportMode } from '../domain/fileCompatibility';

export const FONT_OPTIONS = [
  { family: 'Cambria Math', label: 'Cambria Math · Word 默认' },
  { family: 'STIX Two Math', label: 'STIX Two Math · 学术出版' },
  { family: 'Libertinus Math', label: 'Libertinus Math · 现代 LaTeX' },
  { family: 'Noto Sans Math', label: 'Noto Sans Math · 无衬线' },
  { family: 'Latin Modern Math', label: 'Latin Modern Math · 经典 TeX' },
  { family: 'Times New Roman', label: 'Times New Roman' },
  { family: 'Arial', label: 'Arial' },
  { family: '宋体', label: '宋体' }
] as const;

export const THEMES = [
  { id: 'white', name: '白', color: '#3b82f6', soft: '#edf4ff' },
  { id: 'cream', name: '米白', color: '#b47a3c', soft: '#f7eddd' },
  { id: 'black', name: '黑', color: '#9cc4ff', soft: '#2c3c52' },
  { id: 'aqua', name: '青湖蓝', color: '#0f8798', soft: '#e3f5f8' },
  { id: 'grass', name: '青草绿', color: '#4d9852', soft: '#e7f5e7' },
  { id: 'gray', name: '低调灰', color: '#6f7b88', soft: '#e9edf1' }
] as const;

export const COPY_FORMATS = [
  { id: 'mathml', label: 'Word 公式' },
  { id: 'html', label: 'HTML' },
  { id: 'latex', label: 'LaTeX' },
  { id: 'png', label: 'PNG 图片' }
] as const;

export type CopyFormat = typeof COPY_FORMATS[number]['id'];
export type ThemeId = typeof THEMES[number]['id'];

export const RIBBON_TABS = ['start', 'insert', 'templates', 'export', 'view'] as const;
export const LAYOUT_MODES = ['split', 'editor', 'preview'] as const;
export const SIDEBAR_MODULES = ['files', 'formulas', 'symbols', 'templates', 'modeling', 'macros'] as const;
export const WORKSPACE_MODES = ['formulas', 'documents'] as const;

export type RibbonTab = typeof RIBBON_TABS[number];
export type LayoutMode = typeof LAYOUT_MODES[number];
export type SidebarModule = typeof SIDEBAR_MODULES[number];
export type WorkspaceMode = typeof WORKSPACE_MODES[number];

/** localStorage 键集中在此，避免各处硬编码字符串拼错 */
export const STORAGE_KEYS = {
  copyFormat: 'formula-workbench.copy-format',
  theme: 'formula-workbench.theme',
  splitOrientation: 'formula-workbench.split-orientation',
  importMode: 'formula-workbench.import-mode',
  customTemplates: 'formula-workbench.custom-templates',
  layoutMode: 'formula-workbench.layout-mode',
  sidebarModule: 'formula-workbench.sidebar-module',
  showFormulaList: 'formula-workbench.show-formula-list',
  activeRibbonTab: 'formula-workbench.active-ribbon-tab'
} as const;

/** 识别模式的展示名，文件面板与导入流程共用 */
export function importModeLabel(mode: ImportMode): string {
  return mode === 'auto' ? '自动' : mode === 'offline' ? '本地离线' : '联网识别';
}