import { describe, expect, it } from 'vitest';
import { ommlToLatex } from '../src/domain/ommlToLatex';

/**
 * 这些用例刻意使用无前缀标签：jsdom 的 XML 解析器会把带命名空间前缀的合法文档判为
 * parsererror，而转换逻辑只依赖 localName 与 val 属性，无前缀输入可覆盖同样的分支。
 * Electron（Chromium）下真实 Word OMML 的 m: 前缀与前缀属性会先被解析器归一化。
 */
function omml(body: string): string {
  return `<oMath>${body}</oMath>`;
}

function run(body: string): string {
  return ommlToLatex(omml(body));
}

describe('OMML to LaTeX reverse conversion', () => {
  it('keeps explicit empty delimiters as invisible delimiters', () => {
    const body = '<d><dPr><begChr val=""/><endChr val=""/></dPr><e><r><t>x</t></r></e></d>';
    expect(run(body)).toBe('\\left.x\\right.');
  });

  it('maps brace and angle delimiters to valid LaTeX', () => {
    const body = '<d><dPr><begChr val="{"/><endChr val="}"/></dPr><e><r><t>x</t></r></e></d>';
    expect(run(body)).toBe('\\left\\{x\\right\\}');

    const angle = '<d><dPr><begChr val="⟨"/><endChr val="⟩"/></dPr><e><r><t>x</t></r></e></d>';
    expect(run(angle)).toBe('\\left\\langle x\\right\\rangle');
  });

  it('uses underline for underbars instead of overline', () => {
    const body = '<bar><barPr><pos val="bot"/></barPr><e><r><t>a</t></r></e></bar>';
    expect(run(body)).toBe('\\underline{a}');
  });

  it('maps accent characters to their actual commands', () => {
    const vector = '<acc><accPr><chr val="⃗"/></accPr><e><r><t>v</t></r></e></acc>';
    expect(run(vector)).toBe('\\vec{v}');

    const tilde = '<acc><accPr><chr val="̃"/></accPr><e><r><t>x</t></r></e></acc>';
    expect(run(tilde)).toBe('\\tilde{x}');
  });

  it('drops matrix property nodes instead of emitting an empty row', () => {
    const body = '<m><mPr/><mr><e><r><t>a</t></r></e><e><r><t>b</t></r></e></mr><mr><e><r><t>c</t></r></e><e><r><t>d</t></r></e></mr></m>';
    expect(run(body)).toBe('\\begin{matrix}a & b \\\\ c & d\\end{matrix}');
  });

  it('maps n-ary symbols beyond sum and integral', () => {
    const body = '<nary><naryPr><chr val="⋃"/></naryPr><e><r><t>x</t></r></e></nary>';
    expect(run(body)).toBe('\\bigcup x');
  });

  it('defaults an omitted n-ary character to the integral operator', () => {
    const body = '<nary><naryPr/><e><r><t>x</t></r></e></nary>';
    expect(run(body)).toBe('\\int x');
  });
});
