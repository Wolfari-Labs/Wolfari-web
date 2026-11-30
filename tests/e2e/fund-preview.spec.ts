import { test, expect } from '@playwright/test';

const route = '/trips/11111111-1111-4111-8111-111111111111/fund';

for (const size of [
  { width: 1440, height: 800 },
  { width: 1366, height: 600 },
  { width: 1024, height: 600 },
  { width: 820, height: 600 },
  { width: 768, height: 600 },
  { width: 402, height: 874 },
  { width: 320, height: 600 },
]) {
  test(`Fund preview ${size.width}x${size.height}`, async ({ page }, info) => {
    await page.setViewportSize(size);
    const api: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
    });
    await page.goto(route);
    await expect(page.locator('[data-region="trip-hero"]')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).toHaveCount(0);
    await expect(page.getByText('9.000.000đ', { exact: true })).toBeVisible();
    await expect(page.getByText('500.000đ', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trạng thái đóng quỹ' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    if (size.width === 1440) {
      const hero = page.getByRole('region', { name: 'Thông tin chuyến đi' });
      const box = (await hero.boundingBox())!;
      // Web v2 W/Trip header 937:7647 at the content origin.
      expect(Math.abs(box.x - 312)).toBeLessThanOrEqual(4);
      expect(Math.abs(box.y - 112)).toBeLessThanOrEqual(4);
      expect(Math.abs(box.width - 1104)).toBeLessThanOrEqual(4);
      expect(Math.abs(box.height - 84)).toBeLessThanOrEqual(4);
    }
    const transactions = page.locator('[data-finance-transactions]');
    await expect(page.getByRole('region', { name: 'Trạng thái quỹ' })).toHaveCount(0);
    const settings = transactions.getByRole('button', { name: 'Cài đặt quỹ', exact: true });
    await expect(settings).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if (size.width === 1440 || size.width === 402) {
      await page.screenshot({ path: info.outputPath('fund-overview.png') });
    }
    if (size.width === 1440) {
      const filter = (await transactions
        .getByRole('combobox', { name: 'Thành viên' })
        .boundingBox())!;
      expect(filter.width).toBeLessThanOrEqual(170);
    }
    await transactions.getByRole('tab', { name: /Đóng góp/ }).click();
    await expect(transactions.getByRole('tab', { name: /Đóng góp/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await transactions.getByRole('tab', { name: 'Chi tiêu' }).click();
    // A valid local draft confirms that nothing was sent or deducted.
    await expect(page.getByRole('heading', { name: 'Đề nghị chi từ quỹ' })).toHaveCount(0);
    await settings.click();
    const workspace = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm' });
    const sidebar = workspace.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
    await expect(sidebar.getByRole('button')).toHaveCount(9);
    await expect(sidebar.getByRole('button', { name: 'Thành viên & quyền' })).toHaveCount(0);
    if (size.width === 1440 || size.width === 402) {
      await workspace.screenshot({ path: info.outputPath('fund-settings.png') });
    }
    const expenses = sidebar.getByRole('button', { name: 'Khoản chi', exact: true });
    await expenses.click();
    await expect(expenses).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const create = workspace.getByRole('button', { name: 'Tạo đề nghị chi', exact: true });
    const search = workspace.getByRole('searchbox', { name: 'Tìm khoản chi', exact: true });
    await expect(search).toBeVisible();
    await create.click();
    await expect(search).toHaveCount(0);
    await workspace.getByRole('button', { name: 'Quay lại', exact: true }).click();
    await expect(create).toBeFocused();
    await create.click();
    await workspace.getByRole('combobox', { name: 'Hạng mục', exact: true }).click();
    await page.getByRole('option', { name: 'Ăn uống', exact: true }).click();
    await workspace.getByLabel('Số tiền (VND)').fill('120000');
    await workspace.getByRole('button', { name: 'Kiểm tra bản nháp' }).click();
    await expect(workspace.getByRole('button', { name: 'Bản nháp hợp lệ' })).toBeDisabled();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await workspace.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
    await expect(settings).toBeFocused();
    await page.screenshot({ path: info.outputPath('fund.png'), fullPage: true });
    expect(api).toEqual([]);
  });
}

test('Fund preview hides management sections for a trip member', async ({ page }) => {
  await page.goto('/trips/33333333-3333-4333-8333-333333333333/fund');
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm' });
  const navigation = settings.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
  await expect(navigation.getByRole('button')).toHaveText([
    'Thông tin chung',
    'Đợt đóng góp',
    'Khoản chi',
    'Ngoài quỹ',
    'Hoàn tiền',
    'Bàn giao Fund Holder',
    'Lịch sử thao tác',
  ]);
});

test('Fund preview states stay truthful and do not claim a ledger mutation', async ({ page }) => {
  await page.goto(route);
  await page.locator('[data-preview="fund"] summary').click();
  const scenario = page.locator('[data-preview="fund"] select');
  for (const [value, heading] of [
    ['empty', 'Chưa có nội dung'],
    ['error', 'Chưa thể tải nội dung'],
    ['forbidden', 'Bạn không có quyền truy cập'],
    ['not-found', 'Không tìm thấy nội dung'],
    ['conflict', 'Dữ liệu đã thay đổi'],
    ['unavailable', 'Chức năng chưa khả dụng'],
  ] as const) {
    await scenario.selectOption(value);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await scenario.selectOption('success');
  await expect(page.locator('[data-finance-transactions]')).toContainText('Quỹ đang mở');
  // Raw enums, preview notes and the removed disclaimer stay out of the page.
  const content = page.locator('[data-flow="fund-preview"] > :not([data-preview])');
  await expect(content.getByText(/TEST · |SANDBOX · |Closure:|MEMBER|Gateway command/)).toHaveCount(
    0,
  );
  await expect(page.getByText(/không giữ hoặc chuyển tiền thật/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Khoản chi', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo đề nghị chi', exact: true }).click();
  await page.getByRole('combobox', { name: 'Hạng mục', exact: true }).click();
  await page.getByRole('option', { name: 'Khách sạn', exact: true }).click();
  await page.getByLabel('Số tiền (VND)').fill('100000');
  await page.getByRole('button', { name: 'Kiểm tra bản nháp' }).click();
  await expect(page.getByRole('button', { name: 'Bản nháp hợp lệ' })).toBeDisabled();
  await page.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
  await page.locator('[data-preview="fund"] summary').click();
  await expect(page.getByText(/Khoản chưa ghi sổ/)).toHaveCount(0);
  await expect(page.getByText(/Chi ngoài quỹ \(/)).toHaveCount(0);
  await page.locator('[data-preview="fund"] summary').click();
  await scenario.selectOption('read-only');
  await expect(page.locator('[data-finance-transactions]')).toContainText('Quỹ đang mở');
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Khoản chi', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo đề nghị chi', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Kiểm tra bản nháp' })).toBeDisabled();
  await page.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
  await expect(page.locator('[data-finance-goal]')).toHaveCount(0);
  await scenario.selectOption('closed');
  await expect(page.locator('[data-finance-transactions]')).toContainText('Quỹ đã đóng');
  await expect(page.getByRole('region', { name: 'Trạng thái đóng quỹ' })).toHaveCount(0);
});

test('Fund preview transaction shell exposes Figma filters and ledger details', async ({
  page,
}) => {
  await page.goto(route);

  const transactions = page.locator('[data-finance-transactions]');
  await expect(transactions.getByText('Bộ lọc chỉ áp dụng cho các giao dịch đã tải.')).toHaveCount(
    0,
  );
  await expect(page.locator('[data-finance-goal]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cài đặt quỹ', exact: true })).toBeVisible();
  await expect(transactions.getByRole('tab')).toHaveCount(4);
  await expect(transactions.getByRole('combobox')).toHaveCount(1);
  await expect(transactions.getByRole('columnheader', { name: 'Thời gian' })).toBeVisible();
  await expect(transactions.getByRole('row')).toHaveCount(6);
  await transactions.getByRole('tab', { name: /Đóng góp/ }).click();
  await expect(transactions.getByRole('tab', { name: /Đóng góp/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(transactions.getByRole('row')).toHaveCount(2);
  await transactions
    .getByRole('button', { name: /Đóng góp/ })
    .first()
    .click();
  await expect(transactions.getByText('Số dư sau')).toBeVisible();
});

test('Fund ledger scrolls independently and settings open by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await page.goto(route);
  const transactions = page.locator('[data-finance-transactions]');
  await expect(transactions.getByRole('row')).toHaveCount(6);
  const ledgerScroll = transactions.locator('[data-finance-ledger-scroll]');
  const title = transactions.getByRole('heading', { name: 'Sổ giao dịch' });
  const column = transactions.getByRole('columnheader', { name: 'Thời gian' });
  const titleY = (await title.boundingBox())!.y;
  const scrollY = (await ledgerScroll.boundingBox())!.y;
  const scrollTop = await ledgerScroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop;
  });
  expect(scrollTop).toBeGreaterThan(0);
  expect((await title.boundingBox())!.y).toBeCloseTo(titleY, 0);
  const columnY = (await column.boundingBox())!.y;
  expect(columnY).toBeGreaterThanOrEqual(scrollY - 2);
  expect(columnY).toBeLessThanOrEqual(scrollY + 10);
  const toggle = page.getByRole('button', { name: 'Cài đặt quỹ', exact: true });
  await toggle.focus();
  await page.keyboard.press('Enter');
  const workspace = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm' });
  const sidebar = workspace.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
  const expenses = sidebar.getByRole('button', { name: 'Khoản chi', exact: true });
  await expenses.focus();
  await page.keyboard.press('Space');
  await expect(expenses).toHaveAttribute('aria-current', 'page');
  await expect(
    workspace.getByRole('searchbox', { name: 'Tìm khoản chi', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(workspace.getByRole('heading', { name: 'Khoản chi', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(workspace).toHaveCount(0);
  await expect(toggle).toBeFocused();
});
