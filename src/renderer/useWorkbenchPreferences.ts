/**
 * 工作台偏好设置。
 *
 * 复制格式、分屏方向、识别模式、主题、自定义模板这五项都属于
 * 「用户偏好 + 需跨会话保留」，集中在这里后App 只消费一个对象。
 */

import { useCallback } from 'react';
import type { ImportMode } from '../domain/fileCompatibility';
import type { TemplateItem } from '../domain/templates';
import { COPY_FORMATS, STORAGE_KEYS, THEMES, type CopyFormat, type ThemeId } from './workbenchOptions';
import { readEnum, readJson, usePersistentState } from './usePersistentState';

const SPLIT_ORIENTATIONS = ['horizontal', 'vertical'] as const;
const IMPORT_MODES = ['auto', 'offline', 'online'] as const;
const COPY_FORMAT_IDS = COPY_FORMATS.map((format) => format.id) as readonly CopyFormat[];

export type SplitOrientation = typeof SPLIT_ORIENTATIONS[number];

export type WorkbenchPreferences = {
  copyFormat: CopyFormat;
  setCopyFormat: (value: CopyFormat) => void;
  splitOrientation: SplitOrientation;
  setSplitOrientation: (value: SplitOrientation) => void;
  importMode: ImportMode;
  setImportMode: (value: ImportMode) => void;
  themeId: ThemeId;
  /** 主题写入会顺带通知主进程，故与 setThemeId 分开暴露 */
  applyTheme: (value: ThemeId) => void;
  customTemplates: TemplateItem[];
  setCustomTemplates: React.Dispatch<React.SetStateAction<TemplateItem[]>>;
};

/** 恒等写入器：值本身就是字符串，避免每处都写一遍 (v) => v */
const writeString = (value: string) => value;
const writeJson = (value: unknown) => JSON.stringify(value);

export function useWorkbenchPreferences(): WorkbenchPreferences {
  const [copyFormat, setCopyFormat] = usePersistentState<CopyFormat>(
    STORAGE_KEYS.copyFormat, 'mathml',
    (raw) => readEnum(raw, COPY_FORMAT_IDS, 'mathml'),
    writeString
  );

  const [splitOrientation, setSplitOrientation] = usePersistentState<SplitOrientation>(
    STORAGE_KEYS.splitOrientation, 'horizontal',
    (raw) => readEnum(raw, SPLIT_ORIENTATIONS, 'horizontal'),
    writeString
  );

  const [importMode, setImportMode] = usePersistentState<ImportMode>(
    STORAGE_KEYS.importMode, 'auto',
    (raw) => readEnum<ImportMode>(raw, IMPORT_MODES, 'auto'),
    writeString
  );

  const [themeId, setThemeId] = usePersistentState<ThemeId>(
    STORAGE_KEYS.theme, 'white',
    (raw) => readEnum<ThemeId>(raw, THEMES.map((theme) => theme.id), 'white'),
    writeString
  );

  const [customTemplates, setCustomTemplates] = usePersistentState<TemplateItem[]>(
    STORAGE_KEYS.customTemplates, [],
    (raw) => readJson<TemplateItem[]>(raw, []),
    writeJson
  );

  // 主题切换要通知主进程改窗口底色，抽出来避免调用方漏掉这一步
  const applyTheme = useCallback((value: ThemeId) => {
    setThemeId(value);
    window.desktop?.window.setTheme(value);
  }, [setThemeId]);

  return {
    copyFormat, setCopyFormat,
    splitOrientation, setSplitOrientation,
    importMode, setImportMode,
    themeId, applyTheme,
    customTemplates, setCustomTemplates
  };
}