/**
 * 侧栏「文件」模块。
 *
 * 项目与文件的入口集合：新建/打开/保存/导入，外加识别模式与最近项目列表。
 */

import { Button, Dropdown, Option } from '@fluentui/react-components';
import { Download, Eye, FilePlus2, FileText, FolderInput, FolderOpen, Upload } from 'lucide-react';
import type { ImportMode } from '../../domain/fileCompatibility';
import { importModeLabel } from '../workbenchOptions';
import PanelHeader from '../components/PanelHeader';

export type FilesModuleProps = {
  projectTitle: string;
  formulaCount: number;
  importMode: ImportMode;
  recentProjects: string[];
  /** 联网识别仅桌面版可用 */
  onlineAvailable: boolean;
  onCreateProject: () => void;
  onOpenProject: () => void;
  onOpenFile: () => void;
  onSaveProject: () => void;
  onImportFiles: () => void;
  onImportFolder: () => void;
  onOpenViewer: () => void;
  onImportModeChange: (mode: ImportMode) => void;
  onOpenOcrSettings: () => void;
  onOpenRecentProject: (filePath: string) => void;
  onShowFormulas: () => void;
};

/** 从路径取文件名，兼容 Windows 与 POSIX 分隔符 */
function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath;
}

export function FilesModule(props: FilesModuleProps) {
  const {
    projectTitle, formulaCount, importMode, recentProjects, onlineAvailable,
    onCreateProject, onOpenProject, onOpenFile, onSaveProject, onImportFiles, onImportFolder,
    onOpenViewer, onImportModeChange, onOpenOcrSettings, onOpenRecentProject, onShowFormulas
  } = props;

  return (
    <div className="file-module">
      <PanelHeader variant="sidebar" title="文件" />
      <div className="file-actions">
        <Button appearance="subtle" icon={<FilePlus2 size={16} />} onClick={onCreateProject}>新建项目</Button>
        <Button appearance="subtle" icon={<FolderOpen size={16} />} onClick={onOpenProject}>打开项目</Button>
        <Button appearance="subtle" icon={<FileText size={16} />} onClick={onOpenFile}>打开文件</Button>
        <Button appearance="subtle" icon={<Download size={16} />} onClick={onSaveProject}>保存项目</Button>
        <Button appearance="subtle" icon={<Upload size={16} />} onClick={onImportFiles}>批量导入</Button>
        <Button appearance="subtle" icon={<FolderInput size={16} />} onClick={onImportFolder}>导入文件夹</Button>
        <Button appearance="subtle" icon={<Eye size={16} />} onClick={onOpenViewer}>查看文件</Button>
      </div>
      <div className="import-mode-row">
        <span>识别模式</span>
        <Dropdown
          size="small"
          value={importModeLabel(importMode)}
          selectedOptions={[importMode]}
          onOptionSelect={(_, data) => onImportModeChange(data.optionValue as ImportMode)}
        >
          <Option value="auto">自动</Option>
          <Option value="offline">本地离线</Option>
          <Option value="online" disabled={!onlineAvailable}>联网识别</Option>
        </Dropdown>
        <Button size="small" appearance="subtle" onClick={onOpenOcrSettings}>设置</Button>
      </div>
      <div className="recent-heading">当前项目</div>
      <button className="recent-project selected" onClick={onShowFormulas}>
        <FileText size={15} /><span><strong>{projectTitle}</strong><small>{formulaCount} 条公式</small></span>
      </button>
      {recentProjects.length > 0 && (
        <>
          <div className="recent-heading">最近项目</div>
          <div className="recent-list">
            {recentProjects.map((filePath) => (
              <button className="recent-item" key={filePath} onClick={() => onOpenRecentProject(filePath)} title={filePath}>
                <FileText size={13} /><span>{baseName(filePath)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="file-tip">支持文本、Office、OpenDocument、EPUB、PDF 和常见图片；扫描页及图片公式可用本地或联网 OCR。</div>
    </div>
  );
}