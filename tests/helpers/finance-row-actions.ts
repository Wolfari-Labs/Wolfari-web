import type { Locator, Page } from '@playwright/test';

export async function openFinanceRowActions(scope: Locator | Page, name: RegExp = /^Thao tác /) {
  const toggle = scope.getByRole('button', { name });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}
