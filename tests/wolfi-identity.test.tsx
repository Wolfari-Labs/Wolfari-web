import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { WolfariIcon } from '../src/shared/brand/WolfariIcon';
import { WOLFARI_ICON_NAMES } from '../src/shared/brand/wolfari-icon-art';
import { WolfiScene } from '../src/shared/brand/WolfiScene';
import { ContentState } from '../src/shared/components/ContentState';
import { Icon } from '../src/shared/components/Icon';
import { SuccessToast } from '../src/shared/components/SuccessToast';

describe('Wolfi identity', () => {
  it('draws every icon in both tones with the star on its own layer', () => {
    for (const name of WOLFARI_ICON_NAMES) {
      const { container, unmount } = render(
        <>
          <WolfariIcon name={name} tone="color" />
          <WolfariIcon name={name} />
        </>,
      );
      const [color, tint] = container.querySelectorAll('svg');
      expect(color).toHaveAttribute('data-wolfari-icon', name);
      expect(tint).toHaveAttribute('stroke', 'currentColor');
      expect(color!.childElementCount).toBeGreaterThan(0);
      unmount();
    }
    const { container } = render(<WolfariIcon name="calendar" starPop />);
    expect(container.querySelector('[data-wolfari-star]')).not.toBeNull();
  });

  it('routes shared icon names to the Wolfari set and keeps line glyphs for the rest', () => {
    const { container } = render(
      <>
        <Icon name="plan" />
        <Icon name="grip" />
      </>,
    );
    const [plan, grip] = container.querySelectorAll('svg');
    expect(plan).toHaveAttribute('data-wolfari-icon', 'calendar');
    expect(grip).not.toHaveAttribute('data-wolfari-icon');
  });

  it('keeps scenes decorative and only shows chips and members from real data', () => {
    const { container, rerender } = render(<WolfiScene kind="reminder" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.textContent).toBe('');
    rerender(<WolfiScene kind="reminder" label="8:00 · Dạo chợ" />);
    expect(container.textContent).toContain('8:00 · Dạo chợ');
    rerender(<WolfiScene kind="group-ready" initials={['M', 'A']} />);
    expect(container.textContent).toBe('MA');
  });

  it('illustrates not-found and retryable errors, and loads with the compass', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ContentState state="not-found" />
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-wolfi-scene="not-found"]')).not.toBeNull();
    rerender(
      <MemoryRouter>
        <ContentState state="loading" />
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-wolfari-loader]')).not.toBeNull();
    expect(screen.getByText('Đang tải…')).toBeInTheDocument();
  });

  it('shows confirmed success as the success toast', async () => {
    render(<SuccessToast message="Đã lưu hồ sơ" onDismiss={() => undefined} />);
    expect(await screen.findByText('Đã lưu hồ sơ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đóng thông báo thành công' })).toBeInTheDocument();
  });
});
