/**
 * 偏好持久化 hook。
 *
 * 工作台有五处偏好（复制格式、分屏方向、识别模式、主题、自定义模板）
 * 都是「从 localStorage 读初值 → 变化时写回」的同一套模式，
 * 抽出后既省样板，也让每个useState 不必再内联解析存储值的逻辑。
 */

import { useEffect, useState } from 'react';

/** 与 usePersistentState 配套的读取器：在初始值缺失或类型不符时返回回退值。 */
export type StoredReader<T> = (raw: string | null) => T;

/** 写入器：把当前值转成可存储的字符串。 */
export type StoredWriter<T> = (value: T) => string;

/**
 * 带 localStorage 持久化的 state。
 *
 * @param key       存储键
 * @param fallback  存储缺失或读取抛错时使用的默认值
 * @param read      解析存储值，失败应返回 fallback 而不是抛出
 * @param write     序列化要写入的值
 */
export function usePersistentState<T>(key: string, fallback: T, read: StoredReader<T>, write: StoredWriter<T>): [T, (value: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return read(localStorage.getItem(key));
    } catch {
      // 存储内容损坏（如自定义模板是手工改坏的 JSON）时退回默认值，不让应用起不来
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, write(value));
    } catch {
      // 隐私模式或存储配额耗尽时写入会抛错；偏好丢失不应让整个界面崩溃。
    }
    // write 通常是模块级常量函数；若调用方传入内联箭头函数，
    // 把它列进依赖会导致每次渲染都写一次存储。刻意只依赖 key/value。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value]);

  return [value, setValue];
}

/** 常用读取器：受限枚举，只接受候选集合内的值。 */
export function readEnum<T extends string>(raw: string | null, allowed: readonly T[], fallback: T): T {
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/** 常用读取器：JSON。 */
export function readJson<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}