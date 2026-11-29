import { childElement as child, findDescendants, localName } from './xmlUtils';

/** 含自身的同名节点也一并返回，与原 descendants 行为一致 */
function descendants(node: Element, name: string): Element[] {
  return [ ...(localName(node) === name ? [node] : []), ...findDescendants(node, name) ];
}

function value(node: Element | undefined, name: string): string {
  if (!node) return '';
  return child(node, name)?.getAttribute('m:val') ?? child(node, name)?.getAttribute('val') ?? '';
}

function content(node: Element, name: string): string {
  const target = child(node, name);
  return target ? convert(target) : '';
}

function escapeLatexText(text: string): string {
  return text.replace(/([#$%&_{}])/g, '\\$1');
}

/** OMML 定界符到 LaTeX 定界符的映射；空字符串表示「无定界符」，对应 LaTeX 的 `.`。 */
const DELIMITERS: Record<string, string> = {
  '(': '(', ')': ')', '[': '[', ']': ']',
  '{': '\\{', '}': '\\}',
  '|': '|', '‖': '\\|',
  '⟨': '\\langle ', '⟩': '\\rangle ',
  '⌊': '\\lfloor ', '⌋': '\\rfloor ',
  '⌈': '\\lceil ', '⌉': '\\rceil ',
  '⟪': '\\langle\\!\\langle ', '⟫': '\\rangle\\!\\rangle '
};

function delimiterLatex(raw: string): string {
  if (raw === '') return '.';
  return DELIMITERS[raw] ?? raw;
}

/** Word 的 m:accPr/m:chr 常使用组合附加符，需要还原成对应的重音命令。 */
const ACCENT_COMMANDS: Record<string, string> = {
  '̂': '\\hat', '^': '\\hat', 'ˆ': '\\hat',
  '̃': '\\tilde', '~': '\\tilde', '˜': '\\tilde',
  '̇': '\\dot', '˙': '\\dot',
  '̈': '\\ddot', '¨': '\\ddot',
  '⃗': '\\vec', '→': '\\vec',
  '̌': '\\check', 'ˇ': '\\check',
  '̆': '\\breve', '˘': '\\breve',
  '́': '\\acute', '´': '\\acute',
  '̀': '\\grave', '`': '\\grave',
  '̅': '\\bar', '̄': '\\bar', '‾': '\\bar', '¯': '\\bar'
};

/** n 元算符字符到 LaTeX 命令；缺省字符按 OMML 规范取积分号。 */
const NARY_COMMANDS: Record<string, string> = {
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod',
  '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
  '⋂': '\\bigcap', '⋃': '\\bigcup', '⋀': '\\bigwedge', '⋁': '\\bigvee',
  '⨀': '\\bigodot', '⨁': '\\bigoplus', '⨂': '\\bigotimes', '⨄': '\\biguplus'
};

function convert(node: Element): string {
  const parts = Array.from(node.children);
  switch (localName(node)) {
    case 'oMath':
    case 'oMathPara':
    case 'e':
    case 'num':
    case 'den':
    case 'sub':
    case 'sup':
    case 'lim':
    case 'mr':
    case 'mtr':
    case 'mtd':
      return parts.map(convert).join('');
    case 't':
      return escapeLatexText(node.textContent ?? '');
    case 'r':
      return descendants(node, 't').map((item) => escapeLatexText(item.textContent ?? '')).join('');
    case 'f':
      return `\\frac{${content(node, 'num')}}{${content(node, 'den')}}`;
    case 'sSup':
      return `${content(node, 'e')}^{${content(node, 'sup')}}`;
    case 'sSub':
      return `${content(node, 'e')}_{${content(node, 'sub')}}`;
    case 'sSubSup':
      return `${content(node, 'e')}_{${content(node, 'sub')}}^{${content(node, 'sup')}}`;
    case 'rad': {
      const expression = content(node, 'e');
      const degree = content(node, 'deg');
      return degree ? `\\sqrt[${degree}]{${expression}}` : `\\sqrt{${expression}}`;
    }
    case 'nary': {
      const props = child(node, 'naryPr');
      const symbol = value(props, 'chr') || '∫';
      const lower = content(node, 'sub');
      const upper = content(node, 'sup');
      const operand = content(node, 'e');
      const operator = NARY_COMMANDS[symbol] ?? `\\mathop{${escapeLatexText(symbol)}}`;
      return `${operator}${lower ? `_{${lower}}` : ''}${upper ? `^{${upper}}` : ''}${operand ? ` ${operand}` : ''}`;
    }
    case 'd': {
      const props = child(node, 'dPr');
      // OMML 中 <m:begChr m:val=""/> 是显式的「无定界符」，LaTeX 用 `.` 表示。
      // 花括号、尖括号等必须转义后才能作为 \left/\right 的定界符。
      const open = delimiterLatex(props && child(props, 'begChr') ? value(props, 'begChr') : '(');
      const close = delimiterLatex(props && child(props, 'endChr') ? value(props, 'endChr') : ')');
      const rawSeparator = props && child(props, 'sepChr') ? value(props, 'sepChr') : '|';
      const separator = rawSeparator === '' ? '' : escapeLatexText(rawSeparator);
      const body = parts.filter((item) => localName(item) === 'e').map(convert).join(separator);
      return `\\left${open}${body}\\right${close}`;
    }
    case 'limUpp':
      return `${content(node, 'e')}^{${content(node, 'lim')}}`;
    case 'limLow':
      return `${content(node, 'e')}_{${content(node, 'lim')}}`;
    case 'bar': {
      const props = child(node, 'barPr');
      const position = props && child(props, 'pos') ? value(props, 'pos') : 'top';
      return `${position === 'bot' ? '\\underline' : '\\overline'}{${content(node, 'e')}}`;
    }
    case 'acc': {
      const props = child(node, 'accPr');
      const mark = props && child(props, 'chr') ? value(props, 'chr') : '̂';
      return `${ACCENT_COMMANDS[mark] ?? '\\hat'}{${content(node, 'e')}}`;
    }
    case 'm': {
      // m:mPr 等属性节点不是矩阵行；行内的 m:mrPr 也不是单元格。
      const rows = parts
        .filter((row) => localName(row) === 'mr')
        .map((row) => Array.from(row.children)
          .filter((cell) => localName(cell) === 'e' || localName(cell) === 'mtd')
          .map(convert)
          .join(' & '));
      if (!rows.length) return parts.map(convert).join('');
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }
    default:
      return parts.map(convert).join('');
  }
}

const MATH_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export function ommlToLatex(markup: string): string {
  // Word 公式常以片段形式传入，片段本身不携带命名空间声明。
  // 先包一层声明 m/w 的根节点，否则 DOMParser 会因 m:val、w:rPr 等前缀报错。
  const body = markup.replace(/^\s*<\?xml[^>]*\?>/, '');
  const wrapped = `<ltw-root xmlns:m="${MATH_NAMESPACE}" xmlns:w="${WORD_NAMESPACE}">${body}</ltw-root>`;
  const document = new DOMParser().parseFromString(wrapped, 'application/xml');
  if (document.querySelector('parsererror')) throw new Error('Word 公式 XML 无法解析');
  const math = Array.from(document.getElementsByTagName('*')).find((item) => localName(item) === 'oMath' || localName(item) === 'oMathPara');
  if (!math) return '';
  return convert(math).trim();
}
