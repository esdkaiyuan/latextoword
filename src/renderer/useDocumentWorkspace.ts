import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { hasUnsavedDocumentWork, type DocumentSession } from '../domain/documentSession';
import { applyPdfAnnotations, type PdfAnnotation } from '../domain/pdfAnnotations';
import { shouldCloseDocumentWorkspace } from '../domain/documentCloseGuard';
import { buildRichDocumentExport } from '../domain/richDocument';
import { openSourceDocument, serializeSourceDocument } from '../domain/sourceDocument';
import { openDocumentSession } from './openDocumentSession';

type Props = {
  onDirtyChange: (dirty: boolean) => void;
  /** 返回是否真正启动了导入（已有导入任务时返回 false，调用方不应提示成功） */
  onExtractFormulas: (name: string, bytes: Uint8Array) => Promise<boolean>;
  /** OCR 副本可能要先下载运行环境与模型，把进度接给应用级提示条 */
  onOcrProgress?: (progress: { name: string; stage: string; percent: number } | null) => void;
};

function editedSession(session: DocumentSession, update: Partial<DocumentSession>): DocumentSession {
  return { ...session, ...update, dirty: true } as DocumentSession;
}

function docxTitle(name: string): string {
  return name.replace(/\.[^.]+$/, '') || '文档';
}

export function useDocumentWorkspace({ onDirtyChange, onExtractFormulas, onOcrProgress }: Props) {
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [previousSession, setPreviousSession] = useState<DocumentSession | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState('打开 Markdown、Word、PDF 等文档开始编辑');
  // 会话版本号：saveAs/saveDocument 期间用户仍可能继续编辑，
  // 用旧快照 setSession 会把这些编辑一并覆盖掉。只在版本未变时才提交保存结果。
  const revisionRef = useRef(0);
  const bumpRevision = () => { revisionRef.current += 1; return revisionRef.current; };

  // 用块体而非隐式返回：箭头函数体会被当作 cleanup 回调，一旦 onDirtyChange 改为返回函数就会被 React 调用
  useEffect(() => {
    onDirtyChange(hasUnsavedDocumentWork(session, previousSession));
  }, [session, previousSession, onDirtyChange]);

  const handleWindowClose = useEffectEvent((respond: (shouldClose: boolean) => void) => {
    const shouldClose = shouldCloseDocumentWorkspace(hasUnsavedDocumentWork(session, previousSession) || busyRef.current, () => window.confirm('文档有未保存更改或保存任务正在进行，退出可能丢弃修改。仍要退出吗？'));
    respond(shouldClose);
  });

  useEffect(() => {
    const unsubscribe = window.desktop?.window.onBeforeClose(handleWindowClose);
    return () => unsubscribe?.();
  }, []);

  function beginBusy() {
    busyRef.current = true;
    setBusy(true);
  }

  function endBusy() {
    busyRef.current = false;
    setBusy(false);
  }

  async function openDocument() {
    if (busyRef.current) return;
    if (!window.desktop) return setMessage('完整文档工作区需要桌面版文件读写能力');
    if (hasUnsavedDocumentWork(session, previousSession) && !window.confirm('当前文档有未保存更改，继续打开将丢弃这些更改。是否继续？')) return;
    beginBusy();
    try {
      const file = await window.desktop.documents.open();
      if (!file) return setMessage('已取消打开');
      const opened = await openDocumentSession(file);
      bumpRevision();
      setSession(opened);
      setPreviousSession(null);
      setMessage(`已打开 ${file.name}${opened.warnings.length ? ` · ${opened.warnings.length} 条格式提示` : ''}`);
    } catch (error) {
      setMessage(error instanceof Error ? `打开失败：${error.message}` : '打开失败');
    } finally {
      endBusy();
    }
  }

  function changeSource(text: string) {
    if (busyRef.current) return;
    bumpRevision();
    setSession((current) => current?.mode === 'source' ? { ...current, text, dirty: text !== current.source.text } : current);
  }

  function changeRichHtml(html: string) {
    if (busyRef.current) return;
    bumpRevision();
    setSession((current) => current?.mode === 'rich-text' ? editedSession(current, { html }) : current);
  }

  function changePdfAnnotations(annotations: PdfAnnotation[]) {
    if (busyRef.current) return;
    bumpRevision();
    setSession((current) => current?.mode === 'pdf-annotation' ? editedSession(current, { annotations }) : current);
  }

  async function currentBytes(current: DocumentSession): Promise<Uint8Array> {
    if (current.mode === 'source') return serializeSourceDocument(current.source, current.text);
    if (current.mode === 'rich-text') {
      const exported = buildRichDocumentExport(current.html, current.formulas);
      return window.desktop!.documents.exportDocx({ title: docxTitle(current.name), html: exported.html, formulas: exported.formulas });
    }
    if (current.mode === 'pdf-annotation') return applyPdfAnnotations(current.originalBytes, current.annotations);
    return current.originalBytes;
  }

  async function saveAs(current = session) {
    if (busyRef.current) return;
    if (!current) return setMessage('请先打开文档再另存为');
    if (current.mode === 'readonly') return setMessage('该文档只读，无法在应用内保存');
    if (!window.desktop) return setMessage('另存需要桌面版文件读写能力');
    beginBusy();
    try {
      const revision = revisionRef.current;
      const bytes = await currentBytes(current);
      const defaultName = current.mode === 'rich-text' ? docxTitle(current.name) : current.name;
      const result = await window.desktop.documents.saveAs({ defaultName, mode: current.mode, bytes });
      if (!result) return setMessage('已取消保存');
      // 期间用户又编辑过：只更新落盘路径信息，不覆盖新的编辑内容
      if (revisionRef.current === revision) setSession(savedSession(current, result.path, result.name, bytes));
      else setSession((latest) => (latest ? { ...latest, path: result.path, savePath: result.path, name: result.name } : latest));
      setMessage(revisionRef.current === revision ? `已另存为 ${result.name}` : `已另存为 ${result.name}，保存期间的改动尚未写入，请再次保存`);
    } catch (error) {
      setMessage(error instanceof Error ? `另存失败：${error.message}` : '另存失败');
    } finally {
      endBusy();
    }
  }

  async function saveDocument() {
    if (busyRef.current) return;
    if (!session) return setMessage('请先打开文档再保存');
    if (session.mode === 'readonly') return setMessage('该格式当前只读，无法在应用内保存');
    if (!session.savePath) return saveAs(session);
    if (!window.desktop) return setMessage('保存文档需要桌面版文件读写能力');
    beginBusy();
    try {
      const revision = revisionRef.current;
      const bytes = await currentBytes(session);
      const result = await window.desktop.documents.save({ path: session.savePath, bytes });
      if (revisionRef.current === revision) setSession(savedSession(session, result.path, result.name, bytes));
      setMessage(revisionRef.current === revision ? `已保存 ${result.name}` : `已保存 ${result.name}，保存期间的改动尚未写入，请再次保存`);
    } catch (error) {
      setMessage(error instanceof Error ? `保存失败：${error.message}` : '保存失败');
    } finally {
      endBusy();
    }
  }

  function savedSession(current: DocumentSession, path: string, name: string, bytes: Uint8Array): DocumentSession {
    if (current.mode === 'source') {
      const source = openSourceDocument(name, bytes);
      // 另存为可能换了扩展名，format 必须跟着新名称走，否则预览与后续保存会用旧格式
      return { ...current, name, path, savePath: path, originalBytes: bytes, source, format: source.format, text: source.text, dirty: false, warnings: source.warnings };
    }
    if (current.mode === 'rich-text') return { ...current, name, path, savePath: path, originalBytes: bytes, dirty: false };
    if (current.mode === 'pdf-annotation') return { ...current, name, path, savePath: path, originalBytes: bytes, annotations: [], dirty: false };
    return current;
  }

  async function extractFormulas() {
    if (busyRef.current) return;
    if (!session) return setMessage('请先打开文档');
    beginBusy();
    try {
      const started = await onExtractFormulas(session.name, await currentBytes(session));
      // 若公式工作台已有导入任务在跑，导入会拒绝启动，这里不要再提示成功
      if (started) setMessage('已将文档公式发送到公式工作台复核');
    } catch (error) {
      setMessage(error instanceof Error ? `公式提取失败：${error.message}` : '公式提取失败');
    } finally {
      endBusy();
    }
  }

  async function createOcrCopy() {
    if (busyRef.current) return;
    if (session?.mode !== 'pdf-annotation' || !window.desktop) return;
    beginBusy();
    setMessage('正在本机 OCR 识别 PDF…');
    onOcrProgress?.({ name: session.name, stage: '准备本地 OCR', percent: 0 });
    try {
      // 带 jobId 主进程才会回传下载/识别进度
      const result = await window.desktop.ocr.recognizeLocal({ name: session.name, kind: 'pdf', bytes: session.originalBytes, jobId: crypto.randomUUID() });
      const name = `${docxTitle(session.name)}-OCR.md`;
      const bytes = new TextEncoder().encode(result.text);
      const copy = await openDocumentSession({ path: null, name, size: bytes.length, bytes });
      setPreviousSession(session);
      bumpRevision();
      setSession(copy);
      setMessage('OCR 已生成独立 Markdown 副本；原 PDF 未修改');
    } catch (error) {
      setMessage(error instanceof Error ? `OCR 失败：${error.message}` : 'OCR 失败');
    } finally {
      onOcrProgress?.(null);
      endBusy();
    }
  }

  function restorePreviousDocument() {
    if (busyRef.current) return;
    if (!previousSession) return;
    if (session?.dirty && !window.confirm('OCR 副本有未保存更改，返回前会丢弃这些更改。确定返回原 PDF 吗？')) return;
    setSession(previousSession);
    setPreviousSession(null);
    setMessage(`已返回 ${previousSession.name}`);
  }

  return { session, previousSession, busy, message, notify: setMessage, openDocument, saveDocument, saveAs, extractFormulas, createOcrCopy, restorePreviousDocument, changeSource, changeRichHtml, changePdfAnnotations };
}
