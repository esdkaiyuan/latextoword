import { describe, expect, it } from 'vitest';
import { decodeEntities, escapeHtml, escapeXml } from '../src/domain/entities';
import { stripHtml } from '../src/domain/batchImport';
import { childElement, childElements, findDescendants, localName } from '../src/domain/xmlUtils';

describe('shared entity helpers', () => {
  it('escapes differently for XML and HTML contexts', () => {
    expect(escapeXml(`a'b`)).toBe('a&apos;b');
    expect(escapeHtml(`a'b`)).toBe('a&#39;b');
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });

  it('does not double-decode escaped ampersands', () => {
    // `&amp;lt;` 表示字面文本 "&lt;"，旧 stripHtml 先解 &amp; 再解 &lt; 会错误得到 "<"
    expect(decodeEntities('&amp;lt;')).toBe('&lt;');
    expect(stripHtml('<p>&amp;lt;b&amp;gt;</p>')).toContain('&lt;b&gt;');
  });

  it('decodes named and numeric entities', () => {
    expect(decodeEntities('&lt;&gt;&quot;&apos;&nbsp;&amp;')).toBe('<>"\'' + ' &');
    expect(decodeEntities('&#65;&#x42;')).toBe('AB');
  });

  it('keeps invalid code points as literal text', () => {
    expect(decodeEntities('&#1114112;')).toBe('&#1114112;');
    expect(decodeEntities('&#xD800;')).toBe('&#xD800;');
    expect(() => decodeEntities('&#99999999;')).not.toThrow();
  });

  it('leaves unknown entities untouched', () => {
    expect(decodeEntities('&unknown;')).toBe('&unknown;');
    expect(decodeEntities('no entities here')).toBe('no entities here');
  });

  it('still strips html markup and scripts', () => {
    const text = stripHtml('<script>var a = "&no$";</script><p>Euler: $e^{i\\pi}$</p>');
    expect(text).not.toContain('<script>');
    expect(text).toContain('$e^{i\\pi}$');
  });
});

describe('shared XML DOM helpers', () => {
  const parse = (markup: string) => new DOMParser().parseFromString(markup, 'application/xml');

  it('reads namespace-prefixed local names', () => {
    // 不能用 DOMParser 构造带前缀的文档：jsdom 不支持 XML 命名空间，
    // 连 <a:root xmlns:m="urn:x"> 都会被判为 parsererror（Chromium 下正常）。
    // 因此直接构造元素桩，覆盖 localName 的两条取值路径。
    const prefixed = { tagName: 'm:oMath', localName: 'oMath' } as unknown as Element;
    // 无命名空间信息时靠 tagName 去掉前缀兜底
    const prefixedWithoutNs = { tagName: 'm:oMath', localName: '' } as unknown as Element;
    expect(localName(prefixed)).toBe('oMath');
    expect(localName(prefixedWithoutNs)).toBe('oMath');
  });

  it('lists and finds child elements', () => {
    const document = parse('<r><a/><b><c/></b><b/></r>');
    const root = document.documentElement;
    expect(childElements(root)).toHaveLength(3);
    expect(localName(childElement(root, 'b')!)).toBe('b');
    expect(childElement(root, 'missing')).toBeUndefined();
  });

  it('collects nested descendants', () => {
    const document = parse('<r><g><i><t>1</t></i></g><t>2</t></r>');
    expect(findDescendants(document, 't')).toHaveLength(2);
    expect(findDescendants(document, 'i')).toHaveLength(1);
  });

  it('stops at the depth limit instead of overflowing the stack', () => {
    // 同样避开 DOMParser：jsdom 解析 2 万层嵌套实测约 41 秒，瓶颈在解析器而非遍历。
    // 这里手工搭一条比 MAX_WALK_DEPTH(256) 深得多的链，验证递归会自行截断。
    const depth = 5_000;
    // 由内向外逐层包裹，最外层才是遍历起点
    let node = { tagName: 'g', localName: 'g', children: [] } as unknown as Element;
    for (let i = 0; i < depth; i += 1) {
      node = {
        tagName: 'g',
        localName: 'g',
        children: [node]
      } as unknown as Element;
    }
    const started = Date.now();
    expect(() => findDescendants(node, 'missing')).not.toThrow();
    // 深度上限生效则只走前 256 层，与总深度无关
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
