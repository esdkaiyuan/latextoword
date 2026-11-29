'use strict';

/** UTF-16 文本天然包含 0 字节，必须先识别 BOM，避免被误判成二进制。 */
function hasUtf16Bom(bytes) {
  return bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
}

/**
 * 无 BOM 的 UTF-16 在 Windows 旧工具里很常见：ASCII 为主时 LE 的 0 字节集中在奇数位，
 * BE 集中在偶数位。纯 CJK 文本没有 0 字节，无法与单字节编码区分，仍走 UTF-8/GB18030。
 */
function guessUtf16WithoutBom(bytes) {
  const head = bytes.subarray(0, Math.min(bytes.length, 8192));
  if (head.length < 4) return null;
  let evenNul = 0;
  let oddNul = 0;
  for (let index = 0; index < head.length; index += 1) {
    if (head[index] !== 0) continue;
    if (index % 2 === 0) evenNul += 1;
    else oddNul += 1;
  }
  const pairs = Math.floor(head.length / 2);
  // 0 字节太少说明只是普通二进制中的偶发 0；奇偶两侧都有说明不是 UTF-16 的填充规律。
  if (evenNul + oddNul < pairs * 0.25) return null;
  if (oddNul >= pairs * 0.4 && evenNul <= pairs * 0.02) return 'utf-16le';
  if (evenNul >= pairs * 0.4 && oddNul <= pairs * 0.02) return 'utf-16be';
  return null;
}

function isLikelyBinary(bytes) {
  if (hasUtf16Bom(bytes) || guessUtf16WithoutBom(bytes)) return false;
  const head = bytes.subarray(0, Math.min(bytes.length, 8192));
  return head.includes(0);
}

/**
 * 只在预览按字节截断时才调用：尾部若是「半截」的 UTF-8 序列则回退到该字符之前。
 * 必须区分“未完成”和“非法”序列——GB18030 的 GBK 双字节同样不是合法 UTF-8，
 * 若一并回退，纯 ASCII 开头的 GBK 文件会被误判成 UTF-8 并丢失末尾汉字。
 */
function trimIncompleteUtf8(bytes) {
  let index = bytes.length - 1;
  let continuations = 0;
  while (index >= 0 && continuations < 3 && (bytes[index] & 0xc0) === 0x80) {
    continuations += 1;
    index -= 1;
  }
  if (index < 0) return bytes.length;
  const lead = bytes[index];
  const needed = lead >= 0xf0 && lead <= 0xf4 ? 4
    : lead >= 0xe0 && lead <= 0xef ? 3
      : lead >= 0xc2 && lead <= 0xdf ? 2
        : 0;
  return needed > bytes.length - index ? index : bytes.length;
}

function decodeTextPreview(bytes, truncated = false) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 BOM' };
  }
  if (hasUtf16Bom(bytes)) {
    const littleEndian = bytes[0] === 0xff;
    const evenLength = bytes.length % 2 === 0 ? bytes.length : bytes.length - 1;
    return {
      text: new TextDecoder(littleEndian ? 'utf-16le' : 'utf-16be').decode(bytes.subarray(2, evenLength)),
      encoding: littleEndian ? 'UTF-16 LE' : 'UTF-16 BE'
    };
  }
  const guessed = guessUtf16WithoutBom(bytes);
  if (guessed) {
    const evenLength = bytes.length % 2 === 0 ? bytes.length : bytes.length - 1;
    return {
      text: new TextDecoder(guessed).decode(bytes.subarray(0, evenLength)),
      encoding: guessed === 'utf-16le' ? 'UTF-16 LE' : 'UTF-16 BE'
    };
  }
  const end = truncated ? trimIncompleteUtf8(bytes) : bytes.length;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, end)), encoding: 'UTF-8' };
  } catch {
    try {
      return { text: new TextDecoder('gb18030').decode(bytes), encoding: 'GB18030' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'UTF-8（含替代字符）' };
    }
  }
}

module.exports = { decodeTextPreview, isLikelyBinary };
