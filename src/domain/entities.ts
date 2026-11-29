/**
 * 共享的实体编解码工具。
 *
 * 此前项目里有三套各自维护的实体表，且处理顺序不一致：
 * - escapeHtml 转 `'` 为 `&#39;`，escapeXml 转 `'` 为 `&apos;`
 * - stripHtml 把 `&amp;` 放在最后处理，导致 `&amp;lt;` 这类二次转义被误解码
 * 实体表只保留一份，行为差异通过具名函数表达而不是隐含在替换顺序里。
 */

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** XML 文本节点转义（`'` → `&apos;`） */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** HTML 文本节点转义（`'` → `&#39;`，便于直接嵌入属性） */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

/**
 * 解码实体。
 * `&amp;` 必须最后处理，否则 `&amp;lt;`（表示字面文本 "&lt;"）会被误解码成 "<"。
 * 数字实体做完整码点白名单校验：越界码点会让 String.fromCodePoint 抛 RangeError。
 */
export function decodeEntities(text: string): string {
  return text
    .replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, body: string) => {
      if (body[0] === '#') {
        const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        const valid = Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
        return valid ? String.fromCodePoint(code) : match;
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? match;
    })
    .replace(/&amp;/g, '&');
}
