import { test, expect, login } from './gateway-fixture';
import { openFinanceRowActions } from '../helpers/finance-row-actions';
import AxeBuilder from '@axe-core/playwright';
const tripId = '11111111-1111-4111-8111-111111111111',
  fundId = '77777777-1111-4111-8111-111111111111',
  refundId = '22222222-2222-4222-8222-222222222222',
  verifierId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
test('HTTP mock: refund create/report/nonreceipt/cancel and receipt/consent/reversal', async ({
  page,
  gateway,
}) => {
  const fund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: gateway.profile.id,
    currency: 'VND',
    budget_amount: null,
    current_balance: '500000',
    reserved_refund: '0',
    available_balance: '500000',
    status: 'OPEN',
    finance_version: 1,
    closed_at: null,
  };
  let row: Record<string, unknown> | null = null;
  const actions: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const respond = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data, meta: { correlation_id: 'mock-only' } } });
    if (path === `/api/v1/trips/${tripId}/fund`) return respond(fund);
    if (path.endsWith('/destinations')) return respond([]);
    if (request.method() === 'GET' && path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({ items: path.endsWith('/refunds') && row ? [row] : [], next_cursor: null });
    if (
      request.method() === 'POST' &&
      (path.endsWith('/refunds') || path.startsWith(`/api/v1/refunds/${refundId}/`))
    ) {
      const body = request.postDataJSON();
      expect(body.expected_finance_version).toBe(fund.finance_version);
      if (path.endsWith('/refunds')) {
        row = {
          id: refundId,
          fund_id: fundId,
          member_user_id: body.member_user_id,
          amount: body.amount,
          reason: body.reason,
          status: 'PENDING',
          holder_reported_at: null,
          confirmed_at: null,
          nonreceipt_confirmed_at: null,
          reversal_requested_at: null,
          reversal_consented_at: null,
          created_at: '2026-11-12T00:00:00Z',
          updated_at: '2026-11-12T00:00:00Z',
          version: 1,
          finance_version: ++fund.finance_version,
        };
        return respond(row, 201);
      }
      expect(body.expected_version).toBe(row!.version);
      const action = path.split('/').at(-1)!;
      actions.push(action);
      const time = '2026-11-12T01:00:00Z';
      const changes: Record<string, Record<string, unknown>> = {
        'report-paid': { status: 'HOLDER_REPORTED', holder_reported_at: time },
        'confirm-nonreceipt': { nonreceipt_confirmed_at: time },
        cancel: { status: 'CANCELLED' },
        'confirm-received': { status: 'CONFIRMED', confirmed_at: time },
        'assign-verifier': {
          verifier_user_id: body.verifier_user_id,
          verifier_assigned_by_user_id: gateway.profile.id,
          verifier_assigned_at: time,
        },
        'request-reversal': { reversal_requested_at: time, reversal_reason: body.reason },
        'consent-reversal': { reversal_consented_at: time },
        reverse: { status: 'REVERSED' },
      };
      if (action === 'reverse') expect(body.reason).toBe('Lý do đảo TEST');
      if (action === 'assign-verifier') expect(body.verifier_user_id).toBe(verifierId);
      Object.assign(row!, changes[action], {
        version: Number(row!.version) + 1,
        finance_version: ++fund.finance_version,
      });
      return respond(row);
    }
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${tripId}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Hoàn tiền', exact: true }).click();
  const openRefundActions = () => openFinanceRowActions(page, /^Thao tác hoàn tiền cho /);
  const run = async (label: string, reason?: string) => {
    await openRefundActions();
    await page.getByRole('button', { name: label, exact: true }).click();
    if (reason) await page.getByLabel('Lý do thao tác', { exact: true }).fill(reason);
    await page.getByRole('button', { name: 'Xác nhận · ' + label, exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Xác nhận · ' + label, exact: true }),
    ).toHaveCount(0);
  };
  const create = async () => {
    await page.getByRole('button', { name: 'Tạo phương án hoàn tiền', exact: true }).click();
    await expect(page.getByRole('searchbox', { name: 'Tìm khoản hoàn tiền' })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Người nhận hoàn tiền', exact: true }).click();
    await page.getByRole('option', { name: gateway.profile.full_name, exact: true }).click();
    await page.getByLabel('Số tiền hoàn VND').fill('100000');
    await page.getByLabel('Lý do hoàn tiền', { exact: true }).fill('Dư quỹ');
    await page.getByRole('button', { name: 'Xác nhận · Tạo phương án hoàn tiền' }).click();
  };
  await create();
  await run('Báo đã hoàn tiền');
  await run('Báo chưa nhận hoàn tiền', 'Chưa thấy tiền');
  await expect(page.getByText(/Web không tự giải phóng khoản giữ/)).toBeVisible();
  await run('Hủy hoàn tiền', 'Đã đối chiếu');
  await create();
  await run('Báo đã hoàn tiền');
  // Current Holder does not identify the historical payer after a handover. The UI
  // offers candidates; the backend still enforces independent verification.
  await openRefundActions();
  await expect(page.getByRole('button', { name: 'Xác nhận nhận hoàn tiền' })).toBeVisible();
  await expect(page.getByText(/Hệ thống kiểm tra quyền theo người đã trả tiền/)).toBeVisible();
  await page.getByRole('button', { name: 'Chỉ định người kiểm chứng', exact: true }).click();
  await page.getByRole('combobox', { name: 'Người kiểm chứng', exact: true }).click();
  await page.getByRole('option', { name: 'Member Gateway', exact: true }).click();
  await page
    .getByRole('button', { name: 'Xác nhận · Chỉ định người kiểm chứng', exact: true })
    .click();
  await expect(page.getByText(/Người kiểm chứng được chỉ định: Member Gateway./)).toBeVisible();
  await openRefundActions();
  await expect(page.getByRole('button', { name: 'Xác nhận nhận hoàn tiền' })).toBeVisible();
  // The assigned member confirms in their own session; mirror the backend result.
  Object.assign(row!, {
    status: 'CONFIRMED',
    confirmed_at: '2026-11-12T02:00:00Z',
    confirmed_by_user_id: verifierId,
    confirmation_mode: 'ASSIGNED_MEMBER',
    independent_verification: true,
    version: Number(row!.version) + 1,
    finance_version: ++fund.finance_version,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Hoàn tiền', exact: true }).click();
  await expect(page.getByText(/Thành viên được chỉ định kiểm chứng độc lập/)).toBeVisible();
  await run('Yêu cầu đảo hoàn tiền', 'Lý do đảo TEST');
  await run('Đồng ý đảo hoàn tiền');
  await page.reload();
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Hoàn tiền', exact: true }).click();
  // BE-04: the reversal reason comes back from the API and is prefilled.
  await openRefundActions();
  await page.getByRole('button', { name: 'Đảo hoàn tiền', exact: true }).click();
  await expect(page.getByLabel('Lý do đảo (đã yêu cầu trước đó)')).toHaveValue('Lý do đảo TEST');
  await expect(page.getByLabel('Lý do đảo (đã yêu cầu trước đó)')).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Xác nhận · Đảo hoàn tiền', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Xác nhận · Đảo hoàn tiền', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('article').getByText('Đã đảo', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 402, height: 850 });
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([]);
  expect(actions).toEqual([
    'report-paid',
    'confirm-nonreceipt',
    'cancel',
    'report-paid',
    'assign-verifier',
    'request-reversal',
    'consent-reversal',
    'reverse',
  ]);
});

test('HTTP mock: a member can confirm their own refund without management actions', async ({
  page,
  gateway,
}) => {
  const trip = gateway.trips.find((item) => item.id === tripId)!;
  trip.current_membership.role = 'MEMBER';
  trip.permissions.can_update = false;
  const fund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: verifierId,
    currency: 'VND',
    budget_amount: null,
    current_balance: '500000',
    reserved_refund: '200000',
    available_balance: '300000',
    status: 'OPEN',
    finance_version: 7,
    closed_at: null,
  };
  const ownRefund: Record<string, unknown> = {
    id: refundId,
    fund_id: fundId,
    member_user_id: gateway.profile.id,
    amount: '100000',
    reason: 'Hoàn phần dư của thành viên',
    status: 'HOLDER_REPORTED',
    holder_reported_at: '2026-11-12T01:00:00Z',
    confirmed_at: null,
    nonreceipt_confirmed_at: null,
    reversal_requested_at: null,
    reversal_consented_at: null,
    created_at: '2026-11-12T00:00:00Z',
    updated_at: '2026-11-12T01:00:00Z',
    version: 2,
    finance_version: 7,
  };
  const otherRefunds = [
    {
      ...ownRefund,
      id: '33333333-2222-4222-8222-222222222222',
      member_user_id: verifierId,
      amount: '50000',
      reason: 'Khoản hoàn của người khác đang chờ xác nhận',
    },
    {
      ...ownRefund,
      id: '44444444-2222-4222-8222-222222222222',
      member_user_id: verifierId,
      amount: '50000',
      reason: 'Khoản hoàn của người khác đang chờ chuyển',
      status: 'PENDING',
      holder_reported_at: null,
    },
  ];
  const writes: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: { correlation_id: 'mock-only' } } });
    if (path === `/api/v1/trips/${tripId}/fund`) return respond(fund);
    if (path.endsWith('/destinations')) return respond([]);
    if (request.method() === 'GET' && path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({
        items: path.endsWith('/refunds') ? [ownRefund, ...otherRefunds] : [],
        next_cursor: null,
      });
    if (
      request.method() === 'POST' &&
      (path.endsWith('/refunds') || path.startsWith('/api/v1/refunds/'))
    ) {
      expect(path).toBe(`/api/v1/refunds/${refundId}/confirm-received`);
      expect(request.postDataJSON()).toEqual({
        expected_finance_version: 7,
        expected_version: 2,
      });
      writes.push(path);
      Object.assign(ownRefund, {
        status: 'CONFIRMED',
        confirmed_at: '2026-11-12T02:00:00Z',
        confirmed_by_user_id: gateway.profile.id,
        confirmation_mode: 'RECIPIENT',
        independent_verification: true,
        updated_at: '2026-11-12T02:00:00Z',
        version: 3,
        finance_version: ++fund.finance_version,
      });
      fund.current_balance = '400000';
      fund.reserved_refund = '100000';
      return respond(ownRefund);
    }
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${tripId}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm', exact: true });
  await settings.getByRole('button', { name: 'Hoàn tiền', exact: true }).click();
  const ownRow = settings.getByRole('article', { name: 'Hoàn tiền Trang Gateway', exact: true });
  const otherRows = settings.getByRole('article', {
    name: 'Hoàn tiền Member Gateway',
    exact: true,
  });
  await expect(ownRow.getByText('Chờ người nhận xác nhận / đối chiếu')).toBeVisible();
  await expect(otherRows).toHaveCount(2);
  await expect(otherRows.getByRole('button', { name: /^Thao tác hoàn tiền cho / })).toHaveCount(0);
  for (const name of [
    'Tạo phương án hoàn tiền',
    'Báo đã hoàn tiền',
    'Hủy hoàn tiền',
    'Chỉ định người kiểm chứng',
    'Yêu cầu đảo hoàn tiền',
    'Đảo hoàn tiền',
  ]) {
    await expect(
      settings.getByRole('button', { name, exact: true, includeHidden: true }),
    ).toHaveCount(0);
  }
  await openFinanceRowActions(ownRow, /^Thao tác hoàn tiền cho /);
  await expect(ownRow.getByRole('button', { name: 'Báo chưa nhận hoàn tiền' })).toBeVisible();
  await ownRow.getByRole('button', { name: 'Xác nhận nhận hoàn tiền', exact: true }).click();
  await settings
    .getByRole('button', { name: 'Xác nhận · Xác nhận nhận hoàn tiền', exact: true })
    .click();
  await expect(ownRow.getByText('Đã nhận', { exact: true })).toBeVisible();
  await expect(ownRow.getByText(/Cách xác nhận: Người nhận tự xác nhận/)).toBeVisible();
  await expect(ownRow.getByRole('button', { name: 'Xác nhận nhận hoàn tiền' })).toHaveCount(0);
  await expect(
    settings.getByRole('button', { name: 'Yêu cầu đảo hoàn tiền', includeHidden: true }),
  ).toHaveCount(0);
  expect(writes).toEqual([`/api/v1/refunds/${refundId}/confirm-received`]);
});
