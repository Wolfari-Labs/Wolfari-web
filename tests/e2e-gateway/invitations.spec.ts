import { expect, login, test } from './gateway-fixture';

const ownerTripId = '11111111-1111-4111-8111-111111111111';
const invitationToken = `inv1_${'a'.repeat(43)}`;

test('HTTP mock: a member with server invitation permission can invite without owner controls', async ({
  page,
  gateway,
}) => {
  const trip = gateway.trips.find((item) => item.id === ownerTripId)!;
  trip.current_membership.role = 'MEMBER';
  trip.permissions.can_update = false;
  trip.permissions.can_invite = true;
  trip.plan_edit_policy = 'ALL_MEMBERS';
  Object.assign(gateway.invitations[0]!, {
    invited_by_user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  });
  const ownInvitation = {
    ...gateway.invitations[0]!,
    id: '88888888-8888-4888-8888-888888888888',
    email: 'own-invitation@example.com',
    invited_by_user_id: trip.current_membership.user_id,
  };
  gateway.invitations.push(ownInvitation);
  await login(page);
  await page.goto(`/trips/${ownerTripId}/members`);
  await expect(page.getByRole('button', { name: 'Quyền sửa lịch trình', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: /^Chuyển Owner/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mời thành viên', exact: true }).click();
  const otherInvitation = page.getByRole('listitem').filter({ hasText: 'guest@example.com' });
  await expect(otherInvitation).toBeVisible();
  await expect(otherInvitation.getByRole('button', { name: 'Gửi lại' })).toHaveCount(0);
  await expect(otherInvitation.getByRole('button', { name: 'Thu hồi' })).toHaveCount(0);
  const ownRow = page.getByRole('listitem').filter({ hasText: 'own-invitation@example.com' });
  await ownRow.getByRole('button', { name: 'Gửi lại' }).click();
  await expect(ownRow.getByRole('button', { name: 'Gửi lại' })).toBeEnabled();
  await expect(page.getByText(/Yêu cầu gửi lại đã được tiếp nhận/)).toHaveCount(0);
  expect(
    gateway.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/resend')),
  ).toMatchObject([
    { path: `/api/v1/trips/${ownerTripId}/invitations/${ownInvitation.id}/resend` },
  ]);
  await page.getByLabel('Email người nhận').fill('member-invite@example.com');
  await page.getByRole('button', { name: 'Gửi lời mời', exact: true }).click();
  await expect(page.getByText('member-invite@example.com', { exact: true })).toBeVisible();
  await expect(page.getByText(/Yêu cầu gửi lời mời đã được tiếp nhận/)).toHaveCount(0);
  expect(
    gateway.calls.find(
      (call) => call.method === 'POST' && call.path === `/api/v1/trips/${ownerTripId}/invitations`,
    )?.body,
  ).toMatchObject({ email: 'member-invite@example.com' });
});

test('HTTP mock: Owner creates EMAIL/LINK and explicitly manages pending invitations', async ({
  page,
  gateway,
}) => {
  await login(page);
  await page.goto(`/trips/${ownerTripId}/members`);
  await page.getByRole('button', { name: 'Lời mời', exact: true }).click();
  await expect(page.getByText('guest@example.com')).toBeVisible();

  await page.getByLabel('Email người nhận').fill(' NEW@Example.com ');
  await page.getByRole('button', { name: 'Gửi lời mời', exact: true }).click();
  await expect(page.getByText('new@example.com', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Liên kết một lần' })).toHaveCount(0);
  const emailCreate = gateway.calls.find(
    (call) => call.method === 'POST' && call.path === `/api/v1/trips/${ownerTripId}/invitations`,
  )!;
  expect(emailCreate.body).toEqual({
    invitation_type: 'EMAIL',
    email: 'new@example.com',
    expected_membership_revision: 1,
  });
  expect(emailCreate.idempotencyKey).toBeTruthy();

  const kind = page.getByRole('combobox', { name: 'Loại lời mời', exact: true });
  await expect(kind).toBeEnabled();
  await kind.focus();
  await expect(kind).toBeFocused();
  await page.keyboard.press('Enter');
  const kinds = page.getByRole('listbox', { name: 'Loại lời mời', exact: true });
  await expect(kinds).toHaveCSS('border-radius', '16px');
  // Radix moves option focus asynchronously after opening and arrow-key navigation.
  await expect(kinds.getByRole('option', { name: 'Qua email', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(kinds.getByRole('option', { name: 'Bằng liên kết', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(kind).toHaveText('Bằng liên kết');
  await expect(kind).toBeFocused();
  const uses = page.getByRole('combobox', { name: 'Số người dùng được', exact: true });
  await uses.click();
  await expect(
    page.getByRole('option', { name: 'Cả nhóm (tối đa 20 người)', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tạo liên kết' }).click();
  await expect(page.getByRole('region', { name: 'Liên kết một lần' })).toBeVisible();
  const linkCreate = gateway.calls
    .filter(
      (call) => call.method === 'POST' && call.path === `/api/v1/trips/${ownerTripId}/invitations`,
    )
    .at(-1)!;
  expect(linkCreate.body).toEqual({
    invitation_type: 'LINK',
    expected_membership_revision: 1,
  });
  await page.getByRole('button', { name: 'Đóng liên kết' }).click();
  await expect(page.getByRole('region', { name: 'Liên kết một lần' })).toHaveCount(0);

  const original = page.getByRole('listitem').filter({ hasText: 'guest@example.com' });
  await original.getByRole('button', { name: 'Gửi lại' }).click();
  await expect(original.getByRole('button', { name: 'Gửi lại' })).toBeEnabled();
  await original.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(original.getByText(/Thu hồi lời mời này/)).toBeVisible();
  await original.getByRole('button', { name: 'Xác nhận thu hồi' }).click();
  await expect(original.getByText('Đã thu hồi', { exact: true })).toBeVisible();
  const filter = page.getByRole('combobox', { name: 'Trạng thái lời mời', exact: true });
  await filter.click();
  await page.getByRole('option', { name: 'Đã thu hồi', exact: true }).click();
  await expect(filter).toHaveText('Đã thu hồi');
  await expect(page.getByText('new@example.com', { exact: true })).toHaveCount(0);
  await expect(original).toBeVisible();
  const lifecycle = gateway.calls.filter((call) => /\/(resend|revoke)$/.test(call.path));
  expect(lifecycle).toHaveLength(2);
  expect(lifecycle[0]!.body).toEqual({ expected_version: 1 });
  expect(lifecycle[1]!.body).toEqual({ expected_version: 2 });
  expect(lifecycle.every((call) => Boolean(call.idempotencyKey))).toBe(true);
});

test('HTTP mock: anonymous deep link scrubs token, returns through login, accepts, and opens Trip', async ({
  page,
  gateway,
}) => {
  await page.goto(`/invitations/local#token=${invitationToken}`);
  await expect(page).toHaveURL(/\/invitations\/local$/);
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true }),
  ).toHaveAttribute('href', '/login?returnTo=%2Finvitations');
  await page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('guest@example.com');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('password for gateway');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText(/Owner Gateway mời bạn tham gia/)).toBeVisible();
  await page.getByRole('button', { name: 'Chấp nhận', exact: true }).click();
  await expect(page).toHaveURL(`/trips/${ownerTripId}`);

  const preview = gateway.calls.find((call) => call.path === '/api/v1/invitations/preview')!;
  const accept = gateway.calls.find((call) => call.path === '/api/v1/invitations/accept')!;
  expect(preview.idempotencyKey).toBeNull();
  expect(accept.idempotencyKey).toBeTruthy();
  expect(gateway.calls.filter((call) => call.path === '/api/v1/invitations/preview')).toHaveLength(
    1,
  );
});

test('HTTP mock: invitation decline has a terminal confirmation on mobile', async ({
  page,
  gateway,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  gateway.authenticated = true;
  await page.goto(`/invitations#token=${invitationToken}`);
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đã từ chối lời mời' })).toBeVisible();
  expect(gateway.calls.filter((call) => call.path === '/api/v1/invitations/preview')).toHaveLength(
    1,
  );
  expect(
    gateway.calls.find((call) => call.path === '/api/v1/invitations/decline')?.idempotencyKey,
  ).toBeTruthy();
});

test('HTTP mock: keyboard activation keeps invitation response accessible and terminal', async ({
  page,
  gateway,
}) => {
  gateway.authenticated = true;
  await page.goto(`/invitations#token=${invitationToken}`);
  const decline = page.getByRole('button', { name: 'Từ chối', exact: true });
  await decline.focus();
  await expect(decline).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Đã từ chối lời mời' })).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe('');
  expect(gateway.calls.filter((call) => call.path === '/api/v1/invitations/preview')).toHaveLength(
    1,
  );
  expect(
    gateway.calls.find((call) => call.path === '/api/v1/invitations/decline')?.idempotencyKey,
  ).toBeTruthy();
});
