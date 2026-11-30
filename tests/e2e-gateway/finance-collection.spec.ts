import { expect, login, test } from './gateway-fixture';
import { openFinanceRowActions } from '../helpers/finance-row-actions';

const tripId = '11111111-1111-4111-8111-111111111111';
const fundId = '77777777-1111-4111-8111-111111111111';
const fundPath = `/api/v1/funds/${fundId}`;
const destinationId = '88888888-1111-4111-8111-111111111111';
const requestId = '99999999-1111-4111-8111-111111111111';
const createdAt = '2026-11-30T03:00:00Z';
const pastDeadlineMessage = 'Hạn thu đã qua. Chọn thời điểm trong tương lai hoặc để trống.';

test('Owner can follow the receiving prerequisite and create a collection after Holder consent', async ({
  page,
  gateway,
}) => {
  const ownerId = gateway.profile.id;
  const fund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: ownerId,
    currency: 'VND',
    budget_amount: null,
    current_balance: '0',
    reserved_refund: '0',
    available_balance: '0',
    status: 'OPEN',
    finance_version: 1,
    closed_at: null,
  };
  const destination = {
    id: destinationId,
    fund_id: fundId,
    destination_type: 'VIETQR',
    is_default: true,
    active: true,
    version: 1,
    confirmed_by_holder_at: null as string | null,
    bank_code: 'VCB',
    account_number: '123456789',
    account_name: 'TEST',
  };
  const round = {
    id: requestId,
    fund_id: fundId,
    title: 'Tiền xe',
    status: 'OPEN',
    version: 1,
    finance_version: 3,
    created_by_user_id: ownerId,
    created_at: createdAt,
    due_at: null,
    note: '',
    amount_per_member: null,
    closed_at: null,
    contributions: [
      {
        id: '99999999-2222-4222-8222-222222222222',
        fund_id: fundId,
        request_id: requestId,
        member_user_id: ownerId,
        amount: '200000',
        status: 'PENDING',
        self_contribution: true,
        version: 1,
        finance_version: 3,
        member_reported_at: null,
        confirmed_at: null,
        confirmed_by_user_id: null,
        waived_reason: null,
        cancelled_reason: null,
        rejected_reason: null,
      },
    ],
  };
  let created = false;
  let requestCount = 0;
  let destinationWrites = 0;
  await page.route('**/api/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const respond = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data, meta: { correlation_id: 'mock-collection' } } });
    if (pathname === `/api/v1/trips/${tripId}/fund`) return respond(fund);
    if (pathname === '/api/v1/finance/banks')
      return respond({
        items: [{ code: 'VCB', bin: '970436', name: 'Vietcombank', short_name: 'VCB' }],
      });
    if (pathname === `${fundPath}/destinations`) {
      if (route.request().method() === 'POST') destinationWrites++;
      return respond([destination]);
    }
    if (pathname === `${fundPath}/destinations/${destinationId}/confirm`) {
      expect(route.request().postDataJSON()).toEqual({
        expected_finance_version: 1,
        expected_version: 1,
      });
      destination.confirmed_by_holder_at = createdAt;
      destination.version++;
      fund.finance_version++;
      return respond(destination);
    }
    if (pathname === `${fundPath}/contribution-requests`) {
      if (route.request().method() === 'POST') {
        requestCount++;
        expect(route.request().postDataJSON()).toEqual({
          expected_finance_version: 2,
          title: round.title,
          note: '',
          ...(requestCount === 2 ? { due_at: '2099-01-01T06:38:00.000Z' } : {}),
          contributions: [
            { member_user_id: ownerId, amount: '200000', destination_id: destinationId },
          ],
        });
        if (requestCount === 1)
          return route.fulfill({
            status: 400,
            json: {
              error: {
                code: 'VALIDATION_FAILED',
                message: 'Internal rejected data',
                retryable: false,
              },
              meta: { correlation_id: 'mock-collection-invalid' },
            },
          });
        if (requestCount === 2)
          return route.fulfill({
            status: 400,
            json: {
              error: {
                code: 'VALIDATION_FAILED',
                message: 'Internal deadline validation',
                details: { reason: 'CONTRIBUTION_DUE_AT_PAST' },
                retryable: false,
              },
              meta: { correlation_id: 'mock-collection-deadline' },
            },
          });
        created = true;
        fund.finance_version++;
        return respond(round, 201);
      }
      return respond({ items: created ? [round] : [], next_cursor: null });
    }
    if (pathname.startsWith(`${fundPath}/`)) return respond({ items: [], next_cursor: null });
    return route.fallback();
  });

  await login(page);
  await page.goto(`/trips/${tripId}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm', exact: true });
  const create = settings.getByRole('button', { name: 'Tạo đợt đóng góp', exact: true });
  const contributions = settings.getByRole('button', { name: 'Đợt đóng góp', exact: true });
  await contributions.click();
  const heading = settings.getByRole('heading', { name: 'Đợt đóng góp', exact: true });
  const roleLabel = settings.getByText('Người giữ quỹ', { exact: true });
  await expect(roleLabel).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Thành viên', exact: true })).toHaveCount(0);
  await expect(create).toBeDisabled();
  expect((await heading.boundingBox())!.y).toBeCloseTo((await create.boundingBox())!.y, 0);
  expect((await roleLabel.boundingBox())!.y).toBeCloseTo((await create.boundingBox())!.y, 0);
  await expect(
    settings.getByText('Người giữ quỹ cần xác nhận tài khoản nhận trước khi tạo đợt thu.'),
  ).toBeVisible();
  await settings.getByRole('button', { name: 'Mở thông tin nhận tiền' }).click();
  const receiving = settings.getByRole('region', { name: 'Đích nhận', exact: true });
  await expect(receiving.locator('dt')).toHaveText(['Ngân hàng', 'Chủ tài khoản', 'Số tài khoản']);
  await expect(receiving.locator('dd')).toHaveText([
    destination.bank_code,
    destination.account_name,
    destination.account_number,
  ]);
  await settings.screenshot({ path: test.info().outputPath('receiving-fields.png') });
  await settings.getByRole('button', { name: 'Thêm tài khoản nhận', exact: true }).click();
  const addDestination = settings.getByRole('form', { name: 'Thêm tài khoản nhận', exact: true });
  await expect(receiving.locator('details')).toHaveCount(0);
  await expect(addDestination.getByLabel('Tìm ngân hàng')).toHaveCount(0);
  const bank = addDestination.getByRole('combobox', { name: 'Ngân hàng', exact: true });
  await bank.click();
  await page.getByRole('option', { name: 'VCB — Vietcombank', exact: true }).click();
  await addDestination.getByRole('button', { name: 'Nhập mã thủ công', exact: true }).click();
  await expect(addDestination.getByLabel('Mã ngân hàng VietQR')).toHaveValue('VCB');
  await addDestination.getByLabel('Số tài khoản').fill('12345678901234567890');
  await addDestination.getByLabel('Tên chủ tài khoản').fill('TEST');
  await addDestination
    .getByRole('button', { name: 'Xác nhận · Thêm tài khoản nhận', exact: true })
    .click();
  await expect(
    addDestination.getByText(
      'Số tài khoản phải gồm 1–19 chữ cái hoặc chữ số, không tính khoảng trắng.',
    ),
  ).toBeVisible();
  expect(destinationWrites).toBe(0);
  await settings.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Thoát và bỏ bản nháp?' })
    .getByRole('button', { name: 'Bỏ bản nháp và thoát', exact: true })
    .click();
  await expect(
    receiving.getByRole('button', { name: 'Xác nhận đích nhận', exact: true }),
  ).toHaveCount(0);
  await openFinanceRowActions(receiving, /^Thao tác tài khoản nhận /);
  await receiving.getByRole('button', { name: 'Xác nhận đích nhận', exact: true }).click();
  await settings
    .getByRole('button', { name: 'Xác nhận · Xác nhận đích nhận', exact: true })
    .click();
  await expect(settings.getByRole('form', { name: 'Xác nhận đích nhận', exact: true })).toHaveCount(
    0,
  );
  await expect(receiving.getByText('Người giữ quỹ đã xác nhận', { exact: true })).toHaveCount(0);

  await contributions.click();
  await create.click();
  const form = settings.getByRole('form', { name: 'Tạo đợt thu', exact: true });
  const search = settings.getByRole('searchbox', { name: 'Tìm đợt đóng góp' });
  await expect(search).toHaveCount(0);
  await settings.getByRole('button', { name: 'Quay lại', exact: true }).click();
  await expect(search).toBeVisible();
  await expect(create).toBeFocused();
  await create.click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const submit = form.getByRole('button', { name: 'Xác nhận · Tạo đợt thu', exact: true });
  const title = form.getByLabel('Tên đợt thu');
  const due = form.getByLabel('Hạn thu (Asia/Ho_Chi_Minh)');
  const amount = form.getByLabel('Khoản đóng · Trang Gateway');
  const selectedDestination = form.getByRole('combobox', {
    name: 'Đích nhận đã xác nhận',
    exact: true,
  });
  const destinationLabel = `${destination.account_name} · ${destination.bank_code} · ${destination.account_number}`;
  await expect(selectedDestination).toHaveText(destinationLabel);
  await submit.click();
  await expect(form.getByText('Nhập tên đợt thu.', { exact: true })).toBeVisible();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  expect(requestCount).toBe(0);

  await title.fill(round.title);
  await submit.click();
  await expect(form.getByText('Nhập số tiền cho ít nhất một thành viên.')).toBeVisible();
  expect(requestCount).toBe(0);

  await amount.fill('0');
  await submit.click();
  await expect(form.getByText(/^Nhập số tiền nguyên VND lớn hơn 0/)).toBeVisible();
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  expect(requestCount).toBe(0);

  await amount.fill('200000');
  await due.fill('2020-01-01T13:38');
  await submit.click();
  await expect(form.getByText(pastDeadlineMessage, { exact: true })).toBeVisible();
  await expect(due).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveValue(round.title);
  await expect(amount).toHaveValue('200000');
  expect(requestCount).toBe(0);

  await due.fill('');
  await submit.click();
  await expect(
    form.getByText('Thông tin gửi lên chưa hợp lệ. Kiểm tra các trường trong biểu mẫu.'),
  ).toBeVisible();
  await expect(title).toHaveValue(round.title);
  await expect(settings.getByText('Internal rejected data')).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await expect(
    settings.getByRole('heading', { name: 'Thông tin chung', exact: true }),
  ).toBeVisible();
  await expect(settings.getByRole('region', { name: 'Sự cố thao tác' })).toHaveCount(0);
  await contributions.click();
  await create.click();
  await expect(title).toHaveValue('');
  await expect(form.getByRole('region', { name: 'Sự cố thao tác' })).toHaveCount(0);
  await expect(selectedDestination).toHaveText(destinationLabel);
  await title.fill(round.title);
  await amount.fill('200000');
  await due.fill('2099-01-01T13:38');
  await submit.click();
  await expect(form.getByText(pastDeadlineMessage, { exact: true })).toBeVisible();
  await expect(title).toHaveValue(round.title);
  await expect(amount).toHaveValue('200000');
  await expect(form.getByText('Internal deadline validation')).toHaveCount(0);
  expect(requestCount).toBe(2);

  await due.fill('');
  await submit.click();
  await expect(form).toHaveCount(0);
  expect(requestCount).toBe(3);
  await expect(settings.getByRole('region', { name: 'Đợt thu', exact: true })).toContainText(
    'Tiền xe',
  );
  const roundDetails = settings.locator('details').filter({ hasText: round.title });
  await expect(roundDetails).toHaveAttribute('open', '');
  await roundDetails.locator('summary').click();
  await expect(roundDetails).not.toHaveAttribute('open', '');
  await roundDetails.locator('summary').click();
  await search.fill('không tồn tại');
  await expect(roundDetails).toHaveCount(0);
  await search.clear();
  await expect(roundDetails).toBeVisible();
  const roundActions = settings.getByRole('button', {
    name: 'Thao tác đợt đóng góp ' + round.title,
  });
  const editRound = settings.getByRole('button', { name: 'Sửa đợt thu', exact: true });
  await expect(editRound).toHaveCount(0);
  await roundActions.click();
  await expect(editRound).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(roundActions).toBeFocused();
  await expect(editRound).toHaveCount(0);
  const memberActions = settings.getByRole('button', {
    name: 'Thao tác khoản đóng của Trang Gateway',
  });
  await expect(settings.getByRole('button', { name: 'Báo đã chuyển', exact: true })).toHaveCount(0);
  await memberActions.click();
  await expect(settings.getByRole('button', { name: 'Báo đã chuyển', exact: true })).toBeVisible();
  await memberActions.click();
  await settings.screenshot({ path: test.info().outputPath('contribution-rounds.png') });
});
