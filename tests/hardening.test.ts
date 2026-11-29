import { describe, expect, it } from 'vitest';
import { decodeEntities, findNode, nodeText, parseXml } from '../src/domain/mathml';
import { decodeTextFile } from '../src/domain/fileDecoding';
import { moveNormalizedRect, normalizedRectToPdf } from '../src/domain/pdfAnnotations';
import { scanMathSource } from '../src/domain/batchImport';

describe('malformed MathML does not break the import chain', () => {
  it('keeps out-of-range numeric entities as literal text instead of throwing', () => {
    // String.fromCodePoint(1114112) 会抛 RangeError，一个越界实体即可让整条导入链失败
    expect(() => decodeEntities('&#1114112;')).not.toThrow();
    expect(decodeEntities('&#1114112;')).toBe('&#1114112;');
    expect(decodeEntities('&#xFFFFFF;')).toBe('&#xFFFFFF;');
    expect(decodeEntities('&#99999999;')).toBe('&#99999999;');
    expect(() => decodeEntities('&#xD800;')).not.toThrow();
  });

  it('still decodes valid entities', () => {
    expect(decodeEntities('&#65;&#x42;&amp;&lt;')).toBe('AB&<');
  });

  it('parses MathML containing invalid entities', () => {
    const mathml = '<math><mi>&#1114112;</mi></math>';
    expect(() => parseXml(mathml)).not.toThrow();
    expect(findNode(parseXml(mathml), 'mi')?.name).toBe('mi');
  });

  it('survives deeply nested markup without blowing the stack', () => {
    const depth = 20_000;
    const xml = `<math>${'<mrow>'.repeat(depth)}x${'</mrow>'.repeat(depth)}</math>`;
    const root = parseXml(xml);
    expect(() => nodeText(root)).not.toThrow();
    expect(() => findNode(root, 'mrow')).not.toThrow();
  });
});

describe('truncated files decode gracefully', () => {
  it('does not throw on truncated UTF-16 files', () => {
    // 奇数长度的 UTF-16 会让 fatal 解码抛 TypeError，此前会让打开流程整体失败
    const truncatedLe = new Uint8Array([0xff, 0xfe, 0x41]);
    const truncatedBe = new Uint8Array([0xfe, 0xff, 0x00]);
    expect(() => decodeTextFile(truncatedLe)).not.toThrow();
    expect(() => decodeTextFile(truncatedBe)).not.toThrow();
    expect(decodeTextFile(truncatedLe).text.length).toBeGreaterThanOrEqual(0);
  });

  it('decodes valid BOM files as before', () => {
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]);
    expect(decodeTextFile(utf8Bom)).toEqual({ text: 'hi', encoding: 'UTF-8 BOM' });

    const utf16 = new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]);
    expect(decodeTextFile(utf16).text).toBe('hi');
  });

  it('falls back for GB18030 content', () => {
    const gb = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]);
    const result = decodeTextFile(gb);
    expect(result.text.length).toBeGreaterThan(0);
  });
});

describe('PDF annotation coordinates stay finite', () => {
  it('never propagates NaN into PDF rectangles', () => {
    const rect = normalizedRectToPdf({ x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN }, 612, 792);
    for (const value of [rect.x, rect.y, rect.width, rect.height]) expect(Number.isFinite(value)).toBe(true);
  });

  it('handles infinite input', () => {
    const rect = normalizedRectToPdf({ x: Number.POSITIVE_INFINITY, y: Number.NEGATIVE_INFINITY, width: Number.POSITIVE_INFINITY, height: 1 }, 612, 792);
    for (const value of [rect.x, rect.y, rect.width, rect.height]) expect(Number.isFinite(value)).toBe(true);
  });

  it('clamps out-of-range rectangles into the page', () => {
    const rect = normalizedRectToPdf({ x: -5, y: -5, width: 99, height: 99 }, 612, 792);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.width).toBeGreaterThanOrEqual(0);
    expect(rect.width).toBeLessThanOrEqual(612);
  });

  it('keeps moved rectangles finite', () => {
    const moved = moveNormalizedRect({ x: 0.5, y: 0.5, width: 0.2, height: 0.2 }, Number.NaN, Number.NaN);
    for (const value of [moved.x, moved.y, moved.width, moved.height]) expect(Number.isFinite(value)).toBe(true);
  });
});

describe('hostile documents cannot stall the importer', () => {
  it('handles long runs of backticks in linear time', () => {
    const source = '`'.repeat(20_000);
    const started = Date.now();
    scanMathSource(source, 'markdown');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('handles unterminated currency-like dollars in linear time', () => {
    // 旧实现对每个 $ 都重新扫到文末，4 万组需约 59 秒
    const source = '$a'.repeat(40_000);
    const started = Date.now();
    // 用 markdown 而非 text：text 模式在零匹配时会把整行当作一条公式，无法断言 items 为空
    const result = scanMathSource(source, 'markdown');
    expect(Date.now() - started).toBeLessThan(2000);
    // 全是货币写法，不应识别出任何数学公式
    expect(result.items).toHaveLength(0);
  });

  it('still extracts real formulas after the masking rewrite', () => {
    const result = scanMathSource('a `code` b $x^2$ c', 'markdown');
    expect(result.items.map((item) => item.latex)).toEqual(['x^2']);
  });

  it('handles nested backtick spans', () => {
    const result = scanMathSource('``double `tick` here`` then $y$', 'markdown');
    expect(result.items.map((item) => item.latex)).toEqual(['y']);
  });
});
