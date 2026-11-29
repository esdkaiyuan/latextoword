import { fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RichDocumentEditor from '../src/renderer/RichDocumentEditor';

describe('rich document formula node', () => {
  it('renders an imported Word formula with KaTeX and keeps surrounding text', async () => {
    const html = '<p>前<span data-formula-key="k1" data-latex="x^2">x^2</span>后</p>';
    const { container } = render(<RichDocumentEditor id="doc-1" html={html} readOnly={false} onChange={vi.fn()} />);

    await waitFor(() => expect(container.querySelector('.rich-formula .katex')).not.toBeNull());
    expect(container.textContent).toContain('前');
    expect(container.textContent).toContain('后');
  });

  it('edits the LaTeX on double click and reports the updated formula HTML', async () => {
    const onChange = vi.fn();
    const html = '<p><span data-formula-key="k1" data-latex="x^2">x^2</span></p>';
    const { container } = render(<RichDocumentEditor id="doc-2" html={html} readOnly={false} onChange={onChange} />);

    const formula = await waitFor(() => {
      const node = container.querySelector('.rich-formula');
      expect(node).not.toBeNull();
      return node as HTMLElement;
    });
    fireEvent.doubleClick(formula);

    const input = await waitFor(() => {
      const node = container.querySelector('input.rich-formula-input');
      expect(node).not.toBeNull();
      return node as HTMLInputElement;
    });
    expect(input.value).toBe('x^2');

    fireEvent.change(input, { target: { value: 'y^2' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(container.querySelector('input.rich-formula-input')).toBeNull());
    expect(container.querySelector('.rich-formula')?.getAttribute('data-latex')).toBe('y^2');
    const lastHtml = onChange.mock.calls.at(-1)?.[0] as string | undefined;
    expect(lastHtml).toContain('data-latex="y^2"');
  });
});
