import { test, expect, login } from './gateway-fixture';
import { openFinanceRowActions } from '../helpers/finance-row-actions';
const trip = '11111111-1111-4111-8111-111111111111',
  fundId = '77777777-1111-4111-8111-111111111111',
  id = '22222222-2222-4222-8222-222222222222';
test('HTTP mock: retired payment sections are absent and contribution QR is available', async ({
  page,
  gateway,
}) => {
  const now = '2026-11-20T00:00:00Z';
  const fund = {
    id: fundId,
    trip_id: trip,
    holder_user_id: gateway.profile.id,
    currency: 'VND',
    budget_amount: null,
    current_balance: '0',
    reserved_refund: '0',
    available_balance: '0',
    status: 'OPEN',
    finance_version: 1,
    closed_at: null,
  };
  const contribution = {
    id,
    fund_id: fundId,
    request_id: id,
    member_user_id: gateway.profile.id,
    amount: '10000',
    status: 'PENDING',
    self_contribution: true,
    version: 1,
    finance_version: 1,
    member_reported_at: null,
    confirmed_at: null,
    confirmed_by_user_id: null,
    waived_reason: null,
    cancelled_reason: null,
    rejected_reason: null,
  };
  const requestRow = {
    id,
    fund_id: fundId,
    title: 'Thu thử MoMo',
    status: 'OPEN',
    version: 1,
    finance_version: 1,
    created_by_user_id: gateway.profile.id,
    created_at: now,
    due_at: null,
    note: null,
    amount_per_member: null,
    closed_at: null,
    contributions: [contribution],
  };

  const retiredRequests: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: { correlation_id: 'mock-only' } } });
    if (/payment-exceptions|bank-transfers/.test(path)) retiredRequests.push(path);
    if (path === `/api/v1/trips/${trip}/fund`) return respond(fund);
    if (path.endsWith('/destinations')) return respond([]);
    if (path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({
        items: path.endsWith('/contribution-requests')
          ? [requestRow]
          : path.endsWith('/contributions')
            ? [contribution]
            : [],
        next_cursor: null,
      });
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${trip}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt quỹ nhóm' });
  const navigation = settings.getByRole('navigation', { name: 'Các phần cài đặt quỹ' });
  for (const name of ['MoMo & đối soát', 'Chuyển khoản ngân hàng']) {
    await expect(navigation.getByRole('button', { name, exact: true })).toHaveCount(0);
  }

  await navigation.getByRole('button', { name: 'Đợt đóng góp', exact: true }).click();
  const row = settings.getByTestId('contribution-' + gateway.profile.id);
  await openFinanceRowActions(row);
  await expect(row.getByRole('button', { name: 'Mã QR chuyển khoản', exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Thanh toán MoMo Sandbox' })).toHaveCount(0);
  expect(retiredRequests).toEqual([]);
});
