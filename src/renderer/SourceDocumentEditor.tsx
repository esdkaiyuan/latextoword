import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import PanelHeader from './components/PanelHeader';

type Props = { value: string; format: string; readOnly: boolean; onChange: (value: string) => void };

const BASIC_SETUP = { lineNumbers: true, foldGutter: true, highlightActiveLine: true };

function sourceExtensions(format: string) {
  return format === 'markdown' ? [markdown()] : [];
}

export default function SourceDocumentEditor({ value, format, readOnly, onChange }: Props) {
  // 扩展数组每次渲染都新建会触发 CodeMirror 重新配置，长文档输入时明显卡顿。
  const extensions = useMemo(() => sourceExtensions(format), [format]);
  return (
    <section className="document-editor-column" aria-label="文档编辑区">
      <PanelHeader variant="document" title="源码编辑" meta={`${value.length.toLocaleString()} 字符`} />
      <div className="document-source-editor">
        <CodeMirror value={value} height="100%" extensions={extensions} onChange={onChange} readOnly={readOnly} basicSetup={BASIC_SETUP} aria-label="整份文档源码" />
      </div>
    </section>
  );
}
