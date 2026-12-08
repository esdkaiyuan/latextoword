import { useRef, useState } from 'react';
import type { ProjectFile } from '../domain/project';

type Options = {
  initial: ProjectFile;
  selectedId: string;
  onSelect: (id: string) => void;
  onMessage: (message: string) => void;
};

export type ProjectHistory = {
  project: ProjectFile;
  projectRef: React.MutableRefObject<ProjectFile>;
  /** 记录一次可撤销的改动 */
  commit: (update: ProjectFile | ((current: ProjectFile) => ProjectFile)) => void;
  /** 打开或新建项目时直接替换，不进入撤销栈 */
  replace: (next: ProjectFile) => void;
  undo: () => void;
  redo: () => void;
};

/** 项目状态的撤销 / 重做栈：保留最近 50 步，并把当前项目同步到 ref 供异步流程读取 */
export function useProjectHistory({ initial, selectedId, onSelect, onMessage }: Options): ProjectHistory {
  const [project, setProject] = useState(initial);
  const projectRef = useRef(initial);
  const historyRef = useRef<ProjectFile[]>([]);
  const redoRef = useRef<ProjectFile[]>([]);

  function commit(update: ProjectFile | ((current: ProjectFile) => ProjectFile)) {
    const current = projectRef.current;
    const next = typeof update === 'function' ? update(current) : update;
    historyRef.current = [...historyRef.current.slice(-49), current];
    redoRef.current = [];
    projectRef.current = next;
    setProject(next);
  }

  function replace(next: ProjectFile) {
    historyRef.current = [];
    redoRef.current = [];
    projectRef.current = next;
    setProject(next);
  }

  function undo() {
    const previous = historyRef.current.pop();
    if (!previous) return onMessage('没有可撤销的操作');
    redoRef.current.push(projectRef.current);
    projectRef.current = previous;
    setProject(previous);
    onSelect(previous.formulas.some((formula) => formula.id === selectedId) ? selectedId : previous.formulas[0].id);
    onMessage('已撤销');
  }

  function redo() {
    const next = redoRef.current.pop();
    if (!next) return onMessage('没有可重做的操作');
    historyRef.current.push(projectRef.current);
    projectRef.current = next;
    setProject(next);
    onSelect(next.formulas.some((formula) => formula.id === selectedId) ? selectedId : next.formulas[0].id);
    onMessage('已重做');
  }

  return { project, projectRef, commit, replace, undo, redo };
}
