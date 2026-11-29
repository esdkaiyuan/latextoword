export type DecodedText = { text: string; encoding: string; warning?: string };

export function decodeBase64File(data: string): Uint8Array {
  const binary = atob(data);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decode(bytes: Uint8Array, label: string, offset = 0): string {
  return new TextDecoder(label, { fatal: true }).decode(bytes.subarray(offset));
}

export function decodeTextFile(bytes: Uint8Array): DecodedText {
  // BOM 分支与 UTF-8 分支一样用 fatal 解码，但必须独立兜底：
  // 截断的 UTF-16（奇数字节）会抛 TypeError，若不捕获，整个打开流程直接失败。
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return withBomFallback(bytes, () => decode(bytes, 'utf-8', 3), 'UTF-8 BOM');
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return withBomFallback(bytes, () => decode(bytes, 'utf-16le', 2), 'UTF-16 LE');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return withBomFallback(bytes, () => decode(bytes, 'utf-16be', 2), 'UTF-16 BE');
  }
  return decodeWithoutBom(bytes);
}

/** BOM 声明的编码解不开时，退回通用猜测流程，而不是把异常抛给调用方。 */
function withBomFallback(bytes: Uint8Array, read: () => string, encoding: string): DecodedText {
  try {
    return { text: read(), encoding };
  } catch {
    return decodeWithoutBom(bytes, `${encoding} 文件已截断或损坏`);
  }
}

function decodeWithoutBom(bytes: Uint8Array, prefix?: string): DecodedText {
  const warning = (text: string) => (prefix ? `${prefix}：${text}` : text);
  try {
    return { text: decode(bytes, 'utf-8'), encoding: 'UTF-8' };
  } catch {
    try {
      return { text: decode(bytes, 'gb18030'), encoding: 'GB18030', warning: warning('文件不是 UTF-8，已按 GB18030 解码') };
    } catch {
      // 最后兜底：用非致命解码，保证任何字节序列都能返回可读内容而不是抛错
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'UTF-8（含替代字符）', warning: warning('文件编码无法准确识别，部分字符可能显示异常') };
    }
  }
}