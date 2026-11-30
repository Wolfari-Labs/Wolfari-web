import { test, expect, login } from './gateway-fixture';
import AxeBuilder from '@axe-core/playwright';

const tripId = '11111111-1111-4111-8111-111111111111';
const fundId = '77777777-1111-4111-8111-111111111111';

test('HTTP mock: fund settings hide management sections for a trip member', async ({
  page,
  gateway,
}) => {
  const memberTripId = '33333333-3333-4333-8333-333333333333';
  const otherHolder = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let holder = otherHolder;
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: { correlation_id: 'mock-only' } } });
    if (path === `/api/v1/trips/${memberTripId}/fund`) {
      return respond({
        id: fundId,
        trip_id: memberTripId,
        holder_user_id: holder,
        currency: 'VND',
        budget_amount: null,
        current_balance: '0',
        reserved_refund: '0',
        available_balance: '0',
        status: 'OPEN',
        finance_version: 1,
        closed_at: null,
      });
    }
    if (path === `/api/v1/funds/${fundId}/destinations`) return respond([]);
    if (path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({ items: [], next_cursor: null });
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${memberTripId}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm', exact: true });
  const navigation = settings.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
  const receivingShortcut = settings.getByRole('button', { name: 'Xem thông tin nhận tiền' });
  const managementSectionIds = ['receiving', 'closure'];
  await expect(navigation.getByRole('button', { name: 'Đợt đóng góp' })).toBeVisible();
  await expect(navigation.getByRole('button', { name: 'Hoàn tiền', exact: true })).toBeVisible();
  await expect(
    navigation.getByRole('button', { name: 'Bàn giao Fund Holder', exact: true }),
  ).toBeVisible();
  for (const section of managementSectionIds) {
    await expect(navigation.locator(`#fund-settings-${section}-toggle`)).toHaveCount(0);
  }
  await expect(receivingShortcut).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Đợt đóng góp' }).click();
  await expect(settings.getByText('Thành viên', { exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Thành viên', exact: true })).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Thông tin chung' }).click();

  holder = gateway.profile.id;
  const reload = settings.getByRole('button', { name: 'Tải lại quỹ' });
  await reload.click();
  for (const section of managementSectionIds) {
    await expect(navigation.locator(`#fund-settings-${section}-toggle`)).toBeVisible();
  }
  await receivingShortcut.click();
  await expect(settings.getByRole('heading', { name: 'Thông tin nhận tiền' })).toBeVisible();

  holder = otherHolder;
  await reload.click();
  await expect(settings.getByRole('heading', { name: 'Thông tin chung' })).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Thông tin nhận tiền' })).toHaveCount(0);
});

test('HTTP mock: Finance 202 survives reload, NEEDS_REVIEW blocks replacement; pagination does not manufacture balance', async ({
  page,
  gateway,
}) => {
  let key = '',
    writes = 0,
    review = false,
    fundReadFails = false;
  const pages: string[] = [];
  const fund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: gateway.profile.id,
    currency: 'VND',
    budget_amount: null,
    current_balance: '9007199254740993',
    reserved_refund: '0',
    available_balance: '9007199254740993',
    status: 'OPEN',
    finance_version: 3,
    closed_at: null,
  };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    const respond = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data, meta: { correlation_id: 'mock-only' } } });
    if (path === `/api/v1/trips/${tripId}/fund`) {
      if (fundReadFails)
        return route.fulfill({
          status: 503,
          json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Fund read unavailable' } },
        });
      return respond(fund);
    }
    if (path === `/api/v1/funds/${fundId}/budget`) {
      writes++;
      key = route.request().headers()['idempotency-key']!;
      expect(route.request().postDataJSON()).toEqual({
        budget_amount: '1000000',
        expected_finance_version: 3,
      });
      return respond({ operation_id: key, trip_id: tripId, state: 'PENDING_RECOVERY' }, 202);
    }
    if (path === `/api/v1/operations/${key}`)
      return respond({
        operation_id: key,
        trip_id: tripId,
        state: review ? 'NEEDS_REVIEW' : 'PENDING_RECOVERY',
      });
    if (path === `/api/v1/funds/${fundId}/destinations`) return respond([]);
    if (path === `/api/v1/funds/${fundId}/transactions`) {
      const cursor = url.searchParams.get('cursor');
      pages.push(cursor ?? 'first');
      return respond({
        items: [
          {
            id: cursor
              ? '88888888-2222-4222-8222-222222222222'
              : '88888888-1111-4111-8111-111111111111',
            fund_id: fundId,
            sequence: cursor ? '9007199254740993' : '9007199254740992',
            direction: 'IN',
            transaction_type: 'CONTRIBUTION',
            amount: '1',
            balance_after: '9007199254740993',
            contribution_id: null,
            expense_id: null,
            refund_id: null,
            reversal_of_id: null,
            actor_user_id: gateway.profile.id,
            reason: null,
            created_at: '2026-10-28T00:00:00Z',
          },
        ],
        next_cursor: cursor ? null : 'page_2',
      });
    }
    if (path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({ items: [], next_cursor: null });
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${tripId}/fund`);
  await expect(page.locator('[data-finance-transactions]')).toContainText('Quỹ đang mở');
  await expect(page.getByRole('region', { name: 'Tổng quan quỹ' })).toContainText(
    '9.007.199.254.740.993 ₫',
  );
  await page.screenshot({ path: test.info().outputPath('fund-populated.png'), fullPage: true });
  await page.setViewportSize({ width: 320, height: 600 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('[data-finance-filter-note]')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Các giao dịch quỹ nhóm' })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
  await expect(page.locator('[data-region="trip-hero"]')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Thao tác chi tiết Finance' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tải thêm giao dịch' }).click();
  await expect(page.getByRole('region', { name: 'Lịch sử quỹ' }).getByRole('row')).toHaveCount(3);
  expect(pages).toContain('page_2');
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm', exact: true });
  const navigation = settings.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(
    navigation.getByRole('button', { name: 'Thông tin chung', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(navigation.getByRole('button', { name: 'Thành viên & quyền' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const generalFields = settings.locator('dl > div');
  await expect(generalFields.locator('dt')).toHaveText([
    'Tên quỹ',
    'Ngân sách mục tiêu',
    'Trạng thái quỹ',
    'Người giữ quỹ',
  ]);
  const rows = await generalFields.evaluateAll((fields) =>
    fields.map((field) => ({
      top: field.getBoundingClientRect().top,
      bottom: field.getBoundingClientRect().bottom,
      width: field.getBoundingClientRect().width,
      labelBottom: field.querySelector('dt')!.getBoundingClientRect().bottom,
      valueTop: field.querySelector('dd')!.getBoundingClientRect().top,
      valueWidth: field.querySelector('dd')!.getBoundingClientRect().width,
    })),
  );
  for (const [index, row] of rows.entries()) {
    expect(row.valueTop).toBeGreaterThan(row.labelBottom);
    expect(row.valueWidth / row.width).toBeCloseTo(0.6, 2);
    const previous = rows[index - 1];
    if (previous) expect(row.top).toBeGreaterThanOrEqual(previous.bottom);
  }
  await page.screenshot({ path: test.info().outputPath('fund-general-boxes-desktop.png') });
  for (const width of [402, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(() => settings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`fund-general-boxes-${width}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await settings.getByRole('button', { name: 'Thông tin nhận tiền', exact: true }).click();
  const receiving = settings.getByRole('region', { name: 'Đích nhận', exact: true });
  await expect(receiving.getByText('Chưa có tài khoản nhận.')).toBeVisible();
  const addDestination = settings.getByRole('button', { name: 'Thêm tài khoản nhận', exact: true });
  await expect(
    navigation.getByRole('button', { name: 'Thông tin nhận tiền', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: test.info().outputPath('fund-receiving-spacing.png') });
  await addDestination.click();
  await expect(settings.getByLabel('Ngân hàng', { exact: true })).toBeVisible();
  await expect(settings.getByLabel('Tìm ngân hàng')).toHaveCount(0);
  await expect(receiving.getByText('Chưa có tài khoản nhận.')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  for (const width of [402, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(() => settings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect
      .poll(() => settings.getByRole('form').evaluate((el) => el.scrollWidth <= el.clientWidth))
      .toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await settings.getByLabel('Tên chủ tài khoản').fill('Tên thử nghiệm');
  await settings.getByRole('button', { name: 'Quay lại', exact: true }).click();
  const discard = page.getByRole('alertdialog', { name: 'Thoát và bỏ bản nháp?' });
  await expect(discard).toBeVisible();
  await expect(page.getByRole('dialog', { includeHidden: true })).toHaveCount(1);
  await expect(discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(discard).toHaveCount(0);
  await expect(settings.getByLabel('Tên chủ tài khoản')).toHaveValue('Tên thử nghiệm');
  await settings.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await discard.getByRole('button', { name: 'Bỏ bản nháp và thoát' }).click();
  await expect(addDestination).toBeFocused();
  await settings.getByRole('button', { name: 'Đợt đóng góp', exact: true }).click();
  await expect(
    settings.getByRole('button', { name: 'Tạo đợt đóng góp', exact: true }),
  ).toBeDisabled();
  await expect(settings.getByText('Chưa có khoản đóng góp.', { exact: true })).toBeVisible();
  await expect(settings.getByRole('region', { name: 'Đợt thu', exact: true })).toBeVisible();
  await expect(
    settings.getByRole('region', { name: 'Các khoản đóng góp', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('fund-contributions-spacing.png') });
  await settings.getByRole('button', { name: 'Thông tin chung', exact: true }).click();
  const budgetButton = settings.getByRole('button', { name: 'Sửa ngân sách', exact: true });
  await budgetButton.click();
  await expect(page.getByRole('heading', { name: 'Sửa ngân sách', exact: true })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('fund-budget-inline-desktop.png') });
  await page.getByRole('button', { name: 'Đóng biểu mẫu', exact: true }).click();
  await expect(budgetButton).toBeFocused();
  await budgetButton.click();
  await settings.getByRole('button', { name: 'Đóng cài đặt quỹ', exact: true }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cài đặt quỹ', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await budgetButton.click();
  await page.getByLabel('Ngân sách (VND)').fill('1000000');
  await settings.getByRole('button', { name: 'Thông tin nhận tiền', exact: true }).click();
  await expect(discard).toBeVisible();
  for (const width of [402, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await expect.poll(() => discard.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  const discardScan = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(discardScan.violations).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('fund-discard-confirmation.png') });
  await discard.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page.getByRole('heading', { name: 'Sửa ngân sách', exact: true })).toBeFocused();
  await expect(page.getByLabel('Ngân sách (VND)')).toHaveValue('1000000');
  await expect(page.getByLabel('Ngân hàng', { exact: true })).toHaveCount(0);
  await settings.getByRole('button', { name: 'Thông tin nhận tiền', exact: true }).click();
  await discard.getByRole('button', { name: 'Bỏ bản nháp và thoát' }).click();
  await expect(
    settings.getByRole('heading', { name: 'Thông tin nhận tiền', exact: true }),
  ).toBeFocused();
  await expect(page.getByRole('form')).toHaveCount(0);
  expect(writes).toBe(0);
  await settings.getByRole('button', { name: 'Thông tin chung', exact: true }).click();
  await budgetButton.click();
  await page.getByLabel('Ngân sách (VND)').fill('500000');
  await settings.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
  await discard.getByRole('button', { name: 'Bỏ bản nháp và thoát' }).click();
  await expect(page.getByRole('dialog', { includeHidden: true })).toHaveCount(0);
  await expect(discard).toHaveCount(0);
  const reopenSettings = page.getByRole('button', { name: 'Cài đặt quỹ', exact: true });
  await expect(reopenSettings).toBeFocused();
  await reopenSettings.click();
  await budgetButton.click();
  await expect(page.getByLabel('Ngân sách (VND)')).toHaveValue('');
  await page.getByLabel('Ngân sách (VND)').fill('1000000');
  // A visible form must also retain its draft through read failure and recovery.
  fundReadFails = true;
  await settings.getByRole('button', { name: 'Tải lại quỹ' }).click();
  await expect(page.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toBeVisible();
  await expect(page.getByLabel('Ngân sách (VND)')).toHaveValue('1000000');
  expect(writes).toBe(0);
  fundReadFails = false;
  await settings.getByRole('button', { name: 'Tải lại quỹ' }).click();
  await expect(settings.getByRole('definition').filter({ hasText: 'Đang mở' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toHaveCount(0);
  await expect(page.getByLabel('Ngân sách (VND)')).toHaveValue('1000000');
  expect(writes).toBe(0);
  await page.getByRole('button', { name: 'Xác nhận · Sửa ngân sách', exact: true }).click();
  await expect(settings.getByRole('form', { name: 'Sửa ngân sách', exact: true })).toHaveCount(0);
  await expect(settings.getByText(/Đang chờ kết nối phục hồi/)).toHaveCount(0);
  await expect(page.getByText(/Đã hoàn tất thao tác/)).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await expect(
    settings.getByRole('button', {
      name: 'Sửa ngân sách',
      exact: true,
    }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
  review = true;
  await expect(page.getByRole('button', { name: 'Kiểm tra lại kết quả' })).toHaveCount(0);
  await expect(page.getByText(/Thao tác cần đối soát/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi lại đúng yêu cầu' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Đã đọc kết quả' })).toHaveCount(0);
  expect(writes).toBe(1);
  await page.setViewportSize({ width: 402, height: 874 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  for (const width of [1440, 1366, 1024, 820, 768, 402, 320]) {
    await page.setViewportSize({ width, height: 874 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await expect.poll(() => settings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('fund-settings-' + width + '.png') });
  }
  const settingsScan = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(settingsScan.violations).toEqual([]);
  await page.getByRole('button', { name: 'Đóng cài đặt quỹ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cài đặt quỹ', exact: true })).toBeFocused();
});

test('HTTP mock: a not-enabled Fund opens a setup dialog and retains its draft', async ({
  page,
  gateway,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await login(page);
  expect(gateway.authenticated).toBe(true);
  await page.goto(`/trips/${tripId}/fund`);
  const setupHeading = page.getByRole('heading', { name: 'Chuyến đi chưa bật quỹ' });
  const setupButton = page.getByRole('button', { name: 'Bật quỹ', exact: true });
  await expect(setupHeading).toBeVisible();
  await expect(setupButton).toBeEnabled();
  await setupButton.click();
  const settings = page.getByRole('dialog', { name: 'Thiết lập bật quỹ', exact: true });
  const form = settings.getByRole('form', { name: 'Bật quỹ', exact: true });
  const heading = settings.getByRole('heading', { name: 'Bật quỹ', exact: true });
  await expect(settings).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(form).toBeVisible();
  await expect(settings.getByLabel('Người giữ quỹ (Holder)')).toBeVisible();
  const holder = settings.getByRole('combobox', { name: 'Người giữ quỹ (Holder)' });
  await holder.focus();
  await holder.press('Enter');
  await expect(page.getByRole('listbox', { name: 'Người giữ quỹ (Holder)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(holder).toBeFocused();
  await expect(settings.getByLabel('Ngân sách (VND)')).toBeVisible();
  await expect(settings.getByLabel('Ngân hàng', { exact: true })).toBeVisible();
  await expect(settings.getByLabel('Số tài khoản')).toBeVisible();
  await expect(settings.getByLabel('Tên chủ tài khoản')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('complementary', { name: 'Ngữ cảnh thao tác quỹ' })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('fund-setup-desktop.png'), fullPage: true });

  await settings.getByRole('button', { name: 'Đóng biểu mẫu', exact: true }).click();
  await expect(settings).not.toBeVisible();
  await expect(setupButton).toBeFocused();
  await setupButton.click();
  await settings.getByLabel('Ngân sách (VND)').fill('2500000');
  await settings.getByRole('combobox', { name: 'Ngân hàng', exact: true }).click();
  await page.getByRole('option', { name: /Vietcombank/ }).click();
  gateway.failures.set(`GET /api/v1/trips/${tripId}/fund`, 503);
  await page
    .getByRole('button', { name: 'Tải lại quỹ', includeHidden: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
    });
  await expect(
    page.getByRole('heading', { name: 'Chưa thể tải nội dung', includeHidden: true }),
  ).toBeVisible();
  await expect(heading).toBeVisible();
  await expect(settings.getByLabel('Ngân sách (VND)')).toHaveValue('2500000');
  await expect(settings.getByLabel('Ngân hàng', { exact: true })).toContainText('Vietcombank');

  for (const width of [402, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    const bounds = await settings.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`fund-setup-${width}.png`),
      fullPage: true,
    });
  }

  await settings.getByRole('button', { name: 'Đóng biểu mẫu', exact: true }).click();
  const discard = page.getByRole('alertdialog', { name: 'Thoát và bỏ bản nháp?' });
  await expect(discard).toBeVisible();
  await expect(page.getByRole('dialog', { includeHidden: true })).toHaveCount(1);
  await discard.getByRole('button', { name: 'Bỏ bản nháp và thoát' }).click();
  // A failed read removed the trigger; focus returns to the recovery control.
  await expect(page.getByRole('button', { name: 'Tải lại quỹ' })).toBeFocused();
});
