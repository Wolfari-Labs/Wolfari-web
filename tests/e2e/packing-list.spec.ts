import { expect, test } from '@playwright/test';

const route = '/trips/11111111-1111-4111-8111-111111111111/packing';

test.describe('Packing List preview suggestions', () => {
  test('read-only preview keeps the existing disabled item controls', async ({ page }) => {
    await page.goto(route);
    await page.getByText('Packing preview · Dữ liệu minh họa').click();
    await page.getByLabel('Trạng thái dữ liệu').selectOption('read-only');

    await expect(page.getByRole('button', { name: /Thêm vật dụng/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Đánh dấu Áo khoác mỏng' })).toBeDisabled();
    await page.getByRole('button', { name: 'Thao tác Áo khoác mỏng' }).click();
    await expect(page.getByRole('menuitem', { name: 'Chỉnh sửa' })).toBeDisabled();
    await expect(page.getByRole('menuitem', { name: 'Xóa' })).toBeDisabled();
    await expect(page.getByText('Danh sách hiện chỉ hỗ trợ xem.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Tiến độ đồ đạc' }).getByText('Chỉ xem'),
    ).toHaveCount(0);
  });

  test('desktop opens the right drawer and accepts a suggested item', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(route);
    await expect(page.locator('[data-region="trip-hero"]')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).toHaveCount(0);
    await page.getByRole('button', { name: /Thêm vật dụng/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Thêm vật dụng' });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('combobox', { name: 'Tên vật dụng' }).fill('Áo');
    await expect(drawer.getByRole('listbox')).toBeVisible();
    await drawer.getByRole('option', { name: /Áo mưa/ }).click();
    await expect(drawer.getByRole('combobox', { name: 'Tên vật dụng' })).toHaveValue('Áo mưa');
    await expect(drawer.getByRole('combobox', { name: 'Danh mục' })).toHaveValue('Quần áo');
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth),
    ).resolves.toBeLessThanOrEqual(1440);
  });

  test('mobile keeps custom category suggestion inside the form flow', async ({ page }) => {
    await page.setViewportSize({ width: 402, height: 874 });
    await page.goto(route);
    await page.getByRole('button', { name: /Thêm vật dụng/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Thêm vật dụng' });
    await drawer.getByRole('combobox', { name: 'Danh mục' }).fill('Đồ đi biển');
    await expect(drawer.getByRole('option', { name: '+ Tạo danh mục “Đồ đi biển”' })).toBeVisible();
    await expect(
      page.evaluate(() => document.documentElement.scrollWidth),
    ).resolves.toBeLessThanOrEqual(402);
  });

  test('the category dropdown filters the packing list on desktop and mobile', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(route);
    const category = page
      .getByRole('region', { name: 'Tiến độ đồ đạc' })
      .getByRole('combobox', { name: 'Danh mục', exact: true });
    const menu = page.getByRole('listbox', { name: 'Danh mục' });
    const clothingItem = page.getByText('Áo khoác mỏng', { exact: true });
    const electronicsItem = page.getByText('Điện thoại', { exact: true });

    await expect(category).toHaveText('Danh mục: Tất cả');
    await category.press('ArrowDown');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS('border-radius', '16px');
    await page.keyboard.press('Escape');
    await expect(category).toBeFocused();

    await category.click();
    await menu.getByRole('option', { name: 'Điện tử', exact: true }).click();
    await expect(category).toHaveText('Điện tử');
    await expect(electronicsItem).toBeVisible();
    await expect(clothingItem).toHaveCount(0);

    await page.setViewportSize({ width: 320, height: 720 });
    await category.click();
    await expect(menu).toBeInViewport();
    await menu.getByRole('option', { name: 'Danh mục: Tất cả', exact: true }).click();
    await expect(category).toHaveText('Danh mục: Tất cả');
    await expect(electronicsItem).toBeVisible();
    await expect(clothingItem).toBeVisible();

    const longCategory = 'CategoryWithoutWhitespace'.repeat(3);
    await page.getByRole('button', { name: 'Thêm vật dụng', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'Thêm vật dụng' });
    await drawer.getByRole('combobox', { name: 'Tên vật dụng' }).fill('Túi đựng đồ');
    await drawer.getByRole('combobox', { name: 'Danh mục' }).fill(longCategory);
    await drawer.getByRole('button', { name: 'Thêm vào danh sách' }).click();
    await expect(drawer).toHaveCount(0);
    await category.click();
    const option = menu.getByRole('option', { name: longCategory, exact: true });
    expect(await option.evaluate((element) => element.scrollWidth === element.clientWidth)).toBe(
      true,
    );
    await option.click();
    await expect(category).toHaveText(longCategory);
    await expect(page.getByText('Túi đựng đồ', { exact: true })).toBeVisible();
    await expect(clothingItem).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  test('keeps the last item edit action visible and usable', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(route);
    const action = page.getByRole('button', { name: 'Thao tác Thuốc đau đầu' });
    await action.scrollIntoViewIfNeeded();
    await action.click();
    const edit = page.getByRole('menuitem', { name: 'Chỉnh sửa' });
    await expect(edit).toBeVisible();
    await edit.click();
    await expect(page.getByRole('dialog', { name: 'Chỉnh sửa vật dụng' })).toBeVisible();
  });
});
