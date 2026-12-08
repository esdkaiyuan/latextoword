import { useLayoutEffect, useState, type RefObject } from 'react';

export type FitScale = { scale: number; fits: boolean };

/**
 * 实测内容宽度后按可用宽度缩放：放得下时保持 1，只有真正溢出时才缩小。
 * 相比按字符数估算，字号更准确，也不会让本来放得下的公式莫名其妙变小。
 * 缩到下限仍放不下时 fits 为 false，由调用方退化为横向滚动。
 */
export function useFitScale(
  frameRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[],
  minScale = 0.42
): FitScale {
  const [state, setState] = useState<FitScale>({ scale: 1, fits: true });

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return;
    const measure = () => {
      const frameWidth = frame.clientWidth;
      const contentWidth = content.scrollWidth;
      if (!frameWidth || !contentWidth) return;
      const needed = (frameWidth - 8) / contentWidth;
      const scale = Math.max(minScale, Math.min(1, needed));
      const fits = needed >= minScale;
      setState((current) => (current.scale === scale && current.fits === fits ? current : { scale, fits }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, deps);

  return state;
}
