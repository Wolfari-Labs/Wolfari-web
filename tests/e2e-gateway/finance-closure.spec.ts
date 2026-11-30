import { test, expect, login } from './gateway-fixture';
import {
  closureFixture,
  closureFund as fundId,
  closureTrip as tripId,
  closureId,
} from '../finance-closure-fixture';
import AxeBuilder from '@axe-core/playwright';
const secondClosureId = '33333333-3333-4333-8333-333333333333';
test('HTTP mock: closure snapshot detail, reminder accepted, cancel and final confirmation', async ({
  page,
  gateway,
}) => {
  const fund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: gateway.profile.id,
    currency: 'VND',
    budget_amount: null,
    current_balance: '0',
    reserved_refund: '0',
    available_balance: '0',
    status: 'OPEN',
    finance_version: 1,
    closed_at: null as string | null,
  };
  const rows: ReturnType<typeof closureFixture>[] = [];
  let confirms = 0;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const closurePath = /^\/api\/v1\/closures\/([^/]+)(?:\/([^/]+))?$/.exec(path);
    const saved = rows.find((row) => row.id === closurePath?.[1]);
    const respond = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data, meta: { correlation_id: 'mock-only' } } });
    if (path === `/api/v1/trips/${tripId}/fund`) return respond(fund);
    if (path.endsWith('/destinations')) return respond([]);
    if (request.method() === 'GET' && saved && !closurePath?.[2]) return respond(saved);
    if (request.method() === 'GET' && path === `/api/v1/funds/${fundId}/closure-readiness`)
      return respond({
        ready: fund.status === 'OPEN',
        fund_status: fund.status,
        current_balance: fund.current_balance,
        blockers: [],
        bank_transfers_needing_review: 0,
      });
    if (request.method() === 'GET' && path.startsWith(`/api/v1/funds/${fundId}/`))
      return respond({ items: path.endsWith('/closures') ? rows : [], next_cursor: null });
    if (request.method() === 'POST' && path.endsWith('/closures')) {
      expect(request.postDataJSON()).toEqual({ expected_finance_version: fund.finance_version });
      const row = closureFixture(gateway.profile.id);
      if (rows.length) row.id = secondClosureId;
      fund.finance_version++;
      fund.status = 'CLOSING';
      row.finance_version = fund.finance_version;
      row.snapshot_finance_version = fund.finance_version;
      row.snapshot.fund.finance_version = fund.finance_version;
      rows.push(row);
      return respond(row, 201);
    }
    if (request.method() === 'POST' && saved && closurePath?.[2]) {
      if (path.endsWith('/remind')) {
        expect(request.postDataJSON()).toEqual({});
        return respond(
          {
            accepted: true,
            operation_id: request.headers()['idempotency-key'],
            closure_id: saved.id,
          },
          202,
        );
      }
      const now = '2026-11-12T01:00:00Z';
      if (path.endsWith('/cancel')) {
        expect(request.postDataJSON()).toEqual({ reason: 'Kiểm tra lại' });
        Object.assign(saved, {
          status: 'CANCELLED',
          cancelled_at: now,
          cancelled_reason: 'Kiểm tra lại',
        });
        fund.status = 'OPEN';
      } else {
        expect(request.postDataJSON()).toEqual({ snapshot_hash: saved.snapshot_hash });
        confirms++;
        saved.confirmations[0]!.confirmed_at = now;
        saved.status = 'COMPLETED';
        saved.closed_at = now;
        fund.status = 'CLOSED';
        fund.closed_at = now;
      }
      saved.finance_version = ++fund.finance_version;
      return respond(saved);
    }
    return route.fallback();
  });
  await login(page);
  await page.goto(`/trips/${tripId}/fund`);
  await page.getByRole('button', { name: 'Cài đặt quỹ', exact: true }).click();
  await page.getByRole('button', { name: 'Đóng quỹ', exact: true }).click();
  const run = async (label: string, reason?: string) => {
    await page.getByRole('button', { name: label, exact: true }).click();
    if (reason) await page.getByLabel('Lý do hủy đợt chốt').fill(reason);
    await page.getByRole('button', { name: 'Xác nhận · ' + label, exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Xác nhận · ' + label, exact: true }),
    ).toHaveCount(0);
  };
  await run('Bắt đầu chốt quỹ');
  await page.getByRole('button', { name: `Xem snapshot · ${closureId.slice(0, 8)}` }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận snapshot', exact: true })).toBeDisabled();
  await run('Yêu cầu nhắc xác nhận');
  await expect(
    page.getByText('Yêu cầu nhắc được tiếp nhận không đồng nghĩa thông báo đã được giao.'),
  ).toBeVisible();
  await run('Hủy đợt chốt', 'Kiểm tra lại');
  await run('Bắt đầu chốt quỹ');
  await page.getByRole('button', { name: `Xem snapshot · ${secondClosureId.slice(0, 8)}` }).click();
  await expect(
    page.getByRole('button', { name: `Ẩn snapshot · ${secondClosureId.slice(0, 8)}` }),
  ).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('checkbox').check();
  await run('Xác nhận snapshot');
  const readiness = page.getByRole('region', { name: 'Điều kiện đóng quỹ', exact: true });
  await expect(readiness.getByText('Quỹ đã đóng', { exact: true })).toBeVisible();
  await expect(
    readiness.getByText('Quỹ đã đóng và chỉ cho phép xem.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận snapshot', exact: true })).toHaveCount(0);
  expect(confirms).toBe(1);
  await page.setViewportSize({ width: 402, height: 850 });
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations,
  ).toEqual([]);
  await page.getByRole('button', { name: 'Đóng cài đặt quỹ' }).click();
  await expect(page.getByText(/Quỹ đã đóng · Người giữ quỹ/)).toBeVisible();
  await expect(
    page.getByText('Quỹ đã ngừng nhận thay đổi. Bạn vẫn có thể xem lịch sử.'),
  ).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Kết quả thao tác' })).toHaveCount(0);
});
