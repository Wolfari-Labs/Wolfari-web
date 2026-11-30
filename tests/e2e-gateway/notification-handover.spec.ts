import type { Page } from '@playwright/test';
import type { HolderHandover, RuntimeFund } from '../../src/features/fund/model/runtime-fund';
import { test, expect, login, type GatewayModel } from './gateway-fixture';

const tripId = '33333333-3333-4333-8333-333333333333';
const fundId = '77777777-1111-4111-8111-111111111111';
const handoverId = '44444444-4444-4444-8444-444444444444';
const noticeId = '99999999-9999-4999-8999-999999999999';
const oldHolder = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const time = '2026-11-30T01:00:00Z';
const snapshot = {
  current_balance: '500000',
  reserved_refund: '100000',
  available_balance: '400000',
  ledger_sequence: '2',
  fingerprint: 'b'.repeat(64),
  pending_contribution_ids: [],
  pending_refund_ids: [],
  pending_expense_ids: [],
  pending_payment_ids: [],
  payment_destination_ids: [],
  pending_payment_exception_ids: [],
};

async function mockHandover(page: Page, gateway: GatewayModel) {
  const fund: RuntimeFund = {
    id: fundId,
    trip_id: tripId,
    holder_user_id: oldHolder,
    currency: 'VND',
    budget_amount: null,
    current_balance: '500000',
    reserved_refund: '100000',
    available_balance: '400000',
    status: 'OPEN',
    finance_version: 4,
    closed_at: null,
  };
  const row: HolderHandover = {
    id: handoverId,
    fund_id: fundId,
    old_holder_user_id: oldHolder,
    new_holder_user_id: gateway.profile.id,
    nominated_by_user_id: oldHolder,
    status: 'NOMINATED',
    version: 1,
    finance_version: 4,
    snapshot_finance_version: null,
    snapshot: null,
    snapshot_stale: false,
    accepted_at: null,
    old_holder_confirmed_at: null,
    new_holder_confirmed_at: null,
    completed_at: null,
    cancelled_at: null,
    cancellation_reason: null,
    created_at: time,
    updated_at: time,
  };
  const notice = {
    id: noticeId,
    status: 'AVAILABLE',
    type: 'HOLDER_HANDOVER_REQUESTED',
    title: 'Bạn được đề cử giữ quỹ',
    body: 'Có đề nghị bàn giao quỹ cần bạn phản hồi.',
    trip_id: tripId,
    source_id: handoverId,
    created_at: time,
    read_at: null as string | null,
  };
  const writes: Array<{ action: string; body: Record<string, unknown>; key: string }> = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: { correlation_id: 'handover-notification-mock' } } });
    if (path === '/api/v1/me/notifications' && request.method() === 'GET')
      return route.fulfill({
        json: {
          data: [notice],
          meta: { correlation_id: 'handover-notification-mock', next_cursor: null },
        },
      });
    if (path === `/api/v1/me/notifications/${noticeId}/read`) {
      notice.read_at = time;
      return respond(notice);
    }
    if (path === `/api/v1/trips/${tripId}/fund`) return respond(fund);
    if (path === `/api/v1/holder-handovers/${handoverId}` && request.method() === 'GET')
      return respond(row);
    if (path.startsWith(`/api/v1/holder-handovers/${handoverId}/`) && request.method() === 'POST') {
      const action = path.split('/').at(-1)!;
      const body = request.postDataJSON() as Record<string, unknown>;
      const key = request.headers()['idempotency-key'];
      expect(key).toBeTruthy();
      expect(body.expected_version).toBe(row.version);
      expect(body.expected_finance_version).toBe(fund.finance_version);
      writes.push({ action, body, key: key! });
      if (action === 'accept')
        Object.assign(row, {
          status: 'ACCEPTED',
          snapshot,
          accepted_at: time,
          snapshot_finance_version: fund.finance_version,
        });
      else if (action === 'refresh-snapshot')
        Object.assign(row, {
          snapshot,
          snapshot_stale: false,
          snapshot_finance_version: fund.finance_version,
          old_holder_confirmed_at: null,
          new_holder_confirmed_at: null,
        });
      else if (action === 'confirm') {
        expect(body.expected_snapshot_finance_version).toBe(row.snapshot_finance_version);
        row.new_holder_confirmed_at = time;
        if (row.old_holder_confirmed_at) {
          row.status = 'COMPLETED';
          row.completed_at = time;
          fund.holder_user_id = gateway.profile.id;
          fund.finance_version += 1;
          row.finance_version = fund.finance_version;
        }
      } else if (action === 'cancel') {
        expect(body.reason).toBe('Tôi chưa thể nhận giữ quỹ');
        Object.assign(row, {
          status: 'CANCELLED',
          cancelled_at: time,
          cancellation_reason: body.reason,
        });
      } else throw Error('Unexpected handover action: ' + action);
      row.version += 1;
      row.updated_at = time;
      return respond(row);
    }
    return route.fallback();
  });
  return { fund, row, notice, writes };
}

async function openHandover(page: Page) {
  await page.goto('/notifications');
  await page.getByRole('button', { name: 'Finance', exact: true }).click();
  await expect(page.getByText('Chuyến đi · Phú Quốc Gateway')).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Xem bàn giao', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết bàn giao quỹ' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Phú Quốc Gateway/)).toBeVisible();
  await expect(page).toHaveURL('/notifications');
  return { dialog, trigger };
}

test('HTTP mock: recipient opens the trip handover from Finance notices and accepts and confirms it', async ({
  page,
  gateway,
}, testInfo) => {
  const state = await mockHandover(page, gateway);
  await login(page);
  const { dialog, trigger } = await openHandover(page);
  const close = dialog.getByRole('button', { name: 'Đóng chi tiết bàn giao', exact: true });
  const dialogBox = await dialog.boundingBox();
  const closeBox = await close.boundingBox();
  expect(dialogBox!.x + dialogBox!.width - closeBox!.x - closeBox!.width).toBeLessThan(70);
  await page.screenshot({ path: testInfo.outputPath('handover-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const narrowDialogBox = await dialog.boundingBox();
  const narrowCloseBox = await close.boundingBox();
  expect(
    narrowDialogBox!.x + narrowDialogBox!.width - narrowCloseBox!.x - narrowCloseBox!.width,
  ).toBeLessThan(70);
  await page.screenshot({ path: testInfo.outputPath('handover-narrow.png') });
  await page.setViewportSize({ width: 1280, height: 720 });

  await dialog.getByRole('button', { name: 'Xác nhận nhận bàn giao', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận đã nhận đủ tiền', exact: true }),
  ).toBeVisible();
  expect(state.writes).toEqual([
    {
      action: 'accept',
      body: { expected_version: 1, expected_finance_version: 4 },
      key: expect.any(String),
    },
  ]);
  await expect(dialog.getByText('500.000 ₫', { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận nhận bàn giao', exact: true }),
  ).toHaveCount(0);
  state.row.old_holder_confirmed_at = time;
  await dialog.getByRole('button', { name: 'Xác nhận đã nhận đủ tiền', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận đã nhận đủ tiền', exact: true }),
  ).toHaveCount(0);
  expect(state.writes[1]).toEqual({
    action: 'confirm',
    body: {
      expected_version: 2,
      expected_finance_version: 4,
      expected_snapshot_finance_version: 4,
    },
    key: expect.any(String),
  });
  expect(state.writes[1]!.key).not.toBe(state.writes[0]!.key);
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận nhận bàn giao', exact: true }),
  ).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Từ chối', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL('/notifications');
  expect(state.writes).toHaveLength(2);
});

test('HTTP mock: recipient declines with a required reason and cannot act on the cancelled handover', async ({
  page,
  gateway,
}) => {
  const state = await mockHandover(page, gateway);
  await login(page);
  const { dialog, trigger } = await openHandover(page);
  await dialog.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const reason = dialog.getByLabel('Lý do từ chối', { exact: true });
  await expect(reason).toHaveAttribute('required', '');
  await reason.fill('Tôi chưa thể nhận giữ quỹ');
  await dialog.getByRole('button', { name: 'Xác nhận từ chối', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Xác nhận từ chối', exact: true })).toHaveCount(
    0,
  );
  expect(state.writes).toEqual([
    {
      action: 'cancel',
      body: {
        expected_version: 1,
        expected_finance_version: 4,
        reason: 'Tôi chưa thể nhận giữ quỹ',
      },
      key: expect.any(String),
    },
  ]);
  await expect(dialog.getByText(/Tôi chưa thể nhận giữ quỹ/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng chi tiết bàn giao', exact: true }).click();
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận nhận bàn giao', exact: true }),
  ).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Từ chối', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL('/notifications');
  expect(state.writes).toHaveLength(1);
});

test('HTTP mock: an outdated snapshot requires refresh before the recipient can confirm', async ({
  page,
  gateway,
}) => {
  const state = await mockHandover(page, gateway);
  Object.assign(state.row, {
    status: 'ACCEPTED',
    snapshot,
    snapshot_finance_version: 3,
    snapshot_stale: true,
    accepted_at: time,
  });
  await login(page);
  const { dialog } = await openHandover(page);
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận nhận bàn giao', exact: true }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận đã nhận đủ tiền', exact: true }),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cập nhật bản chốt', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận đã nhận đủ tiền', exact: true }),
  ).toBeVisible();
  expect(state.writes).toEqual([
    {
      action: 'refresh-snapshot',
      body: { expected_version: 1, expected_finance_version: 4 },
      key: expect.any(String),
    },
  ]);
  await expect(page).toHaveURL('/notifications');
});
