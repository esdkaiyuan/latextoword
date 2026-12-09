import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/renderer/App';
import { DRAFT_STORAGE_KEY } from '../src/domain/persistence';
import { BUILT_IN_TEMPLATES } from '../src/domain/templates';

describe('workbench shell', () => {
  // 未开启 vitest globals，需手动卸载，否则自动保存的定时器会在环境销毁后触发
  afterEach(() => cleanup());
  beforeEach(() => localStorage.clear());

  it('opens the global palette with Ctrl+K and filters across the project', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = screen.getByLabelText('全局搜索');
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '欧拉' } });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText('欧拉恒等式').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('项目')).toBeInTheDocument();
  });

  it('opens the palette from the titlebar search button', () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText('打开全局搜索'));

    expect(screen.getByRole('dialog', { name: '全局搜索面板' })).toBeInTheDocument();
  });

  it('closes the palette with Escape even when focus moved to a result', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = screen.getByRole('dialog', { name: '全局搜索面板' });
    fireEvent.change(screen.getByLabelText('全局搜索'), { target: { value: '欧拉' } });
    // 焦点移到结果按钮后，Esc 仍应由浮层栈关闭面板
    within(dialog).getAllByRole('button')[0].focus();
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: '全局搜索面板' })).not.toBeInTheDocument();
  });

  it('keeps editor changes when a preview draft became stale', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByText('编辑预览'));
    fireEvent.change(screen.getByLabelText('右侧预览 LaTeX 编辑器'), { target: { value: '\\beta' } });

    // 预览编辑期间从模板抽屉插入模板，等于 LaTeX 编辑器里的公式已被改动
    const tabs = container.querySelector('.ribbon-tabs') as HTMLElement;
    fireEvent.click(within(tabs).getByText('模板'));
    const drawer = container.querySelector('.template-drawer') as HTMLElement;
    fireEvent.click(within(drawer).getByText(BUILT_IN_TEMPLATES[1].name));
    fireEvent.click(screen.getByText('完成编辑'));

    expect(screen.getByText('公式已在 LaTeX 编辑器中被修改，已放弃右侧预览草稿')).toBeInTheDocument();
    expect((container.querySelector('.cm-content') as HTMLElement).textContent).toContain(BUILT_IN_TEMPLATES[1].latex);
  });

  it('resizes the sidebar splitter with the keyboard', () => {
    render(<App />);
    const splitter = screen.getByRole('separator', { name: '调整侧栏宽度' });
    const before = Number(splitter.getAttribute('aria-valuenow'));

    fireEvent.keyDown(splitter, { key: 'ArrowRight' });

    const after = Number(screen.getByRole('separator', { name: '调整侧栏宽度' }).getAttribute('aria-valuenow'));
    expect(after).toBe(before + 2);
  });

  it('reveals the sidebar when opening symbols from the ribbon', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByLabelText('收起左侧面板'));
    expect(container.querySelector('.formula-sidebar')).toBeNull();

    fireEvent.click(screen.getByText('插入'));
    fireEvent.click(screen.getByText('数学符号'));

    const sidebar = container.querySelector('.formula-sidebar') as HTMLElement;
    expect(sidebar).toBeInTheDocument();
    expect(within(sidebar).getByText('数学符号')).toBeInTheDocument();
  });

  it('keeps the sidebar to four non-overlapping modules', () => {
    const { container } = render(<App />);
    const modules = Array.from(container.querySelectorAll('.sidebar-switcher button')).map((node) => node.textContent?.trim());
    expect(modules).toEqual(['文件', '公式', '符号', '宏']);
    // 内置公式库已并入模板抽屉，不能在公式侧栏重复出现
    expect(container.querySelector('.formula-catalog-list')).toBeNull();
  });

  it('multi-selects formulas with ctrl click and shows the batch bar', () => {
    const { container } = render(<App />);
    const projectList = container.querySelector('.project-formula-list') as HTMLElement;

    fireEvent.click(within(projectList).getByText('二次方程'), { ctrlKey: true });

    expect(screen.getByText('已选 1 条')).toBeInTheDocument();
    expect(screen.getByText('同步样式')).toBeInTheDocument();
  });

  it('switches the workspace between horizontal and vertical split', () => {
    const { container } = render(<App />);
    const workspace = container.querySelector('.workspace') as HTMLElement;
    expect(workspace.dataset.orientation).toBe('horizontal');

    fireEvent.click(screen.getByText('视图'));
    fireEvent.click(screen.getByText('上下分屏'));

    expect(workspace.dataset.orientation).toBe('vertical');
    expect(screen.getByText('左右分屏')).toBeInTheDocument();
  });

  it('switches between formula and whole-document workspaces', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /文档工作区/ }));
    expect(screen.getByRole('heading', { name: '在工作台中编辑整份文档' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '公式工作台' }));
    expect(screen.getByRole('tab', { name: '公式工作台' })).toHaveAttribute('aria-selected', 'true');
  });

  it('imports multiple files at once and skips duplicate formulas', async () => {
    const { container } = render(<App />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    // jsdom 的 File 没有 .text()，用最小文件对象代替，与导入逻辑用到的字段一致
    const makeFile = (name: string, content: string) => ({
      name,
      type: 'text/plain',
      size: content.length,
      arrayBuffer: async () => new TextEncoder().encode(content).buffer
    }) as unknown as File;
    const notes = makeFile('notes.txt', '$$E=mc^2$$\n$$x_1+x_2=7$$');
    const duplicate = makeFile('dup.md', '$$E=mc^2$$');

    Object.defineProperty(input, 'files', { value: [notes, duplicate], configurable: true });
    fireEvent.change(input);

    const review = await screen.findByRole('dialog', { name: '复核识别结果' });
    fireEvent.click(within(review).getByRole('button', { name: /导入已选/ }));
    await waitFor(() => expect(screen.getByText(/导入完成：新增 1 条，重复跳过 2 条/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it('discards a preview draft when another formula is selected', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByText('编辑预览'));
    const draft = screen.getByLabelText('右侧预览 LaTeX 编辑器');
    fireEvent.change(draft, { target: { value: '\\alpha' } });

    const list = container.querySelector('.project-formula-list') as HTMLElement;
    fireEvent.click(within(list).getByText('欧拉恒等式'));

    // 切换公式应退出预览编辑，不能把上一条公式的草稿写进新公式
    expect(screen.queryByLabelText('右侧预览 LaTeX 编辑器')).not.toBeInTheDocument();
    expect(screen.getByText('编辑预览')).toBeInTheDocument();
  });

  it('keeps two-digit font sizes editable and applies points to the preview', () => {
    const { container } = render(<App />);
    const input = screen.getByLabelText('公式字号（磅）') as HTMLInputElement;

    fireEvent.focus(input);
    // 输入 20 的中间态 2 不能被立刻钳制成 6
    fireEvent.change(input, { target: { value: '2' } });
    expect(input.value).toBe('2');
    fireEvent.change(input, { target: { value: '20' } });
    expect(input.value).toBe('20');

    const preview = container.querySelector('.formula-preview') as HTMLElement;
    expect(preview.style.fontSize).toBe('20pt');
    expect(preview.style.fontFamily).toBe('Cambria Math');
  });

  it('reorders project formulas by dragging', () => {
    const { container } = render(<App />);
    const list = container.querySelector('.project-formula-list') as HTMLElement;
    const items = list.querySelectorAll('.formula-item');
    const [first, second] = [items[0] as HTMLElement, items[1] as HTMLElement];
    const originalFirst = first.querySelector('.formula-item-title')?.textContent;

    fireEvent.dragStart(first);
    fireEvent.dragOver(second);
    fireEvent.drop(second);

    const updated = list.querySelectorAll('.formula-item');
    expect(updated[0].querySelector('.formula-item-title')?.textContent).not.toBe(originalFirst);
  });

  it('closes the template drawer with Escape', () => {
    const { container } = render(<App />);
    const tabs = container.querySelector('.ribbon-tabs') as HTMLElement;

    fireEvent.click(within(tabs).getByText('模板'));
    const drawer = container.querySelector('.template-drawer') as HTMLElement;
    expect(drawer).toBeTruthy();
    // 打开后焦点直接进入抽屉搜索框，键盘用户无需从功能区逐个 Tab
    expect(document.activeElement).toBe(within(drawer).getByPlaceholderText('搜索模板'));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('.template-drawer')).toBeNull();
  });

  it('creates a new project through the in-app dialog instead of window.prompt', () => {
    // 桌面版 Electron 不支持 window.prompt，新建流程必须走应用内对话框
    const promptSpy = vi.spyOn(window, 'prompt');
    const { container } = render(<App />);

    fireEvent.click(screen.getByText('新建'));
    const dialog = container.querySelector('.prompt-dialog') as HTMLElement;
    expect(dialog).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('公式集名称'), { target: { value: '测试公式集' } });
    fireEvent.click(within(dialog).getByText('创建'));

    expect(promptSpy).not.toHaveBeenCalled();
    expect(container.querySelector('.prompt-dialog')).toBeNull();
    expect(screen.getByText(/已新建公式集：测试公式集/)).toBeInTheDocument();
    promptSpy.mockRestore();
  });

  it('autosaves the project to local storage', async () => {
    render(<App />);

    await waitFor(
      () => expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toContain('二次方程'),
      { timeout: 3000 }
    );
  });
});
