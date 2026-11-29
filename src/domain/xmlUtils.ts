/**
 * 共享的 XML/DOM 遍历工具。
 *
 * 此前 officeXml.ts 与 ommlToLatex.ts 各自实现了一份逐字相同的 local/elements/child，
 * 四处 findDescendants 也各写一遍。集中到这里后，
 * 深度上限只需在一处实现即可对所有调用点生效。
 */

/** 去掉命名空间前缀的标签名：<m:oMath> → oMath */
export function localName(element: Element): string {
  return element.localName || element.tagName.split(':').at(-1) || '';
}

/** 子元素（不含文本节点） */
export function childElements(node: ParentNode): Element[] {
  return Array.from(node.children);
}

/** 直接子元素中标签名匹配的第一个 */
export function childElement(node: ParentNode, name: string): Element | undefined {
  return childElements(node).find((item) => localName(item) === name);
}

/**
 * 深度优先收集所有同名后代（含自身）。
 * 带深度上限，避免构造过的深层嵌套打爆调用栈。
 */
const MAX_WALK_DEPTH = 256;

export function findDescendants(node: ParentNode, name: string, depth = 0): Element[] {
  if (depth >= MAX_WALK_DEPTH) return [];
  return childElements(node).flatMap((element) => [
    ...(localName(element) === name ? [element] : []),
    ...findDescendants(element, name, depth + 1)
  ]);
}

/** 解析 XML 并在格式非法时抛出带上下文的错误 */
export function parseXmlDocument(source: string, label: string): XMLDocument {
  const document = new DOMParser().parseFromString(source, 'application/xml');
  if (document.querySelector('parsererror')) throw new Error(`${label} XML 格式无效`);
  return document;
}

export function serializeXml(element: Element): string {
  return new XMLSerializer().serializeToString(element);
}
