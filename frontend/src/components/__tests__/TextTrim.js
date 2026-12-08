import '@testing-library/jest-dom';
import useResizeObserver from '@react-hook/resize-observer';
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import TextTrim from '../TextTrim';

jest.mock('@react-hook/resize-observer', () => jest.fn());

describe('TextTrim', () => {
  const originalGetComputedStyle = window.getComputedStyle;
  const mockGetComputedStyle = (element) => {
    const style = originalGetComputedStyle(element);
    style.setProperty('padding-left', '10px');
    style.setProperty('padding-right', '10px');
    return style;
  };

  beforeAll(() => {
    window.getComputedStyle = mockGetComputedStyle;
  });

  beforeEach(() => {
    // Reset all mocked offsetWidth values before each test
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get() {
        return 100;
      },
    });
  });

  afterAll(() => {
    window.getComputedStyle = originalGetComputedStyle;
    jest.clearAllMocks();
  });

  const renderTextTrim = (text) => {
    render(
      <div data-testid="text-trim-container">
        <TextTrim text={text} />
      </div>
    );
  };

  it('renders text without tooltip when text fits container', async () => {
    // Mock element widths to simulate text fitting in container
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get() {
        if (this.style.visibility === 'hidden') return 50;
        return 100;
      },
    });

    renderTextTrim('Short text');

    expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument();
    expect(
      screen.getByText('Short text', { selector: 'span[style*="display: block"]' })
    ).toBeVisible();
  });

  it('renders tooltip when text is truncated', async () => {
    // Mock element widths to simulate text overflow
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      if (this.style.visibility === 'hidden') return 150;
      if (this.className.includes('text-trim-tooltip')) return 50;
      return 100;
    });

    const longText =
      'This is a very long text that should definitely get truncated in the container';
    renderTextTrim(longText);

    expect(screen.getByTestId('tooltip')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveTextContent(longText);
  });

  it('handles empty text properly', () => {
    renderTextTrim('');
    // Look specifically for the visible text span
    expect(screen.getByText('', { selector: 'span[style*="display: block"]' })).toBeInTheDocument();
  });

  it('updates truncation on window resize', async () => {
    // Initially mock text as fitting
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      return this.style.visibility === 'hidden' ? 50 : 100;
    });

    renderTextTrim('Resizable text');

    expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument();

    // Mock text as overflowing after resize
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      if (this.style.visibility === 'hidden') return 150;
      if (this.className.includes('text-trim-tooltip')) return 50;
      return 100;
    });

    // Trigger resize event
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });

    expect(screen.getByTestId('tooltip')).toBeInTheDocument();
  });

  it('calculates available width correctly accounting for padding', () => {
    // Mock element widths including container with padding
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      if (this.style.visibility === 'hidden') return 150;
      if (this.className.includes('text-trim-tooltip')) return 50;
      return 120; // Container width including padding
    });

    const text = 'Text to test padding calculation';
    renderTextTrim(text);

    // With 10px padding on each side (from mockGetComputedStyle),
    // available width should be 100px (120px - 20px padding)
    expect(screen.getByTestId('tooltip')).toBeInTheDocument();
  });

  it('remeasures changed text after a tooltip has appeared, including empty text', () => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      if (this.style.visibility === 'hidden') {
        return this.textContent === 'Long text' ? 150 : 50;
      }
      return 100;
    });

    const { rerender } = render(<TextTrim text="Long text" />);
    expect(screen.getByRole('button', { name: /Long text/ })).toBeInTheDocument();

    rerender(<TextTrim text="Short" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Short', { selector: 'span' })).toBeVisible();

    rerender(<TextTrim text="Long text" />);
    expect(screen.getByRole('button', { name: /Long text/ })).toBeInTheDocument();
    rerender(<TextTrim text="" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('remeasures when the container changes width without a window resize', () => {
    let containerWidth = 100;
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function mock() {
      return this.style.visibility === 'hidden' ? 70 : containerWidth;
    });
    const { container } = render(<TextTrim text="Resizable text" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    containerWidth = 80;
    const observer = useResizeObserver.mock.calls
      .filter(([ref]) => ref.current === container.firstChild).at(-1)[1];
    act(() => observer());
    expect(screen.getByRole('button', { name: /Resizable text/ })).toBeInTheDocument();

    containerWidth = 100;
    act(() => observer());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('cleans up resize event listener on unmount', () => {
    const removeEventListenerSpy = jest.spyOn(window, 'removeEventListener');
    const { unmount } = render(<TextTrim text="Test cleanup" />);

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));
  });

  it('does not crash when refs are null at checkTruncation time', () => {
    expect(() => render(<TextTrim text="" />)).not.toThrow();
  });
});
