import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { strToU8, zipSync } from 'fflate';
import { buildDocxParts } from '../src/domain/docx';
import { buildRichDocumentExport, importRichDocument, renderRichDocumentPreview, sanitizeRichDocumentHtml } from '../src/domain/richDocument';

const require = createRequire(import.meta.url);
const htmlToDocx = require('html-to-docx') as (html: string) => Promise<Uint8Array>;

describe('rich document HTML safety', () => {
  it('removes scripts, event handlers, unsafe links, and remote embeds', () => {
    const html = sanitizeRichDocumentHtml('<h1 onclick="run()">标题</h1><script>run()</script><a href="javascript:run()">链接</a><img src="https://example.com/image.png">');

    expect(html).toContain('<h1>标题</h1>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('https://example.com');
    expect(sanitizeRichDocumentHtml('<span data-formula-key="k" data-latex="x^2">x^2</span>')).toContain('data-latex="x^2"');
  });

  it('renders formula nodes with KaTeX in the rich preview', () => {
    const html = renderRichDocumentPreview('<p><span data-formula-key="k" data-latex="x^2">x^2</span></p>');

    expect(html).toContain('class="katex"');
    expect(html).toContain('data-formula-key="k"');
  });

  // html-to-docx 依赖较重，全量并发时 jsdom 环境构建会挤占时间，5s 默认超时偶发被打爆
  it('imports paragraphs, headings, and tables from a complete DOCX package', async () => {
    const docx = await htmlToDocx('<h1>研究方法</h1><p>正文段落</p><table><tr><td>变量</td><td>数值</td></tr></table>');
    const imported = await importRichDocument(new Uint8Array(docx));

    expect(imported.html).toContain('<h1>研究方法</h1>');
    expect(imported.html).toContain('正文段落');
    expect(imported.html).toContain('<table>');
  }, 30_000);

  it('preserves Word equations as editable formula nodes for round-trip export', async () => {
    const parts = buildDocxParts('公式', [{ name: 'x', mathml: '<math><mi>x</mi></math>', displayMode: 'block', fontFamily: 'Cambria Math', fontSizePt: 14 }]);
    // jsdom 的 XML 解析器不接受带命名空间前缀的 OMML；去掉前缀后仍覆盖同样的转换分支。
    const documentXml = parts.find((part) => part.path === 'word/document.xml')!.content
      .replace(/\sxmlns:m="[^"]*"/g, '')
      .replace(/<\/?m:/g, (tag) => tag.replace('m:', ''))
      .replace(/(\s)m:(\w+=)/g, '$1$2');
    const packageBytes = zipSync(Object.fromEntries(parts.map((part) => [part.path, part.path === 'word/document.xml' ? strToU8(documentXml) : strToU8(part.content)])));
    const imported = await importRichDocument(packageBytes);

    expect(imported.formulas).toHaveLength(1);
    expect(imported.formulas[0].latex).toBe('x');
    expect(imported.formulas[0].omml).toContain('oMath');
    expect(imported.html).toContain('data-formula-key=');
    expect(imported.html).toContain('data-latex="x"');
    expect(imported.warnings.join('；')).not.toContain('oMath');

    const exported = buildRichDocumentExport(imported.html, imported.formulas);
    expect(exported.formulas).toHaveLength(1);
    expect(exported.formulas[0].marker).toBe('LTWEXPORT0LTW');
    expect(exported.formulas[0].omml).toContain('oMath');
    expect(exported.html).toContain('LTWEXPORT0LTW');
  });

  it('reuses the original OMML when unchanged and regenerates it after editing the LaTeX', () => {
    const original = '<m:oMath><m:r><m:t>x</m:t></m:r></m:oMath>';
    const formulas = [{ key: 'k1', latex: 'x', omml: original }];

    const untouched = buildRichDocumentExport('<p><span data-formula-key="k1" data-latex="x">x</span></p>', formulas);
    expect(untouched.formulas[0].latex).toBe('x');
    expect(untouched.formulas[0].omml).toBe(original);

    const editedHtml = '<p><span data-formula-key="k1" data-latex="\\frac{1}{2}">\\frac{1}{2}</span></p>';
    const edited = buildRichDocumentExport(editedHtml, formulas);
    expect(edited.formulas[0].latex).toBe('\\frac{1}{2}');
    expect(edited.formulas[0].omml).toContain('oMath');
    expect(edited.formulas[0].omml).not.toBe(original);
  });
});
