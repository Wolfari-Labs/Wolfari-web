import { expect, type Page } from '@playwright/test';

export async function assertOverviewCardLayout(page: Page, weatherStatus = 'Chưa có dữ liệu') {
  const summaries = page.locator('[data-region="trip-overview-summaries"] > section');
  const itinerary = page.locator('[data-region="trip-overview-itinerary"]');
  const panels = page.locator(
    '[data-region="trip-overview-itinerary"], [data-region="trip-overview-map"]',
  );
  // Web v2: borderless 28px tiles and panels, with separate activity rows.
  for (const card of [...(await summaries.all()), ...(await panels.all())]) {
    await expect(card).toHaveCSS('border-radius', '28px');
    await expect(card).toHaveCSS('border-width', '0px');
  }
  for (const row of await itinerary.locator('ol > li').all()) {
    await expect(row).toHaveCSS('border-radius', '26px');
  }
  const itineraryWidths = await itinerary
    .locator(':scope > div, [role="group"], ol')
    .evaluateAll((elements) =>
      elements.map(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth),
    );
  expect(Math.max(...itineraryWidths)).toBeLessThanOrEqual(1);
  const weather = page.locator('[data-region="trip-overview-weather"]');
  const unavailable = (await weather.getByText(weatherStatus, { exact: true }).boundingBox())!;
  const weatherHeading = (await weather.getByRole('heading').boundingBox())!;
  expect(unavailable.y + unavailable.height).toBeLessThanOrEqual(weatherHeading.y);
  if (page.viewportSize()!.width <= 1100) return;
  // The stat row (day … weather) and the itinerary / map row share their outer edges.
  const day = (await page.locator('[data-region="trip-overview-day"]').boundingBox())!;
  const itineraryBox = (await itinerary.boundingBox())!;
  const weatherBox = (await summaries.last().boundingBox())!;
  const side = (await page
    .locator('[data-region="trip-overview-workspace"] > aside')
    .boundingBox())!;
  await expect(summaries.last()).toHaveAttribute('data-region', 'trip-overview-weather');
  expect(Math.abs(day.x - itineraryBox.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(weatherBox.x + weatherBox.width - side.x - side.width)).toBeLessThanOrEqual(1);
}
