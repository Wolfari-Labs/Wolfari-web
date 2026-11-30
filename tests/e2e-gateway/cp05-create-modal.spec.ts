import AxeBuilder from '@axe-core/playwright';
import { expect, login, test } from './gateway-fixture';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T00:00:00Z'));
});

test('Gateway Create date pickers enforce the four-day range in both directions', async ({
  page,
  gateway,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/trips/new');

  const name = page.getByRole('textbox', { name: 'Tên chuyến đi' });
  const start = page.getByRole('textbox', { name: 'Ngày đi', exact: true });
  const end = page.getByRole('textbox', { name: 'Ngày về', exact: true });
  const startCalendar = page.getByRole('dialog', { name: 'Lịch khởi hành' });
  const endCalendar = page.getByRole('dialog', { name: 'Lịch kết thúc' });
  const create = page.getByRole('button', { name: 'Tạo chuyến đi', exact: true });
  const createCalls = () =>
    gateway.calls.filter((call) => call.method === 'POST' && call.path === '/api/v1/trips');

  await name.fill('Huế Gateway bốn ngày');
  await start.pressSequentially('10022028');
  await expect(start).toHaveValue('10/02/2028');

  await end.click();
  await expect(endCalendar).toBeVisible();
  await expect(endCalendar.getByRole('button', { name: '09/02/2028' })).toBeDisabled();
  await expect(endCalendar.getByRole('button', { name: '10/02/2028' })).toBeEnabled();
  await expect(endCalendar.getByRole('button', { name: '14/02/2028' })).toBeDisabled();
  await endCalendar.getByRole('button', { name: '13/02/2028' }).click();
  await expect(end).toHaveValue('13/02/2028');
  await expect(endCalendar).toBeHidden();

  await start.fill('');
  await start.click();
  await expect(startCalendar).toBeVisible();
  await expect(startCalendar.getByRole('button', { name: '09/02/2028' })).toBeDisabled();
  await expect(startCalendar.getByRole('button', { name: '13/02/2028' })).toBeEnabled();
  await expect(startCalendar.getByRole('button', { name: '14/02/2028' })).toBeDisabled();
  await startCalendar.getByRole('button', { name: '10/02/2028' }).click();
  await expect(start).toHaveValue('10/02/2028');

  await end.fill('31022028');
  await name.focus();
  await expect(end).toHaveAccessibleDescription(/Ngày không hợp lệ\./);
  await expect(page.getByText('Ngày không hợp lệ.', { exact: true })).toBeVisible();
  await end.fill('09022028');
  await name.focus();
  await expect(end).toHaveAccessibleDescription(/Ngày về không thể trước ngày đi\./);
  await end.fill('14022028');
  await create.click();
  await expect(end).toHaveAccessibleDescription(/Chuyến đi tối đa 4 ngày\./);
  expect(createCalls()).toHaveLength(0);

  await end.fill('13022028');
  await start.fill('14022028');
  await name.focus();
  await expect(start).toHaveAccessibleDescription(/Ngày đi không thể sau ngày về\./);
  await start.fill('10022028');

  await page.setViewportSize({ width: 402, height: 874 });
  await end.press('ArrowDown');
  await expect(endCalendar).toBeInViewport();
  await expect(endCalendar.getByRole('button', { name: '13/02/2028' })).toBeFocused();
  const scan = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(scan.violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(endCalendar).toBeHidden();
  await expect(end).toBeFocused();

  await page.setViewportSize({ width: 1440, height: 900 });
  await create.click();
  await expect(page.getByRole('dialog', { name: 'Chuyến đi đã sẵn sàng' })).toBeVisible();
  expect(createCalls()).toHaveLength(1);
  expect(createCalls()[0]?.body).toMatchObject({
    start_at: '2028-02-09T17:00:00.000Z',
    end_at: '2028-02-13T17:00:00.000Z',
  });
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 402, height: 874 },
]) {
  test(`CP05 Gateway Create success dialog focus and accessibility ${viewport.width}`, async ({
    page,
    gateway,
  }) => {
    await page.setViewportSize(viewport);
    await login(page);
    await page.goto('/trips/new');

    const name = page.getByRole('textbox', { name: 'Tên chuyến đi' });
    const create = page.getByRole('button', { name: 'Tạo chuyến đi', exact: true });
    const showBasicFields = async () => {
      if (viewport.width === 402) {
        await page.getByRole('button', { name: /Thông tin cơ bản/ }).click();
      }
    };
    const fillAndCreate = async (tripName: string) => {
      await name.fill(tripName);
      await page.getByLabel('Ngày đi').fill('10/12/2026');
      await page.getByLabel('Ngày về').fill('12/12/2026');
      await expect(page.getByLabel('Ngày đi')).toHaveValue('10/12/2026');
      await expect(page.getByLabel('Ngày về')).toHaveValue('12/12/2026');
      if (viewport.width === 402) {
        await page.getByRole('button', { name: /^Tiếp tục/ }).click();
      }
      await create.click();
      const dialog = page.getByRole('dialog', { name: 'Chuyến đi đã sẵn sàng' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('link', { name: /Mở chuyến đi/ })).toBeFocused();
      return dialog;
    };
    const createCalls = () =>
      gateway.calls.filter((call) => call.method === 'POST' && call.path === '/api/v1/trips');

    const dialog = await fillAndCreate('Huế Gateway modal');
    expect(createCalls()).toHaveLength(1);

    const scan = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(scan.violations, `Create success dialog ${viewport.width}px`).toEqual([]);

    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);

    await dialog.getByRole('button', { name: 'Đóng thông báo' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(create).toBeFocused();
    await showBasicFields();
    await expect(name).toHaveValue('');
    await expect(page.getByLabel('Ngày đi')).toHaveValue('');
    await expect(page.getByLabel('Ngày về')).toHaveValue('');
    expect(createCalls()).toHaveLength(1);

    const nextDialog = await fillAndCreate('Hội An Gateway modal');
    expect(createCalls()).toHaveLength(2);
    await page.keyboard.press('Escape');
    await expect(nextDialog).not.toBeVisible();
    await expect(create).toBeFocused();
    await showBasicFields();
    await expect(name).toHaveValue('');
    expect(createCalls()).toHaveLength(2);
  });
}
