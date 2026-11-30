import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

export async function openDropdown(label: string) {
  if (!HTMLElement.prototype.scrollIntoView) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: () => {},
    });
  }
  screen.getByRole('combobox', { name: label }).focus();
  await userEvent.keyboard('{Enter}');
  return screen.findByRole('listbox', { name: label });
}

export async function chooseDropdownOption(label: string, optionName: string) {
  await openDropdown(label);
  const option = await screen.findByRole('option', { name: optionName });
  option.focus();
  await userEvent.keyboard('{Enter}');
}
