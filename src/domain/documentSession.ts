import type { PdfAnnotation } from './pdfAnnotations';
import type { RichDocumentFormula } from './richDocument';
import type { SourceDocument } from './sourceDocument';

type SessionBase = {
  id: string;
  name: string;
  path: string | null;
  savePath: string | null;
  dirty: boolean;
  warnings: string[];
  originalBytes: Uint8Array;
};

export type SourceSession = SessionBase & {
  mode: 'source';
  format: string;
  source: SourceDocument;
  text: string;
};

export type RichTextSession = SessionBase & {
  mode: 'rich-text';
  format: string;
  html: string;
  formulas: RichDocumentFormula[];
};

export type PdfSession = SessionBase & {
  mode: 'pdf-annotation';
  format: 'pdf';
  annotations: PdfAnnotation[];
};

export type ReadonlySession = SessionBase & {
  mode: 'readonly';
  format: string;
  previewText: string;
  mime: string;
};

export type DocumentSession = SourceSession | RichTextSession | PdfSession | ReadonlySession;

/**
 * 当前会话之外，OCR 副本还会把原 PDF 会话保留在内存中。
 * 任一保留会话有未保存更改，都必须按未保存工作处理，避免关闭/换文档时静默丢弃批注。
 */
export function hasUnsavedDocumentWork(...sessions: Array<{ dirty: boolean } | null | undefined>): boolean {
  return sessions.some((session) => Boolean(session?.dirty));
}
