import { test, expect, login, type GatewayModel } from './gateway-fixture';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const tripId = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `88888888-1111-4111-8111-${String(n).padStart(12, '0')}`;
const root = `/trips/${tripId}`;
async function install(page: Page, gateway: GatewayModel) {
  const trip = gateway.trips.find((t) => t.id === tripId)!;
  const rows: {
    activities: Record<string, unknown>[];
    selected_locations: Record<string, unknown>[];
    dress_codes: Record<string, unknown>[];
    packing_items: Record<string, unknown>[];
  } = { activities: [], selected_locations: [], dress_codes: [], packing_items: [] };
  const controls = {
    editor: true,
    unknown: false,
    capabilities: true,
    expired: false,
    routeMissing: false,
  };
  const writes: { path: string; body: Record<string, unknown>; key: string | null }[] = [];
  const recommendationRequests: string[] = [];
  let counter = 0;
  const provider = {
    status: 'SUCCESS',
    provider: 'HTTP test provider',
    fetched_at: '2026-11-01T00:00:00Z',
    stale: false,
    is_mock: false,
    warnings: [],
  };
  await page.route(`**/api/v1/trips/${tripId}/**`, async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: { correlation_id: 'srs12-http-mock' } } });
    const versioned = (items: Record<string, unknown>[]) =>
      items.map((item) => ({ ...item, plan_version: trip.plan_version }));
    if (path.endsWith('/plan'))
      return respond({
        trip_id: tripId,
        plan_version: trip.plan_version,
        export_revision: trip.export_revision,
        activities: [],
        ...Object.fromEntries(Object.entries(rows).map(([key, items]) => [key, versioned(items)])),
        permissions: { can_read: true, can_edit: controls.editor, can_complete: false },
        ...(controls.capabilities
          ? {
              capabilities: Object.fromEntries(
                [
                  'locations_write',
                  'dress_codes_write',
                  'packing_write',
                  'place_search',
                  'routes',
                  'route_order_request',
                  'route_order_apply',
                  'packing_dress_request',
                  'packing_dress_apply',
                  'schedule_validation',
                ].map((key) => [key, true]),
              ),
            }
          : {}),
      });
    if (path.endsWith('/schedule-validation'))
      return respond({
        plan_version: trip.plan_version,
        warnings: [],
        unchecked_routes: ['unknown-leg'],
      });
    if (path.endsWith('/recommendations')) {
      recommendationRequests.push(path);
      const body = request.postDataJSON();
      return respond({
        id: id(99),
        trip_id: tripId,
        type: body.type,
        base_plan_version: trip.plan_version,
        expires_at: controls.expired ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z',
        status: 'PENDING',
        input_hash: 'hash',
        rule_version: '1',
        provider_sources: [provider],
        warnings: ['Thời tiết chưa có dữ liệu xác nhận'],
        proposal: {
          items: [
            {
              id: 'p1',
              type: 'PACKING_ITEM',
              values: { name: 'Áo mưa', quantity: '1' },
              reason: 'Chuẩn bị khi cần',
              rule_ids: ['rain'],
            },
            {
              id: 'p2',
              type: 'DRESS_CODE',
              values: { scope_type: 'DAY', plan_date: '2026-11-02', label: 'Áo nhẹ' },
              reason: 'Trang phục thuận tiện',
              rule_ids: ['light'],
            },
          ],
        },
      });
    }
    const match =
      /\/(selected-locations|dress-codes|packing-items|recommendations)(?:\/([^/]+))?(?:\/(completion|apply))?$/.exec(
        path,
      );
    if (!match || request.method() === 'GET') return route.fallback();
    const body = request.postDataJSON() as Record<string, unknown>;
    writes.push({ path, body, key: request.headers()['idempotency-key'] ?? null });
    if (controls.unknown) return route.abort('failed');
    expect(body.expected_plan_version).toBe(trip.plan_version);
    if (match[3] !== 'apply') expect(request.headers()['idempotency-key']).toBeTruthy();
    trip.plan_version++;
    trip.export_revision++;
    if (match[3] === 'apply')
      return respond({
        recommendation_id: id(99),
        apply_request_id: body.apply_request_id,
        applied_plan_version: trip.plan_version,
        created_entity_ids: [],
      });
    const key =
      match[1] === 'selected-locations'
        ? 'selected_locations'
        : match[1] === 'dress-codes'
          ? 'dress_codes'
          : 'packing_items';
    const existing = rows[key].find((v) => v.id === match[2]);
    if (request.method() === 'DELETE') {
      rows[key] = rows[key].filter((v) => v.id !== match[2]);
      return respond({ plan_version: trip.plan_version, export_revision: trip.export_revision });
    }
    if (existing) {
      if (match[3] === 'completion') {
        existing.status = body.status;
        existing.completed_by_user_id = body.status === 'COMPLETED' ? gateway.profile.id : null;
        existing.completed_at = body.status === 'COMPLETED' ? '2026-11-01T01:00:00Z' : null;
      } else {
        Object.assign(existing, body);
      }
      return respond({ ...existing, plan_version: trip.plan_version });
    }
    const item = {
      id: id(++counter),
      trip_id: tripId,
      source: 'MANUAL',
      ...(key === 'selected_locations'
        ? {
            metadata: {},
            provider: null,
            provider_place_id: null,
            opening_hours: null,
            fetched_at: null,
          }
        : key === 'packing_items'
          ? {
              assigned_member_id: null,
              status: 'TODO',
              completed_at: null,
              completed_by_user_id: null,
            }
          : { reference_image_available: false }),
      ...body,
    };
    rows[key].push(item);
    return respond({ ...item, plan_version: trip.plan_version });
  });
  await page.route('**/places/search?*', (route) => {
    if (new URL(route.request().url()).searchParams.has('bbox')) return route.fallback();
    return route.fulfill({
      json: {
        data: [
          {
            id: 'museum',
            name: 'Bảo tàng provider',
            address: 'Đà Nẵng',
            coordinates: { latitude: 16.05, longitude: 108.2 },
            selection_token: 'signed-museum',
            attribution: '© OpenStreetMap contributors',
          },
        ],
        meta: { ...provider, provider: 'GEOAPIFY' },
      },
    });
  });
  await page.route('**/api/v1/travel/route', (route) => {
    if (controls.routeMissing) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        data: {
          distance_m: 1200,
          duration_seconds: 600,
          geometry: route.request().postDataJSON().coordinates,
        },
        meta: { ...provider, provider: 'OSRM' },
      },
    });
  });
  return { rows, controls, writes, trip, recommendationRequests };
}
test('SRS12: location and Dress writes survive reload with shared revisions', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  await login(page);
  await page.goto(`${root}/map`);
  await page.getByRole('button', { name: 'Đặt pin thủ công', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên pin', { exact: true }).fill('Bảo tàng thủ công');
  await dialog.getByLabel('Vĩ độ').fill('16.05');
  await dialog.getByLabel('Kinh độ').fill('108.20');
  await dialog.getByRole('button', { name: 'Lưu pin thủ công' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  // The POI map lists saved places and pre-selects the first one after a reload.
  await expect(page.getByRole('article', { name: 'Đang chọn Bảo tàng thủ công' })).toBeVisible();
  await page.goto(`${root}/dress-code`);
  await page.getByRole('button', { name: 'Tạo trang phục', exact: true }).click();
  await dialog.getByLabel('Ngày', { exact: true }).selectOption('2026-11-02');
  await dialog.getByLabel('Tiêu đề').fill('Áo chống nắng');
  await dialog.getByRole('button', { name: 'Tạo trang phục', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Áo chống nắng' })).toBeVisible();
  expect(model.writes).toHaveLength(2);
  expect(model.writes[0]!.body).toMatchObject({ latitude: '16.050000', longitude: '108.200000' });
  expect(model.writes[1]!.body.expected_plan_version).toBe(2);
  expect(model.rows.dress_codes[0]?.scope_type).toBe('DAY');
  await page.getByRole('button', { name: 'Thao tác Áo chống nắng' }).click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await dialog.getByLabel('Tiêu đề').fill('Áo chống nắng mới');
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Áo chống nắng mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Thao tác Áo chống nắng mới' }).click();
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  await page
    .getByRole('alertdialog', { name: 'Xóa dress code?' })
    .getByRole('button', { name: 'Xác nhận' })
    .click();
  await expect(page.getByRole('heading', { name: 'Áo chống nắng mới' })).toHaveCount(0);
  expect(model.writes).toHaveLength(4);
});
test('SRS12: packing assignment uses item PATCH and editing preserves completion', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  await login(page);
  await page.goto(`${root}/packing`);
  await page.getByRole('button', { name: 'Thêm vật dụng', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Tên vật dụng' }).fill('Áo mưa');
  await dialog.getByRole('button', { name: /Thêm vào danh sách|Lưu thay đổi/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(model.rows.packing_items[0]?.assigned_member_id).toBeNull();
  expect(model.rows.packing_items[0]?.status).toBe('TODO');
  await page.getByRole('button', { name: 'Thao tác Áo mưa' }).click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await dialog.getByRole('combobox', { name: 'Người chuẩn bị' }).click();
  await page.getByRole('option', { name: 'Tôi', exact: true }).click();
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Hoàn thành Áo mưa', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Bỏ hoàn thành Áo mưa', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Thao tác Áo mưa' }).click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await dialog.getByLabel('Số lượng').fill('2');
  await dialog.getByRole('button', { name: /Thêm vào danh sách|Lưu thay đổi/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('checkbox', { name: 'Bỏ hoàn thành Áo mưa', exact: true }),
  ).toBeChecked();
  expect(model.writes).toHaveLength(4);
  expect(model.writes[1]!.path).toContain('/packing-items/');
  expect(model.writes[1]!.path).not.toContain('/assignment');
  expect(model.writes[2]!.path).toContain('/completion');
});
test('SRS12: non-editor can search while unsupported DSS stays unavailable', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.controls.editor = false;
  await login(page);
  await page.goto(`${root}/map`);
  await page.getByRole('searchbox', { name: 'Tìm địa điểm' }).fill('Bảo tàng');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await page.getByRole('button', { name: /Bảo tàng provider/ }).click();
  await expect(page.getByRole('article', { name: 'Đang chọn Bảo tàng provider' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Chọn Bảo tàng provider' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Yêu cầu gợi ý' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Áp dụng các thay đổi đã chọn' })).toHaveCount(0);
  expect(model.recommendationRequests).toEqual([]);
  expect(model.writes).toEqual([]);
});
test('SRS12: unsupported DSS cannot duplicate saved Packing even when capability is announced', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.rows.packing_items.push({
    id: id(10),
    trip_id: tripId,
    name: 'Áo mưa',
    quantity: '1',
    unit: null,
    category: null,
    note: null,
    due_at: null,
    assigned_member_id: null,
    status: 'TODO',
    source: 'MANUAL',
    completed_by_user_id: null,
    completed_at: null,
  });
  await login(page);
  await page.goto(`${root}/packing`);
  await expect(page.getByText('Áo mưa', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yêu cầu gợi ý' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Áp dụng các thay đổi đã chọn' })).toHaveCount(0);
  expect(model.recommendationRequests).toEqual([]);
  expect(model.writes).toEqual([]);
  expect(model.rows.packing_items).toHaveLength(1);
});
test('SRS12: unknown Map write blocks Dress after route navigation; original journal is retained', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.controls.unknown = true;
  await login(page);
  await page.goto(`${root}/map`);
  await page.getByRole('button', { name: 'Đặt pin thủ công', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên pin', { exact: true }).fill('Chưa rõ');
  await dialog.getByRole('button', { name: 'Lưu pin thủ công' }).click();
  await expect(dialog.getByText(/Chưa rõ kết quả lưu/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng thêm pin thủ công', exact: true }).click();
  await page.goto(`${root}/dress-code`);
  await expect(page.getByRole('button', { name: 'Tạo trang phục', exact: true })).toBeDisabled();
  expect(model.writes).toHaveLength(1);
});
test('SRS12: recovering a manual pin from its form closes the form without another create', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.controls.unknown = true;
  await login(page);
  await page.goto(`${root}/map`);
  const open = page.getByRole('button', { name: 'Đặt pin thủ công', exact: true });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Thêm pin thủ công', exact: true });
  const name = dialog.getByLabel('Tên pin', { exact: true });
  await name.fill('   ');
  await dialog.getByRole('button', { name: 'Lưu pin thủ công' }).click();
  await expect(name).toBeFocused();
  expect(model.writes).toHaveLength(0);
  await name.fill('Bảo tàng');
  await dialog.getByRole('button', { name: 'Lưu pin thủ công' }).click();
  await expect(dialog.getByText(/Chưa rõ kết quả lưu/)).toBeVisible();
  model.controls.unknown = false;
  await dialog.getByRole('button', { name: 'Đối soát dữ liệu' }).click();
  await dialog.getByRole('button', { name: 'Kiểm tra lại lệnh cũ' }).click();
  await expect(dialog).toHaveCount(0);
  expect(model.writes).toHaveLength(2);
  expect(model.writes[1]).toEqual(model.writes[0]);
  expect(model.rows.selected_locations).toHaveLength(1);
  await open.click();
  await expect(name).toHaveValue('');
});
test('SRS12: narrow editor remains keyboard-accessible and has no automated accessibility violations', async ({
  page,
  gateway,
}, testInfo) => {
  await install(page, gateway);
  await login(page);
  await page.setViewportSize({ width: 402, height: 874 });
  await page.goto(`${root}/dress-code`);
  await page.getByRole('button', { name: 'Tạo trang phục', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual(
    [],
  );
  await page.screenshot({ path: testInfo.outputPath('dress-editor-402.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tạo trang phục', exact: true })).toBeFocused();
});

function place(n: number) {
  return {
    id: id(n),
    trip_id: tripId,
    name: `Địa điểm ${n}`,
    address: null,
    latitude: '16',
    longitude: '108',
    provider: null,
    provider_place_id: null,
    source: 'MANUAL',
    opening_hours: null,
    fetched_at: null,
    metadata: {},
  };
}
test('SRS12: route details and missing-route state never write the Plan', async ({
  page,
  gateway,
}, testInfo) => {
  const model = await install(page, gateway);
  model.rows.selected_locations.push(place(20), {
    ...place(21),
    latitude: '16.05',
    longitude: '108.2',
  });
  for (const [position, location] of model.rows.selected_locations.entries()) {
    model.rows.activities.push({
      id: id(80 + position),
      trip_id: tripId,
      title: `Điểm dừng ${position + 1}`,
      activity_type: 'WALK',
      description: null,
      public_description: null,
      selected_location_id: location.id,
      starts_at: null,
      ends_at: null,
      scheduled_date: '2026-11-01',
      position,
      status: 'TODO',
      source: 'MANUAL',
      created_by_user_id: gateway.profile.id,
      completed_by_user_id: null,
      completed_at: null,
    });
  }
  const tileZooms: number[] = [];
  await page.route('https://maps.geoapify.com/**', (route) => {
    const zoom = /^\/v1\/tile\/osm-carto\/(\d+)\//.exec(new URL(route.request().url()).pathname);
    if (zoom) tileZooms.push(Number(zoom[1]));
    return route.abort();
  });
  await login(page);
  const planRouteRequest = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/travel/route'),
  );
  await page.goto(`${root}/plan`);
  const dayMap = page.getByRole('region', { name: 'Bản đồ lịch trình ngày 1' });
  await expect(dayMap.getByText('1,2 km · 10 phút (ước lượng ô tô)')).toBeVisible();
  expect((await planRouteRequest).postDataJSON().mode).toBe('DRIVING');
  await expect(dayMap.getByRole('combobox', { name: 'Cách di chuyển' })).toHaveCount(0);
  if (process.env.WOLFARI_LEAFLET_TEST === 'true') {
    const map = dayMap.getByRole('region', { name: 'Bản đồ địa điểm' });
    await expect(map).toBeVisible();
    await expect.poll(() => tileZooms.length).toBeGreaterThan(0);
    const zoomBefore = Math.max(...tileZooms);
    await map.hover({ position: { x: 60, y: 60 } });
    // A larger wheel step also clears the initial zoom that loads before fitBounds.
    await page.mouse.wheel(0, -480);
    await expect.poll(() => Math.max(...tileZooms)).toBeGreaterThan(zoomBefore);
  }
  await page.goto(`${root}/map`);
  await page.getByRole('combobox', { name: 'Ngày', exact: true }).click();
  await page.getByRole('option', { name: 'Ngày 1', exact: true }).click();
  await expect(page.getByText(/1,2 km · 10 phút/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('map-route.png'), fullPage: true });
  model.controls.routeMissing = true;
  await page.getByRole('combobox', { name: 'Cách di chuyển', exact: true }).selectOption('WALKING');
  await expect(page.getByText('Đường chim bay — chưa kiểm tra di chuyển')).toBeVisible();
  expect(model.writes).toEqual([]);
});
test('SRS12: maximum saved locations and every linked Activity block unsafe deletion', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.rows.selected_locations.push(...Array.from({ length: 50 }, (_, n) => place(n + 20)));
  model.rows.activities.push({
    id: id(90),
    trip_id: tripId,
    title: 'Chưa xếp giờ nhưng đã gắn địa điểm',
    activity_type: 'WALK',
    description: null,
    public_description: null,
    selected_location_id: id(20),
    starts_at: null,
    ends_at: null,
    scheduled_date: null,
    position: 0,
    status: 'TODO',
    source: 'MANUAL',
    created_by_user_id: gateway.profile.id,
    completed_by_user_id: null,
    completed_at: null,
  });
  await login(page);
  await page.goto(`${root}/map`);
  await expect(page.getByRole('button', { name: 'Đặt pin thủ công', exact: true })).toBeDisabled();
  await page
    .locator('[data-region="place-list"]')
    .getByRole('button')
    .filter({ has: page.getByText('Địa điểm 20', { exact: true }) })
    .click();
  const card = page
    .getByRole('article', { name: 'Đang chọn Địa điểm 20' })
    .filter({ visible: true });
  const toggle = card.getByRole('button', {
    name: 'Bỏ khỏi danh sách địa điểm đã chọn',
    exact: true,
  });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Xóa địa điểm', exact: true })).toHaveCount(0);
  await toggle.hover();
  await expect(page.getByRole('tooltip')).toHaveText(
    'Gỡ địa điểm khỏi lịch trình trước khi bỏ chọn.',
  );

  // The compact detail view keeps the explanation for a place linked to an Activity.
  await page.setViewportSize({ width: 390, height: 900 });
  await page
    .getByRole('complementary', { name: 'Chi tiết địa điểm' })
    .getByRole('button', { name: 'Xóa địa điểm', exact: true })
    .click();
  await expect(
    page.getByText('Gỡ hoặc đổi địa điểm của các Activity sau trước khi xóa:'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Mở lịch trình để chỉnh sửa Activity' }),
  ).toBeVisible();
  expect(model.writes).toEqual([]);
});
test('SRS12: unsupported Dress DSS is never requested even when an expired proposal is available', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.controls.expired = true;
  await login(page);
  await page.goto(`${root}/dress-code`);
  await expect(page.getByRole('heading', { name: 'Chưa có hướng dẫn trang phục' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yêu cầu gợi ý' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Áp dụng các thay đổi đã chọn' })).toHaveCount(0);
  expect(model.recommendationRequests).toEqual([]);
  expect(model.writes).toEqual([]);
});
test('SRS12: non-editor undo respects assignment and completer, archive disables writes', async ({
  page,
  gateway,
}) => {
  const model = await install(page, gateway);
  model.controls.editor = false;
  const item = {
    trip_id: tripId,
    quantity: '1',
    unit: null,
    category: null,
    note: null,
    due_at: null,
    status: 'COMPLETED',
    source: 'MANUAL',
    completed_by_user_id: gateway.profile.id,
    completed_at: '2026-11-01T01:00:00Z',
  };
  model.rows.packing_items.push(
    { ...item, id: id(10), name: 'Của tôi', assigned_member_id: model.trip.current_membership.id },
    { ...item, id: id(11), name: 'Của người khác', assigned_member_id: id(40) },
    { ...item, id: id(12), name: 'Chưa giao', assigned_member_id: null },
  );
  await login(page);
  await page.goto(`${root}/packing`);
  await expect(
    page.getByRole('checkbox', { name: 'Bỏ hoàn thành Của người khác', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole('checkbox', { name: 'Bỏ hoàn thành Chưa giao', exact: true }),
  ).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Bỏ hoàn thành Của tôi', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Hoàn thành Của tôi', exact: true }),
  ).toBeVisible();
  expect(model.writes).toHaveLength(1);
  model.trip.lifecycle = 'ARCHIVED';
  model.trip.archived_at = '2026-11-05T01:00:00Z';
  await page.reload();
  await expect(
    page.getByRole('checkbox', { name: 'Hoàn thành Của tôi', exact: true }),
  ).toBeDisabled();
});
