import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { decodeTextPreview, isLikelyBinary } = require('../src/main/textPreview.cjs') as {
  decodeTextPreview: (bytes: Uint8Array, truncated?: boolean) => { text: string; encoding: string };
  isLikelyBinary: (bytes: Uint8Array) => boolean;
};

describe('file viewer text preview decoding', () => {
  it('decodes UTF-8 with and without BOM', () => {
    const text = new TextEncoder().encode('中文 x^2');
    expect(decodeTextPreview(text)).toEqual({ text: '中文 x^2', encoding: 'UTF-8' });
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...text]);
    expect(decodeTextPreview(withBom)).toEqual({ text: '中文 x^2', encoding: 'UTF-8 BOM' });
  });

  it('decodes little-endian and big-endian UTF-16 BOM files', () => {
    expect(decodeTextPreview(new Uint8Array([0xff, 0xfe, 0x2d, 0x4e, 0x87, 0x65]))).toEqual({ text: '中文', encoding: 'UTF-16 LE' });
    expect(decodeTextPreview(new Uint8Array([0xfe, 0xff, 0x4e, 0x2d, 0x65, 0x87]))).toEqual({ text: '中文', encoding: 'UTF-16 BE' });
  });

  it('falls back to GB18030 when the bytes are not valid UTF-8', () => {
    expect(decodeTextPreview(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]))).toEqual({ text: '中文', encoding: 'GB18030' });
  });

  it('keeps trailing GB18030 characters in complete files', () => {
    // 完整文件不按 UTF-8 回退尾部；否则 “abc中” 会被误判成 UTF-8 并丢掉“中”。
    expect(decodeTextPreview(new Uint8Array([0x61, 0x62, 0x63, 0xd6, 0xd0]))).toEqual({ text: 'abc中', encoding: 'GB18030' });
  });

  it('does not misclassify a preview truncated inside a UTF-8 character', () => {
    const bytes = new TextEncoder().encode('中文');
    const truncated = bytes.subarray(0, bytes.length - 1);

    expect(decodeTextPreview(truncated, true)).toEqual({ text: '中', encoding: 'UTF-8' });
  });

  it('decodes UTF-16 without BOM when the NUL pattern is conclusive', () => {
    expect(decodeTextPreview(new Uint8Array([0x48, 0x00, 0x69, 0x00]))).toEqual({ text: 'Hi', encoding: 'UTF-16 LE' });
    expect(decodeTextPreview(new Uint8Array([0x00, 0x48, 0x00, 0x69]))).toEqual({ text: 'Hi', encoding: 'UTF-16 BE' });
  });

  it('treats UTF-16 content as text but NUL-filled binaries as binary', () => {
    expect(isLikelyBinary(new Uint8Array([0xff, 0xfe, 0x2d, 0x4e]))).toBe(false);
    expect(isLikelyBinary(new Uint8Array([0x48, 0x00, 0x69, 0x00]))).toBe(false);
    expect(isLikelyBinary(new Uint8Array([0x4d, 0x5a, 0x00, 0x00]))).toBe(true);
    expect(isLikelyBinary(new TextEncoder().encode('普通文本'))).toBe(false);
  });
});
