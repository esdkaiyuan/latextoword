import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Button, Dropdown, FluentProvider, Option, Tooltip, webDarkTheme, webLightTheme
} from '@fluentui/react-components';
import {
  Braces, ChevronLeft, ClipboardPaste, Copy, Download, FileImage,
  Columns2, FilePlus2, FileText, FolderOpen, ImageDown, Maximize2, Minimize2,
  PanelLeft, PanelLeftClose, PanelRight, PanelRightClose, PanelRightOpen, Pencil, Check, Plus, Redo2, Rows2,
  Search, Settings2, Sigma, Undo2, Upload, WandSparkles, List
} from 'lucide-react';
import { createProject, effectiveStyle, mergeImportedFormulas, parseProject, reorderFormulas, updateFormula, type FormulaItem, type ProjectFile } from '../domain/project';
import { BUILT_IN_TEMPLATES, type TemplateCategory } from '../domain/templates';
import { decodeBase64File } from '../domain/fileDecoding';
import { isOnlineOcrSupported, supportedImportAccept } from '../domain/fileCompatibility';
import { extractImportedFile, type ImportFileEntry } from '../domain/fileImportCoordinator';
import { renderLatex } from '../domain/mathPreview';
import { MATH_SYMBOLS, MATH_TEMPLATES, SYMBOL_CATEGORIES, type MathSymbol, type MathTemplate } from '../domain/mathSymbols';
import { DRAFT_STORAGE_KEY, formatSavedAt, parseDraft, serializeDraft } from '../domain/persistence';
import { sanitizeFileName } from '../domain/imageExport';
import { buildDocxParts, type DocxFormula } from '../domain/docx';
import { extractMathml, mathmlToLatex } from '../domain/mathmlToLatex';
import { searchEverything, type SearchHit } from '../domain/search';
import { buildFormulaImage, svgToPngDataUrl } from './rasterize';
import { getKatexCssWithFonts } from './katexAssets';
import LatexEditor, { type CursorPosition } from './LatexEditor';
import CommandPalette from './CommandPalette';
import FileViewer, { type ViewerFile } from './FileViewer';
import DocumentWorkspaceView from './workbench/DocumentWorkspaceView';
import PanelHeader from './components/PanelHeader';
import SegmentedControl from './components/SegmentedControl';
import NoticeBar from './components/NoticeBar';
import PromptDialog, { type PromptField } from './components/PromptDialog';
import { useDocumentWorkspace } from './useDocumentWorkspace';
import { hasUnsavedDocumentWork } from '../domain/documentSession';
import ImportSettings from './ImportSettings';
import ImportReview from './ImportReview';
import { prepareImageForLocalOcr } from './prepareImageForLocalOcr';
import { useWorkbenchPreferences } from './useWorkbenchPreferences';
import { useGlobalShortcuts } from './useGlobalShortcuts';
import { useOverlayStack } from './useOverlayStack';
import { useProjectHistory } from './useProjectHistory';
import { useScrollSync } from './useScrollSync';
import { useSplitResizing, type ResizeHandle } from './useSplitResizing';
import { FilesModule } from './sidebar/FilesModule';
import { FormulaListModule } from './sidebar/FormulaListModule';
import { TemplateDrawer } from './TemplateDrawer';
import { MacrosModule } from './sidebar/MacrosModule';
import { SymbolsModule } from './sidebar/SymbolsModule';
import { COPY_FORMATS, FONT_OPTIONS, THEMES, type CopyFormat, type LayoutMode, type RibbonTab, type SidebarModule, type ThemeId, type WorkspaceMode } from './workbenchOptions';

function newFormula(name: string, latex: string, mode: FormulaItem['displayMode'] = 'block'): FormulaItem {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), name, latex, displayMode: mode, style: {}, tags: [], createdAt: now, updatedAt: now };
}

/** 应用内输入对话框的请求；桌面版 Electron 不支持 window.prompt，统一走这里 */
type PromptRequest = {
  title: string;
  description?: string;
  fields: PromptField[];
  confirmLabel?: string;
  onConfirm: (values: Record<string, string>) => void;
} | null;

function App() {
  const [initial] = useState(() => {
    const draft = parseDraft(localStorage.getItem(DRAFT_STORAGE_KEY));
    return { project: draft?.project ?? createProject('我的公式集'), restoredAt: draft?.savedAt ?? null };
  });
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('formulas');
  const {
    splitRatios, splitVertical, isResizing,
    beginResize, resizeBy, workspaceRef
  } = useSplitResizing(workspaceMode);

  const {
    editorViewRef, previewStageRef,
    onEditorScroll, onPreviewScroll,
    resetPreviewScroll, restorePreviewScroll
  } = useScrollSync();

  const {
    copyFormat, setCopyFormat,
    splitOrientation, setSplitOrientation,
    importMode, setImportMode,
    themeId, applyTheme,
    customTemplates, setCustomTemplates,
    layoutMode, setLayoutMode,
    sidebarModule, setSidebarModule,
    showFormulaList, setShowFormulaList,
    activeRibbonTab, setActiveRibbonTab
  } = useWorkbenchPreferences();
  const [selectedId, setSelectedId] = useState(initial.project.formulas[0].id);
  const [activeCategory, setActiveCategory] = useState<TemplateCategory>('基础');
  const [templateSearch, setTemplateSearch] = useState('');
  const [formulaSearch, setFormulaSearch] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [message, setMessage] = useState(initial.restoredAt ? `已恢复 ${formatSavedAt(initial.restoredAt)} 的未保存编辑` : '已保存到本地');
  const [autoSavedAt, setAutoSavedAt] = useState<string | null>(initial.restoredAt);
  const {
    project, projectRef,
    commit: commitProject, replace: replaceProject,
    undo, redo
  } = useProjectHistory({ initial: initial.project, selectedId, onSelect: setSelectedId, onMessage: setMessage });

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [macroName, setMacroName] = useState('');
  const [macroBody, setMacroBody] = useState('');

  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1, lines: 1 });
  const [recentProjects, setRecentProjects] = useState<string[]>([]);
  const [viewer, setViewer] = useState<{ files: ViewerFile[]; index: number } | null>(null);

  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showOcrSettings, setShowOcrSettings] = useState(false);
  const [mathpixConfigured, setMathpixConfigured] = useState(false);
  const [ocrSettingsBusy, setOcrSettingsBusy] = useState(false);

  const [activeImport, setActiveImport] = useState<{ name: string; stage: string; percent: number } | null>(null);
  const [pendingImport, setPendingImport] = useState<{ formulas: FormulaItem[]; report: string[] } | null>(null);
  const [promptRequest, setPromptRequest] = useState<PromptRequest>(null);
  const [activeSymbolCategory, setActiveSymbolCategory] = useState(SYMBOL_CATEGORIES[0]);
  const [symbolPaletteMode, setSymbolPaletteMode] = useState<'symbols' | 'templates'>('symbols');
  const [documentDirty, setDocumentDirty] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPreviewEditing, setIsPreviewEditing] = useState(false);
  const [previewDraft, setPreviewDraft] = useState('');
  /** 字号输入过程中保留原始文本，避免输入 20 时被即时钳制成 6；null 表示跟随当前公式字号 */
  const [fontSizeDraft, setFontSizeDraft] = useState<string | null>(null);
  // 整文档工作区与公式工作台共用同一套骨架，会话状态提升到 App 以便命令区、标题栏与状态栏直接消费
  const documents = useDocumentWorkspace({ onDirtyChange: setDocumentDirty, onExtractFormulas: extractDocumentFormulas, onOcrProgress: setActiveImport });
  const documentsUnsaved = hasUnsavedDocumentWork(documents.session, documents.previousSession);
  const documentsCanSave = Boolean(documents.session && documents.session.mode !== 'readonly');

  const importRef = useRef<HTMLInputElement>(null);
  const openFileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const themePopoverRef = useRef<HTMLDivElement>(null);
  const themeTriggerRef = useRef<HTMLButtonElement>(null);
  const templateDrawerRef = useRef<HTMLElement>(null);
  /** 功能区标签栏：点击标签不触发「外部点击关闭」，由 selectRibbonTab 统一决定抽屉开合 */
  const ribbonTabsRef = useRef<HTMLDivElement>(null);
  const dragIdRef = useRef<string | null>(null);
  /** 右侧预览正在编辑哪条公式；切换选中项时用它判断是否需要放弃草稿 */
  const previewEditIdRef = useRef<string | null>(null);
  /** 开始编辑预览时的公式快照；期间公式被编辑器/模板改动过就不能再用草稿覆盖 */
  const previewEditBaselineRef = useRef<string | null>(null);
  /** 防止重复点击或边读边拖再触发一次导入：两次导入会互相覆盖待复核结果与进度 */
  const importBusyRef = useRef(false);
  /** 上次打开或保存到文件时的项目快照，用于在替换项目前确认是否有未保存修改 */
  const formulaBaselineRef = useRef(JSON.stringify(initial.project));

  useEffect(() => {
    window.desktop?.window.setTheme(themeId);
  }, [themeId]);

  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '');
    folderRef.current?.setAttribute('directory', '');
  }, []);

  useEffect(() => {
    if (!window.desktop) return;
    window.desktop.project.recent().then(setRecentProjects).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!window.desktop) return;
    window.desktop.ocr.mathpixStatus().then((status) => setMathpixConfigured(status.configured)).catch(() => undefined);
  }, []);

  useEffect(() => {
    const unsubscribe = window.desktop?.ocr.onProgress((progress) => {
      setActiveImport({ name: progress.name, stage: progress.stage, percent: progress.percent });
    });
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraft(project, savedAt));
        setAutoSavedAt(savedAt);
      } catch {
        // 项目过大或存储配额不足时不能反复抛未捕获异常，明确提示用户改用“保存项目”。
        setMessage('自动保存失败：本地存储空间不足，请保存项目到文件');
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [project]);

  // 关闭窗口前同步落盘草稿：自动保存有 600ms 延迟，防止最后几次输入随窗口关闭丢失
  useEffect(() => {
    const flushDraft = () => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraft(projectRef.current, new Date().toISOString()));
      } catch {
        // 存储配额不足时自动保存流程已经提示过，关闭时不再阻塞
      }
    };
    window.addEventListener('beforeunload', flushDraft);
    return () => window.removeEventListener('beforeunload', flushDraft);
  }, []);

  // 浮层栈：越靠后的条目越靠上，Esc 与外部点击只作用于最顶层（命令面板自行处理 Esc）
  useOverlayStack([
    { id: 'templates', open: showTemplates, onClose: () => setShowTemplates(false), containerRef: templateDrawerRef, triggerRef: ribbonTabsRef },
    { id: 'theme', open: showThemePicker, onClose: () => setShowThemePicker(false), containerRef: themePopoverRef, triggerRef: themeTriggerRef },
    { id: 'ocr-settings', open: showOcrSettings, onClose: () => setShowOcrSettings(false) },
    { id: 'viewer', open: Boolean(viewer), onClose: () => setViewer(null) },
    { id: 'import-review', open: Boolean(pendingImport), onClose: () => setPendingImport(null) },
    // 命令面板的 Esc 交给浮层栈：焦点可能已移到结果按钮上，只在输入框里监听会漏掉
    { id: 'palette', open: paletteOpen, onClose: () => setPaletteOpen(false) },
    // 对话框自己处理 Esc，交给它比栈里再关一次更稳
    { id: 'prompt', open: Boolean(promptRequest), onClose: () => setPromptRequest(null), handlesEscape: true }
  ]);


  const selected = project.formulas.find((formula) => formula.id === selectedId) ?? project.formulas[0];
  const style = effectiveStyle(project, selected);
  const preview = useMemo(() => renderLatex(selected.latex, selected.displayMode, project.macros), [selected.latex, selected.displayMode, project.macros]);

  // 切换公式时预览与编辑区都回到顶部，避免长公式停留在上一次的滚动位置
  useEffect(() => {
    resetPreviewScroll();
    const view = editorViewRef.current;
    if (view) view.scrollDOM.scrollTop = 0;
  }, [selectedId, resetPreviewScroll, editorViewRef]);

  // 预览重渲染后保持滚动位置，避免打字时画面跳动；必须在布局阶段执行，
  // 否则浏览器会先绘制一帧未回滚的位置再纠正，表现为画面跳动
  useLayoutEffect(() => {
    restorePreviewScroll(preview.html);
  }, [preview.html, restorePreviewScroll]);

  const visibleFormulas = project.formulas.filter((formula) => `${formula.name} ${formula.latex}`.toLowerCase().includes(formulaSearch.toLowerCase()));
  // 必须 memo：allTemplates 若每次渲染新建引用，下面的 paletteHits useMemo 永远不会命中，
  // 命令面板每敲一个字符都会重建全部数据源并全量重跑搜索
  const allTemplates = useMemo(() => [...BUILT_IN_TEMPLATES, ...customTemplates], [customTemplates]);
  // 抽屉的分类徽标原先每次渲染都对全部模板做一遍 filter，改为随模板集变化重算
  const templateCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const template of allTemplates) counts[template.category] = (counts[template.category] ?? 0) + 1;
    return counts;
  }, [allTemplates]);
  const visibleTemplates = allTemplates.filter((template) => template.category === activeCategory && `${template.name} ${template.latex} ${template.tags.join(' ')}`.toLowerCase().includes(templateSearch.toLowerCase()));
  const visibleSymbols = MATH_SYMBOLS.filter((symbol) => symbol.category === activeSymbolCategory);
  // 分类计数原先在符号面板与浮层面板各filter 一遍，改成一次预计算
  const symbolCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const symbol of MATH_SYMBOLS) counts[symbol.category] = (counts[symbol.category] ?? 0) + 1;
    return counts;
  }, []);
  const currentCopyLabel = COPY_FORMATS.find((format) => format.id === copyFormat)?.label ?? 'Word 公式';
  const paletteHits = useMemo(
    () => (paletteOpen
      ? searchEverything(paletteQuery, {
        project: project.formulas.map((formula) => ({ id: formula.id, name: formula.name, latex: formula.latex })),
        library: allTemplates.map((template) => ({ id: template.id, name: template.name, latex: template.latex, category: template.category })),
        symbols: MATH_SYMBOLS.map((symbol) => ({ id: symbol.id, label: symbol.label, insert: symbol.insert, category: symbol.category })),
        templates: MATH_TEMPLATES.map((template) => ({ id: template.id, label: template.label, description: template.description, insert: template.insert, caretOffset: template.caretOffset }))
      })
      : []),
    [paletteOpen, paletteQuery, project.formulas, allTemplates]
  );

  function mathPreviewHtml(latex: string, displayMode: 'inline' | 'block' = 'inline'): string {
    const result = renderLatex(latex, displayMode, project.macros);
    return result.ok ? result.html : '';
  }

  function patchSelected(patch: Partial<Pick<FormulaItem, 'name' | 'latex' | 'displayMode' | 'style' | 'tags'>>) {
    commitProject((current) => updateFormula(current, selected.id, patch));
  }

  function insertTemplate(latex: string, name: string) {
    patchSelected({ latex, name });
    setMessage(`已插入模板：${name}`);
  }

  function insertSnippet(snippet: string, caretOffset: number, label: string) {
    const view = editorViewRef.current;
    if (!view) {
      patchSelected({ latex: `${selected.latex}${snippet}` });
      setMessage(`已插入：${label}`);
      return;
    }
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + caretOffset },
      scrollIntoView: true
    });
    view.focus();
    setMessage(`已插入：${label}`);
  }

  function insertSymbol(symbol: MathSymbol | MathTemplate) {
    insertSnippet(symbol.insert, 'caretOffset' in symbol ? symbol.caretOffset : symbol.insert.length, symbol.label);
  }

  function pickSearchHit(hit: SearchHit) {
    setPaletteOpen(false);
    if (hit.kind === 'project') {
      setSelectedId(hit.id);
      setMessage(`已切换到公式：${hit.title}`);
      return;
    }
    if (hit.kind === 'library') {
      insertTemplate(hit.latex, hit.title);
      return;
    }
    insertSnippet(hit.insert, hit.caretOffset ?? hit.insert.length, hit.title);
  }

  function addCustomTemplate() {
    setPromptRequest({
      title: '新建公式模板',
      description: `模板会保存到当前分类「${activeCategory}」，之后可从模板面板再次插入。`,
      fields: [
        { key: 'name', label: '模板名称', defaultValue: '我的公式模板', required: true },
        { key: 'latex', label: 'LaTeX 内容', defaultValue: selected.latex, multiline: true, required: true }
      ],
      confirmLabel: '保存模板',
      onConfirm: (values) => {
        setPromptRequest(null);
        setCustomTemplates((current) => [...current, { id: `custom-${crypto.randomUUID()}`, name: values.name, latex: values.latex, category: activeCategory, tags: ['自定义'] }]);
        setMessage(`已保存自定义模板：${values.name}`);
      }
    });
  }

  function selectTheme(nextTheme: ThemeId) {
    applyTheme(nextTheme);
    setShowThemePicker(false);
  }

  function selectRibbonTab(tab: RibbonTab) {
    // 再次点击「模板」标签切换抽屉，而不是先关后开
    if (tab === 'templates' && activeRibbonTab === 'templates') {
      setShowTemplates((value) => !value);
      return;
    }
    setActiveRibbonTab(tab);
    // 模板抽屉只属于「模板」标签页，切换到其他标签页时收起，避免遮挡工作区
    setShowTemplates(tab === 'templates');
  }

  /** 状态栏提示按当前工作区投递，文档模式下公式消息不可见 */
  function notifyMessage(text: string) {
    if (workspaceMode === 'documents') documents.notify(text);
    else setMessage(text);
  }

  function changeLayout(mode: LayoutMode) {
    setLayoutMode(mode);
    notifyMessage(mode === 'split' ? '已恢复左右分屏' : mode === 'editor' ? '已展开编辑区' : '已展开预览区');
  }

  function toggleOrientation() {
    const next = splitOrientation === 'vertical' ? 'horizontal' : 'vertical';
    setSplitOrientation(next);
    setLayoutMode('split');
    notifyMessage(next === 'vertical' ? '已切换为上下分屏' : '已切换为左右分屏');
  }

  function collapsePreview() {
    setLayoutMode('editor');
    setMessage('预览区已向右收起');
  }

  // 切换公式时退出右侧预览编辑，避免把上一条公式的草稿写进新选中的公式。
  useEffect(() => {
    if (!isPreviewEditing || previewEditIdRef.current === selectedId) return;
    previewEditIdRef.current = null;
    previewEditBaselineRef.current = null;
    setIsPreviewEditing(false);
    setPreviewDraft('');
  }, [selectedId, isPreviewEditing]);

  function beginPreviewEdit() {
    previewEditIdRef.current = selected.id;
    previewEditBaselineRef.current = selected.latex;
    setLayoutMode('split');
    setPreviewDraft(selected.latex);
    setIsPreviewEditing(true);
    setMessage('正在编辑右侧预览公式');
  }

  function finishPreviewEdit() {
    // 只写回开始编辑时的那条公式；期间切换选中项不会再覆盖别的公式。
    const targetId = previewEditIdRef.current;
    const baseline = previewEditBaselineRef.current;
    previewEditIdRef.current = null;
    previewEditBaselineRef.current = null;
    setIsPreviewEditing(false);
    const target = targetId ? projectRef.current.formulas.find((formula) => formula.id === targetId) : undefined;
    // 编辑期间 LaTeX 编辑器或模板已经改过这条公式：草稿基于旧内容，写回会丢掉新改动
    if (target && baseline !== null && target.latex !== baseline && target.latex !== previewDraft) {
      setMessage('公式已在 LaTeX 编辑器中被修改，已放弃右侧预览草稿');
      return;
    }
    if (targetId) {
      commitProject((current) => current.formulas.some((formula) => formula.id === targetId)
        ? updateFormula(current, targetId, { latex: previewDraft })
        : current);
    }
    setMessage('已同步到 LaTeX 编辑器');
  }

  function cancelPreviewEdit() {
    previewEditIdRef.current = null;
    previewEditBaselineRef.current = null;
    setIsPreviewEditing(false);
    setPreviewDraft(selected.latex);
    setMessage('已取消右侧编辑');
  }

  function switchSidebarModule(module: SidebarModule) {
    setSidebarModule(module);
    // 功能区也提供「数学符号」等入口，侧栏收起时先展开，否则点击后看不到结果
    setShowFormulaList(true);
  }

  /** 分隔条用方向键也能调整；按住 Shift 加速 */
  function resizeSplitterWithKeyboard(handle: ResizeHandle, event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 0.06 : 0.02;
    const backward = handle === 'height' ? 'ArrowUp' : 'ArrowLeft';
    const forward = handle === 'height' ? 'ArrowDown' : 'ArrowRight';
    if (event.key !== backward && event.key !== forward) return;
    event.preventDefault();
    resizeBy(handle, event.key === backward ? -step : step, { sidebarVisible: showFormulaList });
  }

  async function toggleFullscreen() {
    if (!window.desktop) return notifyMessage('桌面模式下可切换全屏');
    try {
      const next = await window.desktop.window.toggleFullscreen();
      setIsFullscreen(next);
      notifyMessage(next ? '已进入全屏' : '已退出全屏');
    } catch (error) {
      notifyMessage(`切换全屏失败：${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  function addFormula() {
    // 名称按已有编号递增，删除过公式后也不会出现重名
    const usedNames = new Set(project.formulas.map((formula) => formula.name));
    let index = project.formulas.length + 1;
    while (usedNames.has(`公式 ${index}`)) index += 1;
    const formula = newFormula(`公式 ${index}`, 'y = f(x)');
    commitProject((current) => ({ ...current, formulas: [...current.formulas, formula], updatedAt: formula.updatedAt }));
    setSelectedId(formula.id);
    // 新建后清空搜索，避免新公式被当前筛选条件挡住
    setFormulaSearch('');
    setMessage('已新建公式');
  }

  function createNewProject() {
    if (importBusyRef.current) return setMessage('正在导入文件，请稍候再新建项目');
    setPromptRequest({
      title: '新建公式集',
      description: '当前公式集会被新的示例公式集替换，撤销记录也会清空。',
      fields: [{ key: 'name', label: '公式集名称', defaultValue: '未命名公式集', required: true }],
      confirmLabel: '创建',
      onConfirm: (values) => {
        setPromptRequest(null);
        const next = createProject(values.name.trim() || '未命名公式集');
        setBatchIds([]);
        replaceProject(next);
        formulaBaselineRef.current = JSON.stringify(next);
        setSelectedId(next.formulas[0].id);
        setMessage(`已新建公式集：${next.title}（${next.formulas.length} 条示例公式）`);
      }
    });
  }

  function toggleBatch(id: string) {
    setBatchIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function copyBatch() {
    const text = project.formulas.filter((formula) => batchIds.includes(formula.id)).map((formula) => formula.latex).join('\n\n');
    if (!text) return setMessage('没有选中的公式');
    try {
      await writeClipboard({ text });
      setMessage(`已复制 ${batchIds.length} 条公式的 LaTeX`);
    } catch (error) {
      setMessage(error instanceof Error ? `复制失败：${error.message}` : '复制失败');
    }
  }

  async function exportBatch() {
    return exportFormulas(batchIds);
  }

  function applyStyleToBatch() {
    if (!batchIds.length) return;
    const stamp = new Date().toISOString();
    commitProject((current) => ({
      ...current,
      formulas: current.formulas.map((formula) => (batchIds.includes(formula.id) ? { ...formula, style: { ...selected.style }, updatedAt: stamp } : formula)),
      updatedAt: stamp
    }));
    setMessage(`已把当前样式同步到 ${batchIds.length} 条公式`);
  }

  function removeBatch() {
    // 以最新项目为基线：长耗时导入等异步操作可能在批选之后刚追加了公式。
    const current = projectRef.current;
    const next = current.formulas.filter((formula) => !batchIds.includes(formula.id));
    const removed = current.formulas.length - next.length;
    if (!next.length) return setMessage('至少需要保留一条公式');
    if (!removed) return setMessage('选中的公式已不存在');
    const stamp = new Date().toISOString();
    commitProject((latest) => ({ ...latest, formulas: latest.formulas.filter((formula) => !batchIds.includes(formula.id)), updatedAt: stamp }));
    if (!next.some((formula) => formula.id === selected.id)) setSelectedId(next[0].id);
    setMessage(`已删除 ${removed} 条公式`);
    setBatchIds([]);
  }

  function reorderFormula(targetId: string) {
    const fromId = dragIdRef.current;
    dragIdRef.current = null;
    if (!fromId || fromId === targetId) return;
    commitProject((current) => reorderFormulas(current, fromId, targetId));
    setMessage('已调整公式顺序');
  }

  function addMacro() {
    const raw = macroName.trim();
    const name = raw.startsWith('\\') ? raw : `\\${raw}`;
    const body = macroBody.trim();
    if (name === '\\' || !body) return setMessage('请填写宏名称与内容');
    commitProject((current) => ({
      ...current,
      macros: { ...current.macros, [name]: body },
      updatedAt: new Date().toISOString()
    }));
    setMacroName('');
    setMacroBody('');
    setMessage(`已添加宏：${name}`);
  }

  function removeMacro(name: string) {
    commitProject((current) => {
      const macros = { ...current.macros };
      delete macros[name];
      return { ...current, macros, updatedAt: new Date().toISOString() };
    });
    setMessage(`已删除宏：${name}`);
  }

  function wordHtml(): string {
    return `<html><body><!--StartFragment-->${preview.ok ? preview.mathml : ''}<!--EndFragment--></body></html>`;
  }

  async function renderImage(): Promise<{ svg: string; png: string }> {
    if (!preview.ok) throw new Error('公式存在错误');
    const { svg, width, height } = buildFormulaImage(preview.html, getKatexCssWithFonts());
    return { svg, png: await svgToPngDataUrl(svg, width, height) };
  }

  async function writeClipboard(payload: { text?: string; html?: string; image?: string }) {
    const api = window.desktop;
    if (api) return api.clipboard.write(payload);
    if (payload.image) throw new Error('浏览器模式不支持复制图片，请改用桌面模式或另存为文件');
    if (payload.html) {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('当前浏览器不支持 HTML 复制');
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([payload.html], { type: 'text/html' }),
        'text/plain': new Blob([payload.text ?? ''], { type: 'text/plain' })
      })]);
      return;
    }
    await navigator.clipboard.writeText(payload.text ?? '');
  }

  async function copyAs(format: CopyFormat) {
    if (format !== 'latex' && !preview.ok) return setMessage('公式存在错误，暂时无法复制');
    try {
      if (format === 'latex') {
        await writeClipboard({ text: selected.latex });
        return setMessage('已复制 LaTeX 源码');
      }
      if (format === 'html') {
        await writeClipboard({ html: wordHtml(), text: selected.latex });
        return setMessage('已复制 HTML（Word 兼容）');
      }
      if (format === 'png') {
        const { png } = await renderImage();
        await writeClipboard({ image: png });
        return setMessage('已复制 PNG 图片');
      }
      const api = window.desktop;
      if (api) await api.clipboard.copyOfficeMath({ latex: selected.latex, mathml: preview.mathml });
      else await navigator.clipboard.writeText(preview.mathml);
      setMessage('已复制为可编辑 Word 公式');
    } catch (error) {
      setMessage(error instanceof Error ? `复制失败：${error.message}` : '复制失败');
    }
  }

  async function saveImage(kind: 'png' | 'svg') {
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可保存图片');
    if (!preview.ok) return setMessage('公式存在错误，暂时无法保存图片');
    try {
      const { svg, png } = await renderImage();
      const savedPath = await api.exports.saveImage({ kind, svg, dataUrl: png, defaultName: sanitizeFileName(selected.name) });
      setMessage(savedPath ? `图片已保存：${savedPath.split(/[\\/]/).at(-1)}` : '已取消保存');
    } catch (error) {
      setMessage(error instanceof Error ? `保存图片失败：${error.message}` : '保存图片失败');
    }
  }

  async function exportFormulas(ids: string[]) {
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可导出 DOCX');
    const items: DocxFormula[] = [];
    let skipped = 0;
    for (const formula of project.formulas) {
      if (!ids.includes(formula.id)) continue;
      const rendered = renderLatex(formula.latex, 'block', project.macros);
      if (!rendered.ok) {
        skipped += 1;
        continue;
      }
      const formulaStyle = effectiveStyle(project, formula);
      items.push({ name: formula.name, mathml: rendered.mathml, displayMode: formula.displayMode, fontFamily: formulaStyle.fontFamily, fontSizePt: formulaStyle.fontSizePt });
    }
    if (!items.length) return setMessage('选中的公式无法解析，暂时不能导出');
    try {
      const savedPath = await api.exports.createDocx({ parts: buildDocxParts(project.title, items, true), defaultName: sanitizeFileName(project.title) });
      setMessage(savedPath ? `DOCX 已保存：${savedPath.split(/[\\/]/).at(-1)}${skipped ? `，跳过 ${skipped} 条错误公式` : ''}` : '已取消导出');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'DOCX 导出失败');
    }
  }

  function exportDocx() {
    return exportFormulas(project.formulas.map((formula) => formula.id));
  }

  function hasUnsavedFormulaWork() {
    return JSON.stringify(projectRef.current) !== formulaBaselineRef.current;
  }

  function confirmReplaceFormulaProject(action: string) {
    if (!hasUnsavedFormulaWork()) return true;
    return window.confirm(`当前公式集有尚未保存到文件的修改，${action}会替换这些修改。是否继续？`);
  }

  function applyOpenedProject(raw: unknown, recent?: string[]) {
    const opened = parseProject(raw);
    // 替换项目前先确认，避免把尚未保存到文件的公式静默覆盖掉
    if (!confirmReplaceFormulaProject(`打开「${opened.title}」`)) {
      setMessage('已取消打开项目，当前公式集未变');
      return false;
    }
    setBatchIds([]);
    replaceProject(opened);
    formulaBaselineRef.current = JSON.stringify(opened);
    setSelectedId(opened.formulas[0].id);
    if (recent) setRecentProjects(recent);
    setMessage(`项目已打开：${opened.title}（${opened.formulas.length} 条公式）`);
    return true;
  }

  async function openProject() {
    if (importBusyRef.current) return setMessage('正在导入文件，请稍候再打开项目');
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可打开项目');
    try {
      const opened = await api.project.open();
      if (!opened) return;
      // 无论是否确认打开，文件已经进入最近列表，侧栏应同步
      setRecentProjects(opened.recent);
      applyOpenedProject(opened.project, opened.recent);
    } catch (error) {
      setMessage(error instanceof Error ? `打开失败：${error.message}` : '打开失败');
    }
  }

  async function openRecentProject(filePath: string) {
    if (importBusyRef.current) return setMessage('正在导入文件，请稍候再打开项目');
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可打开项目');
    try {
      const opened = await api.project.openPath(filePath);
      setRecentProjects(opened.recent);
      applyOpenedProject(opened.project, opened.recent);
    } catch (error) {
      setMessage(error instanceof Error ? `打开失败：${error.message}` : '打开失败');
    }
  }

  async function saveProject() {
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可保存项目');
    try {
      const saved = await api.project.save(project);
      if (saved) {
        setRecentProjects(saved.recent);
        formulaBaselineRef.current = JSON.stringify(project);
        setMessage(`已保存：${saved.path.split(/[\\/]/).at(-1)}`);
      } else {
        setMessage('已取消保存');
      }
    } catch (error) {
      setMessage(error instanceof Error ? `保存失败：${error.message}` : '保存失败');
    }
  }

  async function importFileEntries(entries: ImportFileEntry[], openDirectly = false) {
    if (!entries.length) return false;
    if (importBusyRef.current) {
      setMessage('已有导入任务正在进行，请稍候');
      return false;
    }
    importBusyRef.current = true;
    try {
      // 返回是否真正进入导入/复核流程，调用方（如文档提取公式）据此提示成功
      return await importFileEntriesLocked(entries, openDirectly);
    } finally {
      importBusyRef.current = false;
      setActiveImport(null);
    }
  }

  async function importFileEntriesLocked(entries: ImportFileEntry[], openDirectly = false): Promise<boolean> {
    const remoteFiles = importMode === 'online' ? entries.filter((file) => isOnlineOcrSupported(file.name)) : [];
    if (remoteFiles.length) {
      if (!window.desktop) { setMessage('联网识别需要桌面版并配置 Mathpix'); return false; }
      if (!mathpixConfigured) {
        setMessage('请先配置 Mathpix 凭据后再联网识别');
        setShowOcrSettings(true);
        return false;
      }
      const names = remoteFiles.map((file) => `• ${file.name}${file.size ? `（${(file.size / 1024 / 1024).toFixed(1)} MB）` : ''}`).join('\n');
      const accepted = window.confirm(`联网识别将把以下整份文件上传至 Mathpix 处理：\n\n${names}\n\n处理完成后应用会请求删除远端原件和结果；服务商的缓存可能短时保留。只有本次任务会上传。确认继续？`);
      if (!accepted) { setMessage('已取消联网识别，文件未上传'); return false; }
    }
    const additions: FormulaItem[] = [];
    const report: string[] = [];
    let directProject: ProjectFile | null = null;
    setMessage(`正在读取 ${entries.length} 个文件…`);
    for (const file of entries) {
      try {
        const base = file.name.replace(/\.[^.]+$/, '');
        const imported = await extractImportedFile(file, importMode, async (name, kind, bytes) => {
          const jobId = crypto.randomUUID();
          setActiveImport({ name, stage: '准备上传', percent: 0 });
          try {
            const result = await window.desktop!.ocr.recognizeOnline({ name, kind, bytes, jobId });
            return result.text;
          } finally {
            setActiveImport(null);
          }
        }, async (name, kind, bytes) => {
          if (!window.desktop) throw new Error('本地 OCR 需要桌面版');
          const jobId = crypto.randomUUID();
          setActiveImport({ name, stage: '自动下载本地 OCR 运行环境和模型', percent: 0 });
          try {
            const prepared = kind === 'image' ? await prepareImageForLocalOcr(name, bytes) : { name, bytes };
            const result = await window.desktop.ocr.recognizeLocal({ name: prepared.name, kind, bytes: prepared.bytes, jobId });
            return result.text;
          } finally {
            setActiveImport(null);
          }
        }, async (name, bytes) => {
          if (!window.desktop) throw new Error('旧版 Office 转换需要桌面版');
          return window.desktop.files.convertLegacyOffice({ name, bytes });
        });
        if (imported.project) {
          const sourceProject = imported.project;
          if (openDirectly && entries.length === 1) directProject = sourceProject;
          else {
            const stamp = new Date().toISOString();
            sourceProject.formulas.forEach((formula) => additions.push({ ...formula, id: crypto.randomUUID(), name: `${base} · ${formula.name}`, createdAt: stamp, updatedAt: stamp }));
          }
        } else {
          imported.formulas.forEach((formula, index) => additions.push(newFormula(`${base} · ${index + 1}`, formula.latex, formula.displayMode)));
        }
        report.push(`${file.name}（${imported.format}）：${imported.project?.formulas.length ?? imported.formulas.length} 条公式${imported.warnings.length ? `；${imported.warnings.join('；')}` : ''}`);
      } catch (error) {
        report.push(`${file.name}：${error instanceof Error ? error.message : '读取失败'}，已跳过`);
      }
    }

    setActiveImport(null);
    if (directProject) return applyOpenedProject(directProject);
    if (!additions.length) {
      setMessage(`没有识别到可导入公式；${report.join('；')}`);
      return false;
    }
    if (openDirectly && entries.length === 1) return applyImportedFormulas(additions, true, report);
    setPendingImport({ formulas: additions, report });
    setMessage(`识别完成：发现 ${additions.length} 条候选公式，等待复核`);
    return true;
  }

  function applyImportedFormulas(formulas: FormulaItem[], openedDirectly = false, report: string[] = []): boolean {
    setPendingImport(null);
    // 长耗时导入期间用户可能已经编辑了其他公式，必须以最新项目为基线合并，避免覆盖。
    const merged = mergeImportedFormulas(projectRef.current, formulas);
    if (!merged.added) {
      setMessage(`没有新增公式（${merged.skipped} 条重复或为空）`);
      return false;
    }
    commitProject(merged.project);
    setSelectedId(merged.project.formulas[merged.project.formulas.length - merged.added].id);
    setMessage(openedDirectly
      ? `文件已打开：新增 ${merged.added} 条公式，首条已进入编辑与预览${report.length ? `；${report.join('；')}` : ''}`
      : `导入完成：新增 ${merged.added} 条，重复跳过 ${merged.skipped} 条`);
    return true;
  }

  async function importFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    await importFileEntries(files.map((file) => ({ name: file.name, type: file.type, size: file.size, readBytes: async () => new Uint8Array(await file.arrayBuffer()) })));
  }

  async function openFileDirectly(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    await importFileEntries(files.map((file) => ({ name: file.name, type: file.type, size: file.size, readBytes: async () => new Uint8Array(await file.arrayBuffer()) })), true);
  }

  async function importDroppedFiles(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return setMessage('请将文件拖入窗口，文件夹请使用“导入文件夹”按钮');
    await importFileEntries(files.map((file) => ({ name: file.name, type: file.type, size: file.size, readBytes: async () => new Uint8Array(await file.arrayBuffer()) })));
  }

  async function saveMathpixCredentials(appId: string, appKey: string) {
    if (!window.desktop) return setMessage('联网识别凭据只能保存在桌面版');
    setOcrSettingsBusy(true);
    try {
      await window.desktop.ocr.saveMathpixCredentials({ appId, appKey });
      setMathpixConfigured(true);
      setShowOcrSettings(false);
      setMessage('Mathpix 凭据已加密保存在本机');
    } catch (error) {
      setMessage(error instanceof Error ? `凭据保存失败：${error.message}` : '凭据保存失败');
    } finally {
      setOcrSettingsBusy(false);
    }
  }

  async function removeMathpixCredentials() {
    if (!window.desktop || !window.confirm('删除已保存的 Mathpix 凭据？')) return;
    setOcrSettingsBusy(true);
    try {
      await window.desktop.ocr.removeMathpixCredentials();
      setMathpixConfigured(false);
      setShowOcrSettings(false);
      setMessage('已删除 Mathpix 凭据');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '删除凭据失败');
    } finally {
      setOcrSettingsBusy(false);
    }
  }

  async function pasteFormulaFromClipboard() {
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可从剪贴板导入公式');
    try {
      const { text, html } = await api.clipboard.read();
      const looksLikeLatex = /(\$\$|\$|\\\[|\\begin\{|\\frac|\\sqrt|[a-zA-Z]\^|_\{)/.test(text);
      const candidate = extractMathml(html) ?? extractMathml(text) ?? (looksLikeLatex ? text : '');
      if (!candidate.trim()) return setMessage('剪贴板中没有可识别的公式');
      if (/<(\w+:)?math[\s>]/i.test(candidate)) {
        const latex = mathmlToLatex(candidate);
        if (!latex.trim()) return setMessage('无法从剪贴板的 MathML 中提取公式');
        patchSelected({ latex });
        setMessage('已把剪贴板的 MathML 转换为 LaTeX');
      } else {
        patchSelected({ latex: candidate.trim() });
        setMessage('已从剪贴板导入 LaTeX 源码');
      }
    } catch (error) {
      setMessage(error instanceof Error ? `粘贴失败：${error.message}` : '粘贴失败');
    }
  }

  async function openFileViewer() {
    const api = window.desktop;
    if (!api) return setMessage('桌面模式下可查看文件');
    try {
      const paths = await api.files.pick();
      if (!paths.length) return;
      const files = await Promise.all(paths.map((filePath) => api.files.read(filePath)));
      setViewer({ files, index: 0 });
    } catch (error) {
      setMessage(error instanceof Error ? `读取文件失败：${error.message}` : '读取文件失败');
    }
  }

  function viewerImport(file: ViewerFile) {
    const readBytes = async () => file.data ? decodeBase64File(file.data) : new TextEncoder().encode(file.text ?? '');
    void importFileEntries([{ name: file.name, type: file.mime, readBytes }]);
  }

  async function viewerCopy(file: ViewerFile) {
    try {
      await writeClipboard({ text: file.text ?? '' });
      setMessage(`已复制 ${file.name} 的内容`);
    } catch (error) {
      setMessage(error instanceof Error ? `复制失败：${error.message}` : '复制失败');
    }
  }

  async function viewerOpenExternal(filePath: string) {
    try {
      const error = await window.desktop?.files.openExternal(filePath);
      if (error) setMessage(`系统打开失败：${error}`);
    } catch (error) {
      // 文件被移动/删除/无权限时主进程会 reject，此前会变成未捕获异常且界面无任何反馈
      setMessage(`系统打开失败：${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  function viewerShowInFolder(filePath: string) {
    window.desktop?.files.showInFolder(filePath).catch((error: unknown) => {
      setMessage(`无法定位文件：${error instanceof Error ? error.message : '未知错误'}`);
    });
  }

  // 全局快捷键：作用域按工作区模式隔离，可编辑目标按各自语义豁免。
  // 文档模式的 Ctrl+S / Ctrl+O 只在这里注册一次，文档 hook 不再自带监听器。
  useGlobalShortcuts(workspaceMode, [
    { key: 'k', scope: 'formulas', editable: true, alwaysActive: paletteOpen, run: () => { setPaletteOpen((open) => !open); setPaletteQuery(''); setPaletteIndex(0); } },
    { key: 'enter', scope: 'formulas', editable: true, run: () => { if (isPreviewEditing) finishPreviewEdit(); else void copyAs(copyFormat); } },
    { key: 's', scope: 'formulas', editable: true, run: () => { void saveProject(); } },
    { key: 'o', scope: 'formulas', editable: true, run: () => { void openProject(); } },
    { key: 'n', scope: 'formulas', editable: true, run: () => { createNewProject(); } },
    // 输入框、富文本和代码编辑器有自己的撤销栈，项目级撤销只处理其他区域
    { key: 'z', scope: 'formulas', run: () => { undo(); } },
    { key: 'z', shift: true, scope: 'formulas', run: () => { redo(); } },
    { key: 'y', scope: 'formulas', run: () => { redo(); } },
    // 文档工作区有自己的粘贴语义；普通输入框里保留系统粘贴，仅在公式工作台或 LaTeX 编辑器中接管
    { key: 'v', shift: true, scope: 'formulas', editable: 'code-editor', run: () => { void pasteFormulaFromClipboard(); } },
    { key: 's', scope: 'documents', editable: true, run: () => { void documents.saveDocument(); } },
    { key: 'o', scope: 'documents', editable: true, run: () => { void documents.openDocument(); } }
  ]);

  function switchWorkspace(next: WorkspaceMode) {
    // 文档工作区始终保持挂载（用 hidden 隐藏），切换不会丢失任何内容，
    // 因此这里不需要确认框——弹窗只会让用户误以为改动会被丢弃。
    setWorkspaceMode(next);
    // 文档模式只有「开始 / 视图」两页，落到其它页会显示空命令区
    if (next === 'documents' && activeRibbonTab !== 'view') setActiveRibbonTab('start');
    setShowTemplates(false);
    setPaletteOpen(false);
    setViewer(null);
  }

  async function extractDocumentFormulas(name: string, bytes: Uint8Array) {
    return importFileEntries([{ name, size: bytes.byteLength, readBytes: async () => new Uint8Array(bytes) }], true);
  }

  // 视图命令与状态栏布局控件在两种工作区模式下共用
  const viewTools = (
    <div className="tool-group">
      {workspaceMode === 'formulas' && <Button appearance="subtle" icon={<PanelLeft size={16} />} onClick={() => setShowFormulaList((value) => !value)}>{showFormulaList ? '隐藏公式列表' : '显示公式列表'}</Button>}
      <Button appearance="subtle" icon={<PanelRightClose size={16} />} onClick={() => changeLayout('editor')}>展开编辑</Button>
      <Button appearance="subtle" icon={<PanelLeftClose size={16} />} onClick={() => changeLayout('preview')}>展开预览</Button>
      <Button appearance="subtle" icon={<Columns2 size={16} />} onClick={() => changeLayout('split')}>恢复分屏</Button>
      <Button appearance="subtle" icon={splitOrientation === 'vertical' ? <Rows2 size={16} /> : <Columns2 size={16} />} onClick={toggleOrientation}>{splitOrientation === 'vertical' ? '左右分屏' : '上下分屏'}</Button>
      <Button appearance="subtle" icon={isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />} onClick={toggleFullscreen}>{isFullscreen ? '退出全屏' : '全屏'}</Button>
    </div>
  );

  const viewControls = (
    <div className="view-controls">
      <SegmentedControl ariaLabel="窗口布局" value={layoutMode} onChange={changeLayout} options={[{ value: 'editor', label: '编辑' }, { value: 'split', label: <><Columns2 size={12} />分屏</> }, { value: 'preview', label: '预览' }]} />
      <button type="button" className="view-controls-action" onClick={toggleFullscreen}>{isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}{isFullscreen ? '退出全屏' : '全屏'}</button>
    </div>
  );

  return (
    <FluentProvider theme={themeId === 'black' ? webDarkTheme : webLightTheme}>
    <div className="app-shell" data-theme={themeId} data-workspace={workspaceMode} onDragOver={(event) => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault(); }} onDrop={(event) => {
      // 只接管文件拖放；拖拽文本进输入框/编辑器时保留浏览器默认行为
      if (!event.dataTransfer?.types?.includes('Files')) return;
      event.preventDefault();
      // 模态浮层打开时不再启动导入，避免把正在复核/编辑的结果顶掉
      if (document.querySelector('[aria-modal="true"]')) {
        if (workspaceMode === 'documents') documents.notify('请先关闭当前对话框再导入文件');
        else setMessage('请先关闭当前对话框再导入文件');
        return;
      }
      if (workspaceMode === 'documents') {
        documents.notify('文档工作区请使用「打开文档」载入要编辑的文件');
        return;
      }
      if (event.dataTransfer.files?.length) void importDroppedFiles(event);
    }}>
      <header className="titlebar">
        <div className="brand"><div className="brand-mark">∑</div><div><div className="brand-title">公式工作台</div><div className="brand-subtitle">LaTeX → Word</div></div></div>
        <SegmentedControl className="workspace-switch" role="tablist" ariaLabel="工作区" size="md" value={workspaceMode} onChange={switchWorkspace} options={[{ value: 'formulas', label: '公式工作台' }, { value: 'documents', label: `文档工作区${documentDirty ? ' ·' : ''}` }]} />
        {workspaceMode === 'documents' && <div className="document-title"><span className="document-title-name">{documents.session?.name ?? '未打开文档'}</span>{documentsUnsaved && <span className="document-unsaved-dot" title="未保存更改" />}<span className="document-title-meta">{documents.session ? `${documents.session.format.toUpperCase()} · ${documents.session.path ?? '新建副本'}` : '整份文档编辑、预览与格式适配'}</span></div>}
        <div className="title-actions">
          {workspaceMode === 'formulas' && <Tooltip relationship="label" content="全局搜索（Ctrl/⌘ K）"><Button appearance="subtle" icon={<Search size={16} />} aria-label="打开全局搜索" onClick={() => { setPaletteOpen(true); setPaletteQuery(''); setPaletteIndex(0); }} /></Tooltip>}
          <Tooltip relationship="label" content="主题"><Button ref={themeTriggerRef} appearance="subtle" icon={<Settings2 size={16} />} aria-expanded={showThemePicker} aria-haspopup="dialog" onClick={() => setShowThemePicker((value) => !value)} /></Tooltip>
        </div>
        {showThemePicker && <div className="theme-popover" ref={themePopoverRef} role="dialog" aria-label="主题色"><div className="theme-popover-title">主题色</div><div className="theme-options">{THEMES.map((theme) => <button key={theme.id} className={`theme-option ${themeId === theme.id ? 'selected' : ''}`} aria-pressed={themeId === theme.id} onClick={() => selectTheme(theme.id)}><span className="theme-swatch" style={{ background: theme.color }} /><span>{theme.name}</span>{themeId === theme.id && <span className="theme-check">✓</span>}</button>)}</div><div className="theme-tip">主题色会同步应用到边框、按钮和选中状态</div></div>}
      </header>

      {showOcrSettings && <ImportSettings configured={mathpixConfigured} busy={ocrSettingsBusy} onSave={(appId, appKey) => { void saveMathpixCredentials(appId, appKey); }} onRemove={() => { void removeMathpixCredentials(); }} onClose={() => setShowOcrSettings(false)} />}
      {pendingImport && <ImportReview formulas={pendingImport.formulas} report={pendingImport.report} macros={project.macros} onApply={applyImportedFormulas} onClose={() => setPendingImport(null)} />}
      {promptRequest && <PromptDialog {...promptRequest} onCancel={() => setPromptRequest(null)} />}
      {activeImport && <div className="import-progress-toast"><div><strong>{activeImport.name}</strong><span>{activeImport.stage}{activeImport.percent ? ` · ${Math.round(activeImport.percent)}%` : ''}</span></div><progress max="100" value={activeImport.percent} /></div>}

      <nav className="commandbar">
      <div className="ribbon">
        <div className="ribbon-tabs" ref={ribbonTabsRef}>{workspaceMode === 'documents' ? <><button className={activeRibbonTab === 'start' ? 'active' : ''} onClick={() => selectRibbonTab('start')}>开始</button><button className={activeRibbonTab === 'view' ? 'active' : ''} onClick={() => selectRibbonTab('view')}>视图</button></> : <><button className={activeRibbonTab === 'start' ? 'active' : ''} onClick={() => selectRibbonTab('start')}>开始</button><button className={activeRibbonTab === 'insert' ? 'active' : ''} onClick={() => selectRibbonTab('insert')}>插入</button><button className={activeRibbonTab === 'templates' ? 'active' : ''} title="打开或关闭模板面板" onClick={() => selectRibbonTab('templates')}>模板</button><button className={activeRibbonTab === 'export' ? 'active' : ''} onClick={() => selectRibbonTab('export')}>导出</button><button className={activeRibbonTab === 'view' ? 'active' : ''} onClick={() => selectRibbonTab('view')}>视图</button></>}<div className="compat-pill"><span className="compat-dot" />Word 可编辑</div></div>
        <div className="ribbon-tools">
          {workspaceMode === 'documents' && activeRibbonTab === 'start' && <>
            <div className="tool-group">
              <Button appearance="subtle" icon={<FolderOpen size={16} />} onClick={() => { void documents.openDocument(); }} disabled={documents.busy} title="Ctrl/⌘ + O">打开文档</Button>
              <Button appearance="subtle" icon={<Download size={16} />} onClick={() => { void documents.saveDocument(); }} disabled={documents.busy || !documentsCanSave} title="Ctrl/⌘ + S">保存</Button>
              <Button appearance="subtle" icon={<FileText size={16} />} onClick={() => { void documents.saveAs(); }} disabled={documents.busy || !documentsCanSave}>另存为</Button>
            </div>
            <div className="tool-separator" />
            <div className="tool-group">
              <Button appearance="subtle" icon={<Sigma size={16} />} onClick={() => { void documents.extractFormulas(); }} disabled={documents.busy}>提取公式到工作台</Button>
              {documents.previousSession?.mode === 'pdf-annotation' && <Button appearance="subtle" icon={<Undo2 size={16} />} onClick={documents.restorePreviousDocument} disabled={documents.busy}>返回原 PDF</Button>}
            </div>
          </>}
          {workspaceMode === 'formulas' && <>
          {activeRibbonTab === 'start' && <div className="tool-group">
            <Button appearance="subtle" icon={<FilePlus2 size={16} />} onClick={createNewProject} title="Ctrl/⌘ + N">新建</Button>
            <Button appearance="subtle" icon={<FolderOpen size={16} />} onClick={openProject} title="Ctrl/⌘ + O">打开项目</Button>
            <Button appearance="subtle" icon={<FileText size={16} />} onClick={() => openFileRef.current?.click()}>打开文件</Button>
            <Button appearance="subtle" icon={<Upload size={16} />} onClick={() => importRef.current?.click()}>批量导入</Button>
            <Button appearance="subtle" icon={<Download size={16} />} onClick={saveProject} title="Ctrl/⌘ + S">保存</Button>
          </div>}
          {activeRibbonTab === 'start' && <div className="tool-separator" />}
          {activeRibbonTab === 'start' && <div className="tool-group"><Button appearance="subtle" icon={<Undo2 size={16} />} onClick={undo}>撤销</Button><Button appearance="subtle" icon={<Redo2 size={16} />} onClick={redo}>重做</Button></div>}
          {activeRibbonTab === 'start' && <div className="tool-separator" />}
          {activeRibbonTab === 'insert' && <div className="tool-group"><Button appearance="subtle" icon={<Plus size={16} />} onClick={addFormula}>插入公式</Button><Button appearance="subtle" icon={<Sigma size={16} />} onClick={() => switchSidebarModule('symbols')}>数学符号</Button><Button appearance="subtle" icon={<ClipboardPaste size={16} />} onClick={() => void pasteFormulaFromClipboard()} title="Ctrl/⌘ + Shift + V，支持 Word 公式（MathML）与 LaTeX 源码">粘贴公式</Button></div>}
          {activeRibbonTab === 'templates' && <div className="tool-group"><Button appearance="subtle" icon={<WandSparkles size={16} />} onClick={addCustomTemplate}>新建模板</Button></div>}
          {(activeRibbonTab === 'export' || activeRibbonTab === 'start') && <div className="tool-group">{activeRibbonTab === 'start' && <Button appearance="subtle" icon={<ClipboardPaste size={16} />} onClick={() => void pasteFormulaFromClipboard()} title="Ctrl/⌘ + Shift + V，支持 Word 公式（MathML）与 LaTeX 源码">粘贴公式</Button>}<Button appearance="subtle" icon={<Copy size={16} />} onClick={() => void copyAs(copyFormat)} title="Ctrl/⌘ + Enter">复制{currentCopyLabel}</Button><Button appearance="subtle" icon={<Download size={16} />} onClick={exportDocx}>导出 DOCX</Button>{activeRibbonTab === 'export' && <><Dropdown size="small" className="copy-format-dropdown" value={currentCopyLabel} onOptionSelect={(_, data) => setCopyFormat(data.optionValue as CopyFormat)}>{COPY_FORMATS.map((format) => <Option key={format.id} value={format.id}>{format.label}</Option>)}</Dropdown><Button appearance="subtle" icon={<FileImage size={16} />} onClick={() => void saveImage('svg')}>存为 SVG</Button><Button appearance="subtle" icon={<ImageDown size={16} />} onClick={() => void saveImage('png')}>存为 PNG</Button></>}</div>}
          </>}
          {activeRibbonTab === 'view' && viewTools}
        </div>
        <input ref={importRef} type="file" multiple accept={supportedImportAccept()} hidden onChange={importFiles} />
        <input ref={openFileRef} type="file" multiple accept={supportedImportAccept()} hidden onChange={openFileDirectly} />
        <input ref={folderRef} type="file" multiple hidden onChange={importFiles} />
      </div>
      </nav>

      {workspaceMode === 'documents' && documents.session?.warnings.length ? <NoticeBar tone="warning" title="格式提示" className="workspace-notice">{documents.session.warnings.slice(0, 3).join('；')}</NoticeBar> : null}

      <main ref={workspaceRef} className={`workspace ${workspaceMode === 'formulas' && showFormulaList ? '' : 'sidebar-collapsed'} ${isResizing ? 'is-resizing' : ''}`} data-layout={layoutMode} data-orientation={splitOrientation} style={{ '--sidebar-width': `${splitRatios.sidebar * 100}%`, '--editor-width': `${splitRatios.editor * 100}%`, '--editor-height': `${splitVertical * 100}%` } as React.CSSProperties}>
        <div className="workspace-tree" hidden={workspaceMode !== 'formulas'}>
        {showFormulaList && <aside className="formula-sidebar">
          <nav className="sidebar-switcher" aria-label="工作区模块">
            <button className={sidebarModule === 'files' ? 'active' : ''} aria-current={sidebarModule === 'files' ? 'page' : undefined} onClick={() => switchSidebarModule('files')} title="文件"><FolderOpen size={16} /><span>文件</span></button>
            <button className={sidebarModule === 'formulas' ? 'active' : ''} aria-current={sidebarModule === 'formulas' ? 'page' : undefined} onClick={() => switchSidebarModule('formulas')} title="公式"><List size={16} /><span>公式</span></button>
            <button className={sidebarModule === 'symbols' ? 'active' : ''} aria-current={sidebarModule === 'symbols' ? 'page' : undefined} onClick={() => switchSidebarModule('symbols')} title="符号"><Sigma size={16} /><span>符号</span></button>
            <button className={sidebarModule === 'macros' ? 'active' : ''} aria-current={sidebarModule === 'macros' ? 'page' : undefined} onClick={() => switchSidebarModule('macros')} title="宏"><Braces size={16} /><span>宏</span></button>
          </nav>
          <div className="sidebar-module">
            {sidebarModule === 'files' && <FilesModule projectTitle={project.title} formulaCount={project.formulas.length} importMode={importMode} recentProjects={recentProjects} onlineAvailable={Boolean(window.desktop)} onCreateProject={createNewProject} onOpenProject={() => { void openProject(); }} onOpenFile={() => openFileRef.current?.click()} onSaveProject={() => { void saveProject(); }} onImportFiles={() => importRef.current?.click()} onImportFolder={() => folderRef.current?.click()} onOpenViewer={() => { void openFileViewer(); }} onImportModeChange={setImportMode} onOpenOcrSettings={() => setShowOcrSettings(true)} onOpenRecentProject={(filePath) => { void openRecentProject(filePath); }} />}
            {sidebarModule === 'formulas' && <FormulaListModule formulas={project.formulas} visibleFormulas={visibleFormulas} selectedId={selected.id} batchIds={batchIds} search={formulaSearch} onSearchChange={setFormulaSearch} onSelect={setSelectedId} onToggleBatch={toggleBatch} onAddFormula={addFormula} onDragStart={(id) => { dragIdRef.current = id; }} onDragEnd={() => { dragIdRef.current = null; }} onReorder={reorderFormula} onClearBatch={() => setBatchIds([])} onCopyBatch={() => { void copyBatch(); }} onExportBatch={() => { void exportBatch(); }} onApplyStyleToBatch={applyStyleToBatch} onRemoveBatch={removeBatch} />}
            {sidebarModule === 'symbols' && <SymbolsModule mode={symbolPaletteMode} activeCategory={activeSymbolCategory} categoryCounts={symbolCategoryCounts} symbols={visibleSymbols} onModeChange={setSymbolPaletteMode} onCategoryChange={setActiveSymbolCategory} onInsert={insertSymbol} renderSymbol={mathPreviewHtml} macros={project.macros} />}
            {sidebarModule === 'macros' && <MacrosModule macros={project.macros} macroName={macroName} macroBody={macroBody} onMacroNameChange={setMacroName} onMacroBodyChange={setMacroBody} onAdd={addMacro} onRemove={removeMacro} />}
          </div>
        </aside>}

        <section className="editor-panel">
          <PanelHeader
            leading={<Button className="sidebar-toggle-button" appearance="subtle" size="small" icon={showFormulaList ? <ChevronLeft size={15} /> : <PanelLeft size={15} />} onClick={() => setShowFormulaList((value) => !value)} title={showFormulaList ? '收起左侧面板' : '展开左侧面板'} aria-label={showFormulaList ? '收起左侧面板' : '展开左侧面板'} />}
            icon={<FileText size={15} />}
            title="LaTeX 编辑"
            actions={<>
              <SegmentedControl className="editor-mode-toggle" ariaLabel="公式显示方式" value={selected.displayMode} onChange={(displayMode) => patchSelected({ displayMode })} options={[{ value: 'inline', label: '行内' }, { value: 'block', label: '块级' }]} />
              {layoutMode === 'split' ? <Button className="editor-layout-button preview-collapse-button" appearance="subtle" size="small" icon={<PanelRightClose size={15} />} onClick={collapsePreview} title="向右收起预览区" aria-label="向右收起预览区" /> : layoutMode === 'editor' ? <Button className="editor-layout-button preview-expand-button" appearance="subtle" size="small" icon={<PanelRightOpen size={15} />} onClick={() => changeLayout('split')} title="展开预览区" aria-label="展开预览区" /> : null}
            </>}
          />
          <LatexEditor value={selected.latex} dark={themeId === 'black'} macros={project.macros} onChange={(value) => {
            // 切换公式时 CodeMirror 会把新值同步回来，值相同就不再写入，避免污染撤销历史
            if (value !== selected.latex) patchSelected({ latex: value });
          }} onCreateEditor={(view) => { editorViewRef.current = view; }} onScrollRatio={onEditorScroll} onCursor={setCursor} />
        </section>

        <section className="preview-panel">
          <PanelHeader
            icon={<PanelRight size={16} />}
            title="实时预览"
            actions={<div className="preview-style-controls">
              <div className="style-control">
                <span className="style-label">字体</span>
                <Dropdown size="small" value={style.fontFamily} selectedOptions={[style.fontFamily]} onOptionSelect={(_, data) => {
                  if (typeof data.optionValue === 'string') patchSelected({ style: { ...selected.style, fontFamily: data.optionValue } });
                }}>
                  {FONT_OPTIONS.map((font) => <Option key={font.family} value={font.family}>{font.label}</Option>)}
                </Dropdown>
              </div>
              <div className="style-control size-control"><span className="style-label">字号</span><input type="number" min="6" max="96" step="0.5" aria-label="公式字号（磅）" value={fontSizeDraft ?? String(style.fontSizePt)} onFocus={() => setFontSizeDraft(String(style.fontSizePt))} onChange={(event) => { const value = event.target.value; setFontSizeDraft(value); const next = Number(value); if (value.trim() !== '' && Number.isFinite(next) && next >= 6 && next <= 96) patchSelected({ style: { ...selected.style, fontSizePt: next } }); }} onBlur={() => { const next = Math.min(96, Math.max(6, Number(fontSizeDraft) || style.fontSizePt)); if (next !== style.fontSizePt) patchSelected({ style: { ...selected.style, fontSizePt: next } }); setFontSizeDraft(null); }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} /><span>pt</span></div>
              <Button appearance={isPreviewEditing ? 'primary' : 'subtle'} size="small" icon={isPreviewEditing ? <Check size={14} /> : <Pencil size={14} />} onClick={isPreviewEditing ? finishPreviewEdit : beginPreviewEdit}>{isPreviewEditing ? '完成编辑' : '编辑预览'}</Button>
            </div>}
          />
          <div className={`preview-stage ${isPreviewEditing ? 'preview-editing' : ''}`} ref={previewStageRef} onScroll={onPreviewScroll} onDoubleClick={isPreviewEditing ? undefined : beginPreviewEdit}>{isPreviewEditing ? <textarea className="preview-latex-editor" value={previewDraft} onChange={(event) => setPreviewDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); cancelPreviewEdit(); } }} autoFocus spellCheck={false} aria-label="右侧预览 LaTeX 编辑器" /> : <div className="formula-preview-frame"><div className={`formula-preview ${selected.displayMode}`} style={{ fontFamily: style.fontFamily, fontSize: `${style.fontSizePt}pt` }}>{preview.ok ? <div dangerouslySetInnerHTML={{ __html: preview.html }} /> : <div className="preview-error"><div>无法渲染公式</div><code>{preview.message}</code></div>}</div></div>}</div>
          {!preview.ok && <NoticeBar tone="danger">{preview.message}</NoticeBar>}
        </section>
        {layoutMode === 'split' && splitOrientation === 'vertical' && <div className="workspace-splitter splitter-horizontal" tabIndex={0} onPointerDown={(event) => { if (event.button === 0) beginResize('height'); }} onKeyDown={(event) => resizeSplitterWithKeyboard('height', event)} role="separator" aria-orientation="horizontal" aria-label="调整编辑区高度" aria-valuenow={Math.round(splitVertical * 100)} />}
        {/* 侧栏宽度在分屏、单栏与上下分屏下都可拖动 */}
        {showFormulaList && <div className="workspace-splitter splitter-sidebar" tabIndex={0} onPointerDown={(event) => { if (event.button === 0) beginResize('sidebar'); }} onKeyDown={(event) => resizeSplitterWithKeyboard('sidebar', event)} role="separator" aria-orientation="vertical" aria-label="调整侧栏宽度" aria-valuenow={Math.round(splitRatios.sidebar * 100)} />}
        {layoutMode === 'split' && <div className={`workspace-splitter splitter-editor ${showFormulaList ? '' : 'sidebar-hidden'}`} tabIndex={0} onPointerDown={(event) => { if (event.button === 0) beginResize('editor', { sidebarVisible: showFormulaList }); }} onKeyDown={(event) => resizeSplitterWithKeyboard('editor', event)} role="separator" aria-orientation="vertical" aria-label="调整编辑区和预览区宽度" aria-valuenow={Math.round(splitRatios.editor * 100)} />}
        </div>
        <div className="workspace-tree" hidden={workspaceMode !== 'documents'}>
          <DocumentWorkspaceView session={documents.session} actions={documents} layoutMode={layoutMode} splitOrientation={splitOrientation} splitEditor={splitRatios.editor} splitVertical={splitVertical} onBeginResize={beginResize} onResizeBy={resizeBy} />
        </div>
        {/* 抽屉放在工作区内：左边界跟随可拖拽/可收起的侧栏宽度，而不是写死的百分比 */}
        {showTemplates && <TemplateDrawer activeCategory={activeCategory} visibleTemplates={visibleTemplates} categoryCounts={templateCategoryCounts} search={templateSearch} macros={project.macros} onCategoryChange={setActiveCategory} onSearchChange={setTemplateSearch} onInsert={insertTemplate} onCreate={addCustomTemplate} onClose={() => setShowTemplates(false)} containerRef={templateDrawerRef} />}
      </main>

      {paletteOpen && <CommandPalette query={paletteQuery} hits={paletteHits} activeIndex={paletteIndex} onQuery={setPaletteQuery} onActiveIndex={setPaletteIndex} onPick={pickSearchHit} onClose={() => setPaletteOpen(false)} />}

      {viewer && <FileViewer files={viewer.files} index={viewer.index} onIndexChange={(index) => setViewer({ files: viewer.files, index })} onClose={() => setViewer(null)} onImport={viewerImport} onCopy={viewerCopy} onOpenExternal={viewerOpenExternal} onShowInFolder={viewerShowInFolder} />}

      <footer className="statusbar"><div className="status-left"><span className="status-ready"><span className={(workspaceMode === 'documents' ? documents.busy : Boolean(activeImport)) ? 'status-dot is-busy' : 'status-dot'} />{(workspaceMode === 'documents' ? documents.busy : Boolean(activeImport)) ? '处理中' : '就绪'}</span><span>{workspaceMode === 'documents' ? documents.message : message}</span>{workspaceMode === 'formulas' && <span>{autoSavedAt ? `自动保存 ${formatSavedAt(autoSavedAt)}` : '等待自动保存'}</span>}</div><div className="status-right">{workspaceMode === 'documents' ? <><span>文档内容仅在本机处理</span>{viewControls}</> : <><div className="status-editor-meta"><span className={preview.ok ? 'parse-ok' : 'parse-error'}>{preview.ok ? '✓ 解析成功' : '! 解析错误'}</span></div><span>公式 {project.formulas.findIndex((formula) => formula.id === selected.id) + 1} / {project.formulas.length}</span><span>行 {cursor.line}, 列 {cursor.column}</span>{viewControls}</>}</div></footer>
    </div>
    </FluentProvider>
  );
}

export default App;
