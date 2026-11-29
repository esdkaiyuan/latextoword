import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { extractImportedFile } from '../src/domain/fileImportCoordinator';

function docxWithEmbeddedImage(): Uint8Array {
  return zipSync({
    'word/document.xml': strToU8('<document><body><p><r><t>正文 $x^2$</t></r></p></body></document>'),
    'word/media/image1.png': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  });
}

describe('file import failure isolation', () => {
  it('keeps document formulas when an embedded image cannot be recognized', async () => {
    const bytes = docxWithEmbeddedImage();
    const result = await extractImportedFile(
      { name: 'paper.docx', size: bytes.length, readBytes: async () => bytes },
      'auto',
      undefined,
      async () => { throw new Error('模型未就绪'); }
    );

    expect(result.formulas.some((formula) => formula.latex === 'x^2')).toBe(true);
    expect(result.warnings.join('；')).toContain('内嵌图片');
  });
});
