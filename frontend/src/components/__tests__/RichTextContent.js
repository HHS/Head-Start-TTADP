import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import RichTextContent from '../RichTextContent';

describe('RichTextContent', () => {
  it('renders plain text in a span', () => {
    const { container } = render(<RichTextContent value="Just text" ariaLabel="Notes" />);
    expect(container.querySelector('span')).toHaveTextContent('Just text');
    expect(container.querySelector('.ttahub-rich-text')).not.toBeInTheDocument();
  });

  it('keeps line breaks in plain text', () => {
    const value = 'Line one\nLine two\n\nLine three';
    const { container } = render(<RichTextContent value={value} />);
    const span = container.querySelector('span');
    expect(span.textContent).toBe(value);
    expect(span).toHaveClass('text-pre-wrap');
  });

  it('renders saved HTML with lists, labeled', () => {
    render(
      <RichTextContent
        value="<p>Intro</p><ul><li>One</li><ul><li>Nested</li></ul></ul><ol><li>First</li></ol>"
        ariaLabel="TTA provided"
      />
    );
    const content = screen.getByRole('group', { name: 'TTA provided' });
    expect(content).toHaveClass('ttahub-rich-text');
    expect(content.querySelectorAll('li')).toHaveLength(3);
    expect(content.querySelector('ol li')).toHaveTextContent('First');
  });

  it('keeps empty paragraphs used as blank lines', () => {
    render(<RichTextContent value="<p>Above</p><p></p><p>Below</p>" ariaLabel="Notes" />);
    expect(screen.getByLabelText('Notes').querySelectorAll('p')).toHaveLength(3);
  });

  it('strips markup outside the allowlist', () => {
    render(
      <RichTextContent
        value={'<p>Safe</p><script>alert(1)</script><img src="x" onerror="alert(1)" />'}
        ariaLabel="Notes"
      />
    );
    const content = screen.getByLabelText('Notes');
    expect(content).toHaveTextContent('Safe');
    expect(content.querySelector('script')).not.toBeInTheDocument();
    expect(content.querySelector('img')).not.toBeInTheDocument();
  });

  it('passes JSX through unchanged', () => {
    render(<RichTextContent value={<strong>Already rendered</strong>} />);
    expect(screen.getByText('Already rendered').tagName).toBe('STRONG');
  });

  it('adds a class name', () => {
    render(<RichTextContent value="<p>Hi</p>" ariaLabel="Notes" className="extra" />);
    expect(screen.getByLabelText('Notes')).toHaveClass('ttahub-rich-text', 'extra');
  });
});
