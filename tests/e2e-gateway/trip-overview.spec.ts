import { test, expect } from './gateway-fixture';
import { mockPlan } from './plan-fixture';
import { assertOverviewCardLayout } from '../overview-layout-check';

const tripId = '11111111-1111-4111-8111-111111111111';
const path = `/trips/${tripId}`;
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

test.beforeEach(async ({ page, gateway }) => {
  // Install the base HTTP fixture before per-test routes (Playwright routes are LIFO).
  void gateway;
  await page.route(`**/api/v1/trips/${tripId}/price-watches*`, (route) =>
    route.fulfill({ json: { data: [], meta: { next_cursor: null } } }),
  );
  await page.route('https://maps.geoapify.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile }),
  );
});

for (const [width, height] of [
  [1440, 960],
  [1366, 768],
  [1366, 520],
  [402, 874],
] as const) {
  test(`HTTP mock: overview fits ${width}x${height} with independent runtime panels`, async ({
    page,
    gateway,
  }, info) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    await expect(
      page.locator('[data-region="trip-overview-fund"]').getByText('Chưa bật quỹ nhóm.'),
    ).toBeVisible();
    await expect(page.locator('[data-region="trip-overview-itinerary"]')).toBeVisible();
    await assertOverviewCardLayout(page, 'Chưa có địa điểm có tọa độ');
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      return {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        overflow: main.scrollHeight - main.clientHeight,
      };
    });
    expect(metrics.width).toBeLessThanOrEqual(width);
    // Web v2 (V2-D10): one screen at the Figma frame size; shorter desktop heights scroll inside
    // main and mobile scrolls naturally.
    if (width > 768) expect(metrics.height).toBeLessThanOrEqual(height);
    if (width >= 1101 && height >= 900) expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(
      gateway.calls.filter(
        (call) => call.path.startsWith(`/api/v1/trips/${tripId}/`) && call.method !== 'GET',
      ),
    ).toEqual([]);
    await page.screenshot({ path: info.outputPath(`gateway-overview-${width}x${height}.png`) });
  });
}

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/login?returnTo=' + encodeURIComponent(path));
  await page.getByLabel('Email', { exact: true }).fill('trang@example.com');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(' password with spaces ');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(path);
}

test('HTTP mock: overview map shows saved places, supports zoom and pan, and keeps a full map link', async ({
  page,
  gateway,
}) => {
  test.skip(
    process.env.WOLFARI_LEAFLET_TEST !== 'true',
    'Needs a fake browser key and intercepted tiles.',
  );
  const trip = gateway.trips.find((item) => item.id === tripId)!;
  const { selectedLocations, activities } = await mockPlan(page, gateway);
  const locations = [
    {
      id: '77777777-1111-4111-8111-111111111111',
      name: 'Cầu Rồng',
      latitude: '16.061',
      longitude: '108.227',
    },
    {
      id: '77777777-2222-4222-8222-222222222222',
      name: 'Bãi biển Mỹ Khê',
      latitude: '16.065',
      longitude: '108.247',
    },
  ];
  for (const [index, location] of locations.entries()) {
    selectedLocations.push({
      ...location,
      trip_id: tripId,
      address: null,
      provider: null,
      provider_place_id: null,
      source: 'MANUAL',
      metadata: {},
      fetched_at: null,
      plan_version: trip.plan_version,
    });
    activities[index]!.selected_location_id = location.id;
    activities[index]!.scheduled_date = '2026-11-01';
  }
  const zooms: number[] = [];
  await page.route('https://maps.geoapify.com/**', (route) => {
    const zoom = /^\/v1\/tile\/osm-carto\/(\d+)\//.exec(new URL(route.request().url()).pathname);
    if (zoom) zooms.push(Number(zoom[1]));
    return route.fallback();
  });
  const planResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v1${path}/plan`,
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await signIn(page);
  const snapshot = (await (await planResponse).json()) as { data: { export_revision: number } };
  const panel = page.locator('[data-region="trip-overview-map"]');
  const map = panel.locator('.leaflet-container');
  const zoomIn = map.locator('.leaflet-top.leaflet-right .leaflet-control-zoom-in');
  const zoomOut = map.locator('.leaflet-top.leaflet-right .leaflet-control-zoom-out');
  await expect(map).toBeVisible();
  await expect(map.locator('.leaflet-marker-icon')).toHaveCount(2);
  for (const { name } of locations) {
    await expect(map.locator('.leaflet-marker-icon').and(map.getByTitle(name))).toBeVisible();
  }
  await map.getByTitle(locations[0]!.name).click();
  await expect(panel.getByRole('status')).toHaveText(locations[0]!.name);
  await expect(page).toHaveURL(path);
  await expect(panel.getByText('Minh họa', { exact: true })).toHaveCount(0);
  await expect(zoomOut).toBeVisible();
  await expect.poll(() => zooms.length).toBeGreaterThan(0);
  const initialZoom = Math.max(...zooms);
  await zoomIn.click();
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThan(initialZoom);
  const zoomAfterButton = Math.max(...zooms);
  await map.hover({ position: { x: 48, y: 66 } });
  await page.mouse.wheel(0, -120);
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThan(zoomAfterButton);
  const tileCount = zooms.length;
  await page.mouse.wheel(0, 480);
  await expect.poll(() => zooms.slice(tileCount).some((zoom) => zoom < initialZoom)).toBe(true);
  await expect(page).toHaveURL(path);

  await page.setViewportSize({ width: 402, height: 874 });
  await map.scrollIntoViewIfNeeded();
  await expect(zoomIn).toBeInViewport();
  await expect(zoomOut).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(402);
  await map.click({ position: { x: 48, y: 66 } });
  const pane = map.locator('.leaflet-map-pane');
  const transform = await pane.evaluate((element) => getComputedStyle(element).transform);
  const bounds = (await map.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(bounds.x + 108, bounds.y + 66, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => pane.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(transform);
  await expect(page).toHaveURL(path);
  await panel.getByRole('link', { name: 'Mở bản đồ địa điểm' }).click();
  await expect(page).toHaveURL(`${path}/map`);

  await page.route(`**/api/v1${path}/plan`, (route) =>
    route.fulfill({
      json: {
        ...snapshot,
        data: { ...snapshot.data, export_revision: snapshot.data.export_revision + 1 },
      },
    }),
  );
  await page.goto(path);
  await expect(panel.getByRole('status')).toHaveText('Chưa tải được địa điểm của chuyến đi.');
  await expect(map.locator('.leaflet-marker-icon')).toHaveCount(0);
});

for (const height of [960, 700, 520]) {
  test(`HTTP mock: compact fund and packing progress remain visible at height ${height}`, async ({
    page,
    gateway,
  }, info) => {
    await page.setViewportSize({ width: 1440, height });
    await page.route(`**/api/v1/trips/${tripId}/fund`, (route) =>
      route.fulfill({
        json: {
          data: {
            id: '77777777-1111-4111-8111-111111111111',
            trip_id: tripId,
            holder_user_id: gateway.profile.id,
            currency: 'VND',
            budget_amount: '9000000',
            current_balance: '6250000',
            reserved_refund: '250000',
            available_balance: '6000000',
            status: 'OPEN',
            finance_version: 3,
            closed_at: null,
          },
          meta: { correlation_id: 'overview-fund-mock' },
        },
      }),
    );
    await signIn(page);
    const fund = page.locator('[data-region="trip-overview-fund"]');
    await expect(fund.locator('p')).toHaveCount(2);
    await expect(fund.getByText('6.250.000 ₫', { exact: true })).toBeVisible();
    await expect(fund.getByText('69% ngân sách · 9.000.000 ₫')).toBeVisible();
    await expect(fund.getByText('6.250.000 ₫', { exact: true })).toHaveCSS(
      'color',
      'rgb(31, 42, 68)',
    );
    await expect(fund.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '69');
    // This mock has no packing data, so only the measured fund value draws a track
    // (CONTENT_RULES: no empty progress bars).
    await expect(
      page.locator('[data-region="trip-overview-packing"]').getByRole('progressbar'),
    ).toHaveCount(0);
    for (const region of ['fund']) {
      const panel = page.locator(`[data-region="trip-overview-${region}"]`);
      const bar = panel.getByRole('progressbar');
      await expect(bar).toHaveCSS('height', '8px');
      const bounds = (await panel.boundingBox())!,
        track = (await bar.boundingBox())!;
      expect(track.y + track.height).toBeLessThanOrEqual(bounds.y + bounds.height);
      // Web v2 W04: the track sits in the tile's top row, above the value copy.
      const copy = (await panel.locator('p').first().boundingBox())!;
      expect(copy.y - track.y - track.height).toBeGreaterThanOrEqual(8);
      expect(copy.y + copy.height).toBeLessThanOrEqual(bounds.y + bounds.height);
      expect(
        await bar.evaluate((el) => {
          const parent = el.parentElement!;
          return parent.scrollHeight - parent.clientHeight;
        }),
      ).toBeLessThanOrEqual(1);
    }
    const fare = page.locator('[data-region="trip-overview-fare"]');
    const emptyCopy = fare.getByText('Tạo theo dõi giá →', { exact: true });
    await expect(emptyCopy).toBeVisible();
    await expect(fare.getByText('Chưa có dữ liệu', { exact: true })).toBeVisible();
    const fareBox = (await fare.boundingBox())!,
      copyBox = (await emptyCopy.boundingBox())!;
    expect(copyBox.y + copyBox.height).toBeLessThanOrEqual(fareBox.y + fareBox.height);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: info.outputPath(`overview-fund-${height}.png`) });
    await expect(fund.getByRole('link')).toHaveAttribute('href', `${path}/fund`);
  });
}

test('HTTP mock: fare read failure stays an error, retry gives the concise empty state', async ({
  page,
}) => {
  let failing = true;
  await page.route(`**/api/v1/trips/${tripId}/price-watches*`, (route) =>
    failing
      ? route.fulfill({
          status: 503,
          json: {
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Retry', retryable: true },
            meta: { correlation_id: 'overview-fare-mock' },
          },
        })
      : route.fulfill({ json: { data: [], meta: { next_cursor: null } } }),
  );
  await signIn(page);
  const fare = page.locator('[data-region="trip-overview-fare"]');
  await expect(fare.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toBeVisible();
  await expect(fare.getByText('Chưa có dữ liệu', { exact: true })).toHaveCount(0);
  failing = false;
  await fare.getByRole('button', { name: 'Tải lại' }).click();
  await expect(page).toHaveURL(path);
  await expect(fare.getByText('Chưa có dữ liệu', { exact: true })).toBeVisible();
  await expect(fare.getByText('Tạo theo dõi giá →', { exact: true })).toBeVisible();
  await fare.click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(`${path}/price-watch`);
});

test('HTTP mock: existing fare watches are not reported as empty or as live prices', async ({
  page,
  gateway,
}) => {
  await page.route(`**/api/v1/trips/${tripId}/price-watches*`, (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: '99999999-3333-4333-8333-333333333333',
            trip_id: tripId,
            user_id: gateway.profile.id,
            status: 'ACTIVE',
            status_reason: null,
            version: 2,
            expires_at: '2030-01-01T00:00:00Z',
            threshold_price: '9007199254740993',
            normalized_query: {
              transport_type: 'FLIGHT',
              provider: 'MOCK_FLIGHT',
              origin: 'DAD',
              destination: 'SGN',
              departure_date: '2029-01-02',
              departure_at: '2029-01-02T09:00:00Z',
              return_date: null,
              journey_type: 'ONE_WAY',
              passengers: { adults: 1, children: 0, infants: 0 },
              cabin_class: 'ECONOMY',
              currency: 'VND',
            },
          },
        ],
        meta: { next_cursor: 'more-watches' },
      },
    }),
  );
  await signIn(page);
  const fare = page.locator('[data-region="trip-overview-fare"]');
  await expect(fare.getByText('1+ mục', { exact: true })).toBeVisible();
  await expect(fare.getByText('Nguồn giá · giá mô phỏng')).toBeVisible();
  // Provider codes such as MOCK_FLIGHT stay out of the UI copy.
  await expect(fare.getByText(/MOCK_FLIGHT/)).toHaveCount(0);
  await expect(fare.getByText('Chưa có dữ liệu', { exact: true })).toHaveCount(0);
  await expect(fare.getByText(/9007199254740993|₫/)).toHaveCount(0);
});

test('HTTP mock: overview retains source regions and isolates Plan, Fund and Members results', async ({
  page,
  gateway,
}) => {
  gateway.failures.set(`GET /api/v1/trips/${tripId}/plan`, 503);
  gateway.failures.set(`GET /api/v1/trips/${tripId}/members`, 503);
  await signIn(page);

  const overview = page.locator('[data-flow="trip-overview"]');
  await expect(overview.getByRole('heading', { name: 'Đà Nẵng Gateway' })).toBeVisible();
  await expect(overview.locator('[data-region="trip-overview-summaries"] > section')).toHaveCount(
    4,
  );
  await expect(overview.locator('[data-region="trip-overview-workspace"] > *')).toHaveCount(3);
  const plan = overview.locator('[data-region="trip-overview-itinerary"]');
  const fund = overview.locator('[data-region="trip-overview-fund"]');
  const packing = overview.locator('[data-region="trip-overview-packing"]');
  const map = overview.locator('[data-region="trip-overview-map"]');
  const fare = overview.locator('[data-region="trip-overview-fare"]');
  await expect(plan.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toBeVisible();
  await expect(packing.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toBeVisible();
  await expect(fund.getByText('Chưa bật quỹ nhóm.')).toBeVisible();
  await expect(fund.getByRole('link', { name: 'Ngân sách / Quỹ nhóm' })).toHaveAttribute(
    'href',
    `${path}/fund`,
  );
  await expect(map.getByRole('link', { name: 'Mở bản đồ địa điểm' })).toHaveAttribute(
    'href',
    `${path}/map`,
  );
  await expect(fare.getByRole('link', { name: 'Theo dõi giá vé' })).toHaveAttribute(
    'href',
    `${path}/price-watch`,
  );
  await expect(fare.getByText('Chưa khả dụng')).toHaveCount(0);
  await expect(fare.getByText('Chưa có dữ liệu', { exact: true })).toBeVisible();
  await expect(overview.getByText('Không thể tải danh sách thành viên.')).toBeVisible();
  await expect(plan.getByText('0 hoạt động')).toHaveCount(0);
  await expect(packing.getByText('0/0 món')).toHaveCount(0);

  const fundReadsBeforeRetry = gateway.calls.filter(
    (call) => call.path === `/api/v1/trips/${tripId}/fund`,
  );
  expect(fundReadsBeforeRetry.length).toBeGreaterThan(0);

  gateway.failures.delete(`GET /api/v1/trips/${tripId}/plan`);
  gateway.failures.delete(`GET /api/v1/trips/${tripId}/members`);
  await plan.getByRole('button', { name: 'Tải lại' }).click();
  await overview.getByRole('button', { name: 'Tải lại thành viên' }).click();
  await expect(plan.getByText('Chưa có hoạt động trong ngày này.')).toBeVisible();
  await expect(packing.getByText('0/0 món')).toBeVisible();
  // An empty list is not a measured 0%: no progress bar until items exist.
  await expect(packing.getByRole('progressbar')).toHaveCount(0);
  await expect(overview.getByText('Đã tải 2 thành viên ở trang đầu.')).toBeVisible();
  await expect(overview.getByRole('link', { name: 'Thành viên', exact: true })).toBeVisible();
  expect(gateway.calls.filter((call) => call.path === `/api/v1/trips/${tripId}/fund`)).toHaveLength(
    fundReadsBeforeRetry.length,
  );
});

test('HTTP mock: Trip read error does not masquerade as a permission denial or trigger panel reads', async ({
  page,
  gateway,
}) => {
  gateway.failures.set(`GET /api/v1/trips/${tripId}`, 503);
  await signIn(page);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Chưa thể tải nội dung' })).toBeVisible();
  await expect(main.getByText('Bạn không có quyền truy cập')).toHaveCount(0);
  await expect(page.locator('[data-flow="trip-overview"]')).toHaveCount(0);
  expect(
    gateway.calls.filter((call) =>
      ['/plan', '/members', '/fund'].some(
        (suffix) => call.path === `/api/v1/trips/${tripId}${suffix}`,
      ),
    ),
  ).toHaveLength(0);
});
