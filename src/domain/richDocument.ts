import DOMPurify from 'dompurify';
import katex from 'katex';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { mathmlToOmml } from './omml';
import { ommlToLatex } from './ommlToLatex';
import { renderLatex } from './mathPreview';

export type RichDocumentFormula = { key: string; latex: string; omml: string };
export type RichDocumentImport = { html: string; warnings: string[]; formulas: RichDocumentFormula[] };
export type RichDocumentExportFormula = { marker: string; omml: string; latex: string };
export type RichDocumentExport = { html: string; formulas: RichDocumentExportFormula[] };

const FORBIDDEN_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link'];
// 公式补丁需要解压并重新打包整个 DOCX；超过此大小退回 Mammoth 的原始行为，避免导入被内存拖垮。
const MAX_FORMULA_PATCH_BYTES = 60 * 1024 * 1024;
const MATH_ELEMENT = /<(?:m:)?(oMathPara|oMath)\b[^>]*>[\s\S]*?<\/(?:m:)?\1>/g;
const MATH_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function withFormulaNamespaces(fragment: string): string {
  const missing: string[] = [];
  if (!fragment.includes('xmlns:m=')) missing.push(`xmlns:m="${MATH_NAMESPACE}"`);
  if (!fragment.includes('xmlns:w=')) missing.push(`xmlns:w="${WORD_NAMESPACE}"`);
  if (!missing.length) return fragment;
  return fragment.replace(/^<[^\s/>]+/, (tag) => `${tag} ${missing.join(' ')}`);
}

export function sanitizeRichDocumentHtml(source: string): string {
  const clean = DOMPurify.sanitize(source, {
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ['style'],
    ADD_ATTR: ['data-formula-key', 'data-latex']
  });
  const parsed = new DOMParser().parseFromString(clean, 'text/html');
  parsed.querySelectorAll('img').forEach((image) => {
    if (!image.src.startsWith('data:image/')) image.remove();
  });
  parsed.querySelectorAll('a').forEach((link) => link.setAttribute('rel', 'noreferrer noopener'));
  return parsed.body.innerHTML;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character] ?? character);
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Mammoth 会忽略 OMML。先在 DOCX 内把 Word 公式换成唯一占位符，
 * 导入后再替换成携带 LaTeX/OMML 的公式节点，保存时即可写回原生公式。
 */
function patchDocxFormulas(bytes: Uint8Array): { bytes: Uint8Array; formulas: RichDocumentFormula[] } | null {
  if (bytes.length > MAX_FORMULA_PATCH_BYTES) return null;
  try {
    const archive = unzipSync(bytes);
    const entry = archive['word/document.xml'];
    if (!entry) return null;
    const source = strFromU8(entry);
    if (!/<(?:m:)?oMath\b/.test(source)) return null;
    const formulas: RichDocumentFormula[] = [];
    const patched = source.replace(MATH_ELEMENT, (fragment) => {
      const index = formulas.length;
      let key = `LTWFORMULA${index}LTW`;
      while (source.includes(key)) key += 'X';
      // 保存成自包含片段，写回 document.xml 时不依赖根节点是否声明 m/w。
      const omml = withFormulaNamespaces(fragment);
      let latex = '';
      try {
        latex = ommlToLatex(omml);
      } catch {
        // LaTeX 转换失败时仍保留原始 OMML，编辑区显示占位符，保存不会丢失公式。
      }
      formulas.push({ key, latex, omml });
      return `<w:r><w:t>${key}</w:t></w:r>`;
    });
    if (!formulas.length) return null;
    archive['word/document.xml'] = strToU8(patched);
    return { bytes: zipSync(archive), formulas };
  } catch {
    return null;
  }
}

export async function importRichDocument(bytes: Uint8Array): Promise<RichDocumentImport> {
  const patched = patchDocxFormulas(bytes);
  const inputBytes = patched?.bytes ?? bytes;
  const mammoth = await import('mammoth');
  const input = { arrayBuffer: toExactArrayBuffer(inputBytes), buffer: inputBytes };
  const result = await mammoth.convertToHtml(input as Parameters<typeof mammoth.convertToHtml>[0]);
  let html = sanitizeRichDocumentHtml(result.value);
  for (const formula of patched?.formulas ?? []) {
    const latex = escapeHtml(formula.latex);
    const markup = `<span class="rich-formula" data-formula-key="${formula.key}" data-latex="${latex}">${latex}</span>`;
    html = html.split(formula.key).join(markup);
  }
  const warnings = result.messages.map((message) => message.message);
  if ((patched?.formulas ?? []).some((formula) => !formula.latex)) {
    warnings.push('部分 Word 公式无法转换为 LaTeX，编辑区显示为占位符，但保存时仍会写回原公式');
  }
  return { html, warnings, formulas: patched?.formulas ?? [] };
}

/** 富文本预览：把公式节点渲染成 KaTeX，避免预览里出现 LaTeX 源码。 */
export function renderRichDocumentPreview(source: string): string {
  const parsed = new DOMParser().parseFromString(sanitizeRichDocumentHtml(source), 'text/html');
  parsed.querySelectorAll('span[data-formula-key]').forEach((node) => {
    const latex = node.getAttribute('data-latex') ?? '';
    try {
      node.innerHTML = katex.renderToString(latex || '\\square', { throwOnError: false, displayMode: false });
    } catch {
      node.textContent = latex;
    }
  });
  return parsed.body.innerHTML;
}

function ommlFromLatex(latex: string): string {
  const preview = renderLatex(latex, 'inline');
  if (!preview.ok) return '';
  try {
    return mathmlToOmml(preview.mathml);
  } catch {
    return '';
  }
}

/**
 * 导出前把公式节点换成唯一文本占位符，并收集 OMML。
 * 主进程在 html-to-docx 生成文档后按占位符把 Word 公式注入 document.xml。
 */
export function buildRichDocumentExport(html: string, formulas: RichDocumentFormula[]): RichDocumentExport {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const byKey = new Map(formulas.map((formula) => [formula.key, formula]));
  const exported: RichDocumentExportFormula[] = [];
  const nodes = Array.from(parsed.querySelectorAll('span[data-formula-key]'));
  nodes.forEach((node, index) => {
    const key = node.getAttribute('data-formula-key') ?? '';
    const known = byKey.get(key);
    // 节点里的 LaTeX 才是用户当前编辑后的内容；只有未改动时才复用原始 OMML。
    const latex = node.getAttribute('data-latex') ?? known?.latex ?? '';
    const omml = known && known.latex === latex ? (known.omml || ommlFromLatex(latex)) : ommlFromLatex(latex);
    let marker = `LTWEXPORT${index}LTW`;
    while (html.includes(marker) || exported.some((item) => item.marker === marker)) marker += 'X';
    exported.push({ marker, omml, latex });
    node.replaceWith(marker);
  });
  return { html: parsed.body.innerHTML, formulas: exported };
}
