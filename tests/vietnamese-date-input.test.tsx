import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { VietnameseDateInput } from '../src/shared/components/VietnameseDateInput';
import { validCalendarDate } from '../src/shared/lib/calendar';

function Example({
  initial = '',
  min = '2026-01-01',
  max,
}: {
  initial?: string;
  min?: string;
  max?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <VietnameseDateInput
        id="date"
        label="Ngày đi"
        pickerLabel="Lịch khởi hành"
        value={value}
        onValueChange={setValue}
        min={min}
        {...(max ? { max } : {})}
      />
      <output data-testid="value">{value}</output>
      <output data-testid="valid">{String(validCalendarDate(value))}</output>
      <button type="button">Tiếp tục</button>
    </>
  );
}

it('formats digits as a Vietnamese date and keeps ISO values when editing or clearing', async () => {
  const user = userEvent.setup();
  render(<Example initial="2026-12-05" />);
  const field = screen.getByLabelText('Ngày đi');
  expect(field).toHaveValue('05/12/2026');
  await user.clear(field);
  await user.type(field, '13112026');
  expect(field).toHaveValue('13/11/2026');
  expect(screen.getByTestId('value')).toHaveTextContent('2026-11-13');
  await user.clear(field);
  await user.paste('05/12/2026');
  expect(field).toHaveValue('05/12/2026');
  expect(screen.getByTestId('value')).toHaveTextContent('2026-12-05');
  fireEvent.change(field, { target: { value: '2026-12-06' } });
  expect(field).toHaveValue('06/12/2026');
  expect(screen.getByTestId('value')).toHaveTextContent('2026-12-06');
  await user.clear(field);
  expect(screen.getByTestId('value')).toBeEmptyDOMElement();
});

it('preserves invalid and partial input for validation rather than rolling dates over', async () => {
  const user = userEvent.setup();
  render(<Example />);
  const field = screen.getByLabelText('Ngày đi');
  await user.type(field, '31022026');
  expect(field).toHaveValue('31/02/2026');
  expect(screen.getByTestId('valid')).toHaveTextContent('false');
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('alert')).toHaveTextContent('Ngày không hợp lệ.');
  expect(field).toHaveAccessibleDescription(/Ngày không hợp lệ\./);
  await user.clear(field);
  await user.type(field, '29022028');
  expect(screen.getByTestId('valid')).toHaveTextContent('true');
  expect(field).not.toHaveAttribute('aria-invalid', 'true');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.clear(field);
  await user.type(field, '29022');
  expect(field).toHaveValue('29/02/2');
  expect(screen.getByTestId('valid')).toHaveTextContent('false');
  await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('alert')).toHaveTextContent('Ngày không hợp lệ.');
});

it('opens the calendar from the text field and restricts selection to the supplied ISO bounds', async () => {
  const user = userEvent.setup();
  render(<Example initial="2026-12-15" min="2026-12-14" max="2026-12-17" />);
  const field = screen.getByLabelText('Ngày đi');
  await user.click(field);
  const calendar = within(await screen.findByRole('dialog', { name: 'Lịch khởi hành' }));
  expect(calendar.getByRole('button', { name: '13/12/2026' })).toBeDisabled();
  expect(calendar.getByRole('button', { name: '14/12/2026' })).toBeEnabled();
  expect(calendar.getByRole('button', { name: '18/12/2026' })).toBeDisabled();
  await user.click(calendar.getByRole('button', { name: '17/12/2026' }));
  expect(field).toHaveValue('17/12/2026');
  expect(screen.getByTestId('value')).toHaveTextContent('2026-12-17');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
