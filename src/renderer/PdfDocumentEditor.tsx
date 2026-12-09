import { useEffect, useMemo, useRef, useState } from 'react';
import { Spinner } from '@fluentui/react-components';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractPdfText } from '../domain/pdfImport';
import type { NormalizedRect, PdfAnnotation, PdfRect } from '../domain/pdfAnnotations';
import type { PdfSession } from '../domain/documentSession';
import { observePdfLoad } from '../domain/pdfLoadTask';
import { adjustPdfZoom, fitPdfPageScale, getPdfZoomShortcut } from '../domain/pdfView';
import PdfPageCanvas from './PdfPageCanvas';
import NoticeBar from './components/NoticeBar';

type Props = { session: PdfSession; busy: boolean; onAnnotationsChange: (items: PdfAnnotation[]) => void; onOcrCopy: () => void };

export default function PdfDocumentEditor({ session, busy, onAnnotationsChange, onOcrCopy }: Props) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageTexts, setPageTexts] = useState<Array<{ page: number; text: string }>>([]);
  const [textIndexState, setTextIndexState] = useState<'loading' | 'ready' | 'failed'>('loading');
  /** 页码输入框的临时值；回车/失焦后回到真实页码 */
  const [pageDraft, setPageDraft] = useState('1');
  const [search, setSearch] = useState('');
  /** 搜索框回车时跳到下一处匹配，记录上一次跳转的位置 */
  const searchCursorRef = useRef(-1);

  useEffect(() => {
    searchCursorRef.current = -1;
  }, [search]);
  const [tool, setTool] = useState<'select' | 'highlight' | 'note' | null>('select');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [fitToPage, setFitToPage] = useState(true);
  const [fitReady, setFitReady] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const pageScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError('');
    GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const loading = getDocument({ data: new Uint8Array(session.originalBytes), useSystemFonts: true });
    setDocument(null);
    return observePdfLoad(
      loading.promise,
      () => loading.destroy(),
      setDocument,
      (reason) => setError(reason instanceof Error ? reason.message : 'PDF 无法读取')
    );
  }, [session.id, session.originalBytes]);

  useEffect(() => {
    let cancelled = false;
    setTextIndexState('loading');
    void extractPdfText(session.originalBytes).then((result) => {
      if (cancelled) return;
      setPageTexts(result.pages);
      setTextIndexState('ready');
    }).catch(() => { if (!cancelled) setTextIndexState('failed'); });
    return () => { cancelled = true; };
  }, [session.id, session.originalBytes]);

  useEffect(() => {
    setPageDraft(String(pageNumber));
  }, [pageNumber]);

  useEffect(() => {
    const container = pageScrollRef.current;
    if (!document || !fitToPage || !container) return;
    const pdfDocument = document;
    const scrollContainer = container;
    let cancelled = false;
    let measuring = false;
    async function measurePage() {
      if (cancelled || measuring) return;
      measuring = true;
      let page;
      try {
        page = await pdfDocument.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        if (!cancelled) {
          setZoom(fitPdfPageScale(viewport.width, viewport.height, scrollContainer.clientWidth, scrollContainer.clientHeight));
          setFitReady(true);
        }
      } catch { /* PDF loading reports errors through the main renderer effect. */ }
      finally { page?.cleanup(); measuring = false; }
    }
    const observer = new ResizeObserver(() => { void measurePage(); });
    observer.observe(scrollContainer);
    void measurePage();
    return () => { cancelled = true; observer.disconnect(); };
  }, [document, pageNumber, fitToPage, fitRequest]);

  useEffect(() => {
    const container = pageScrollRef.current;
    if (!container) return;
    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.deltaY === 0) return;
      // 对话框打开时滚轮属于对话框，不再缩放背后的 PDF
      if (globalThis.document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setFitToPage(false);
      setFitReady(true);
      setZoom((current) => adjustPdfZoom(current, event.deltaY < 0 ? 0.1 : -0.1));
    };
    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const handleZoomShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      // 批注输入对话框等模态浮层打开时，把缩放快捷键让给浮层
      if (globalThis.document.querySelector('[aria-modal="true"]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const shortcut = getPdfZoomShortcut(event.key);
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut === 'fit') {
        setFitReady(false);
        setFitToPage(true);
        setFitRequest((current) => current + 1);
        return;
      }
      setFitToPage(false);
      setFitReady(true);
      setZoom((current) => adjustPdfZoom(current, shortcut === 'in' ? 0.1 : -0.1));
    };
    window.addEventListener('keydown', handleZoomShortcut);
    return () => window.removeEventListener('keydown', handleZoomShortcut);
  }, []);

  useEffect(() => {
    const handleAnnotationKeys = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (globalThis.document.querySelector('[aria-modal="true"]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedAnnotationId && !busy) {
        event.preventDefault();
        removeSelectedAnnotation();
        return;
      }
      // Esc 先取消选中批注，再退出绘制工具，逐层回到选择状态
      if (event.key === 'Escape') {
        if (selectedAnnotationId) {
          event.preventDefault();
          setSelectedAnnotationId(null);
        } else if (tool !== 'select') {
          event.preventDefault();
          setTool('select');
        }
      }
    };
    window.addEventListener('keydown', handleAnnotationKeys);
    return () => window.removeEventListener('keydown', handleAnnotationKeys);
  }, [selectedAnnotationId, busy, tool, session.annotations]);

  const matches = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle ? pageTexts.filter((item) => item.text.toLocaleLowerCase().includes(needle)) : [];
  }, [pageTexts, search]);

  function addAnnotation(annotation: PdfAnnotation) {
    onAnnotationsChange([...session.annotations, annotation]);
    setSelectedAnnotationId(annotation.id);
    setTool('select');
  }

  function moveAnnotation(id: string, rect: NormalizedRect, pdfRect?: PdfRect) {
    onAnnotationsChange(session.annotations.map((item) => item.id === id ? { ...item, rect, pdfRect } : item));
  }

  function removeSelectedAnnotation() {
    if (!selectedAnnotationId) return;
    onAnnotationsChange(session.annotations.filter((item) => item.id !== selectedAnnotationId));
    setSelectedAnnotationId(null);
  }

  function movePageTo(target: number) {
    const total = document?.numPages ?? 1;
    const next = Math.max(1, Math.min(total, Math.round(target)));
    if (next === pageNumber) {
      setPageDraft(String(pageNumber));
      return;
    }
    if (fitToPage) setFitReady(false);
    setPageNumber(next);
  }

  function movePage(offset: number) {
    movePageTo(pageNumber + offset);
  }

  function navigateToSearchResult(index: number) {
    const match = matches[index];
    if (match) {
      movePageTo(match.page);
      searchCursorRef.current = index;
    }
  }

  function changeZoom(delta: number) {
    setFitToPage(false);
    setFitReady(true);
    setZoom((current) => adjustPdfZoom(current, delta));
  }

  return (
    <section className="pdf-document-editor" aria-label="PDF 文档工作区">
      <div className="pdf-toolbar">
        <div className="pdf-tools"><button disabled={busy} className={tool === 'select' ? 'active' : ''} aria-pressed={tool === 'select'} onClick={() => setTool('select')}>选择/移动</button><button disabled={busy} className={tool === 'highlight' ? 'active' : ''} aria-pressed={tool === 'highlight'} onClick={() => setTool('highlight')}>拖拽高亮</button><button disabled={busy} className={tool === 'note' ? 'active' : ''} aria-pressed={tool === 'note'} onClick={() => setTool('note')}>添加批注</button><button disabled={busy || !selectedAnnotationId} onClick={removeSelectedAnnotation}>删除选中批注</button><button disabled={busy} onClick={onOcrCopy}>OCR 转可编辑副本</button></div>
        <div className="pdf-search"><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && matches.length) {
            event.preventDefault();
            navigateToSearchResult((searchCursorRef.current + 1) % matches.length);
            return;
          }
          if (event.key === 'Escape' && search) { event.preventDefault(); event.stopPropagation(); setSearch(''); }
        }} placeholder="搜索 PDF 文本" aria-label="搜索 PDF 文本" /><span>{textIndexState === 'loading' ? '正在索引…' : textIndexState === 'failed' ? '索引失败' : `${matches.length} 页匹配`}</span></div>
        <div className="pdf-page-nav"><button title="Ctrl+0" onClick={() => { setFitReady(false); setFitToPage(true); setFitRequest((current) => current + 1); }}>适合页面</button><button title="Ctrl+-" onClick={() => changeZoom(-0.2)} aria-label="缩小 PDF">−</button><span title="Ctrl+滚轮缩放">{Math.round(zoom * 100)}%</span><button title="Ctrl++" onClick={() => changeZoom(0.2)} aria-label="放大 PDF">+</button><button disabled={!document || pageNumber <= 1} onClick={() => movePage(-1)}>上一页</button><span className="pdf-page-input">{document ? <input value={pageDraft} inputMode="numeric" aria-label="跳到页码" onChange={(event) => setPageDraft(event.target.value.replace(/[^\d]/g, ''))} onBlur={() => setPageDraft(String(pageNumber))} onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            if (pageDraft) movePageTo(Number(pageDraft));
            else setPageDraft(String(pageNumber));
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            setPageDraft(String(pageNumber));
            event.currentTarget.blur();
          }
        }} /> : '—'} / {document?.numPages ?? '—'}</span><button disabled={!document || pageNumber >= (document?.numPages ?? 0)} onClick={() => movePage(1)}>下一页</button></div>
      </div>
      {matches.length > 0 && <div className="pdf-search-results">{matches.slice(0, 12).map((match, index) => <button key={match.page} onClick={() => navigateToSearchResult(index)}>第 {match.page} 页：{match.text.slice(0, 90)}</button>)}</div>}
      {error ? <NoticeBar tone="danger">{error}</NoticeBar> : null}
      <div className="pdf-page-scroll" ref={pageScrollRef}>
        {document && fitReady ? <PdfPageCanvas document={document} pageNumber={pageNumber} scale={zoom} annotations={session.annotations} selectedId={selectedAnnotationId} tool={busy ? null : tool} onAdd={addAnnotation} onMove={moveAnnotation} onSelect={setSelectedAnnotationId} onRenderError={setError} /> : <div className="loading-state"><Spinner size="small" /><span>{document ? '正在适配页面大小…' : '正在解析 PDF 页面…'}</span></div>}
      </div>
    </section>
  );
}
