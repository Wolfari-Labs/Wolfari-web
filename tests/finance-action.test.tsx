import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { webcrypto } from 'node:crypto';
import { FinanceAction } from '../src/features/fund/components/FinanceAction';
import { FinanceDraftContext } from '../src/features/fund/components/FinanceDraftContext';
import { createCommandCoordinator } from '../src/infrastructure/operations/command-coordinator';
import type { GatewayHttpClient } from '../src/infrastructure/http/http-client';
import { ApiError } from '../src/infrastructure/http/api-error';
const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  trip = '11111111-1111-4111-8111-111111111111',
  fund = '77777777-1111-4111-8111-111111111111';
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});
it('never submits a replacement from the same form after recovery succeeds', async () => {
  const client = {
    read: vi.fn<GatewayHttpClient['read']>(),
    write: vi.fn<GatewayHttpClient['write']>(),
  };
  client.write.mockRejectedValueOnce(
    new ApiError('Lost response', 'network', null, null, null, false),
  );
  client.write.mockResolvedValueOnce({ status: 201, data: {}, correlationId: null });
  const session = createCommandCoordinator(client, (value) => value, sessionStorage).forScope(
    actor,
    trip,
  );
  render(
    <FinanceAction
      label="Tạo đề nghị chi"
      session={session}
      definition={{
        kind: 'expense-create',
        actorId: actor,
        tripId: trip,
        fundId: fund,
        body: { expected_finance_version: 1 },
      }}
      fields={[
        { key: 'title', label: 'Tên khoản chi', required: true },
        { key: 'amount', label: 'Số tiền VND', required: true },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Tạo đề nghị chi' }));
  fireEvent.change(screen.getByLabelText('Tên khoản chi'), { target: { value: 'Chi TEST' } });
  fireEvent.change(screen.getByLabelText('Số tiền VND'), { target: { value: '100000' } });
  fireEvent.submit(screen.getByRole('form'));
  await waitFor(() => expect(screen.getByText(/Chưa xác nhận được kết quả/)).toBeVisible());
  expect(screen.queryByRole('button', { name: 'Kiểm tra lại kết quả' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Gửi lại đúng yêu cầu' }));
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  expect(screen.queryByText('Đã hoàn tất thao tác.')).not.toBeInTheDocument();
  expect(client.write).toHaveBeenCalledTimes(2);
  expect(client.write.mock.calls[0]?.[1].idempotencyKey).toBe(
    client.write.mock.calls[1]?.[1].idempotencyKey,
  );
});

it('expands one form inline and keeps its draft until discard is confirmed', async () => {
  const user = userEvent.setup();
  const write = vi.fn<GatewayHttpClient['write']>();
  const session = createCommandCoordinator(
    { read: vi.fn<GatewayHttpClient['read']>(), write },
    (value) => value,
    sessionStorage,
  ).forScope(actor, trip);
  const definition = {
    kind: 'expense-create',
    actorId: actor,
    tripId: trip,
    fundId: fund,
    body: { expected_finance_version: 1 },
  } as const;

  function Actions() {
    const [activeId, setActiveId] = useState<string | null>(null);
    return (
      <FinanceDraftContext.Provider value={{ activeId, setActiveId }}>
        <FinanceAction
          label="Tạo đề nghị chi"
          session={session}
          definition={definition}
          fields={[{ key: 'title', label: 'Tên khoản chi', required: true }]}
        />
        <FinanceAction label="Thao tác khác" session={session} definition={definition} />
      </FinanceDraftContext.Provider>
    );
  }

  render(<Actions />);
  const trigger = screen.getByRole('button', { name: /^Tạo đề nghị chi$/ });
  const other = screen.getByRole('button', { name: 'Thao tác khác' });
  await user.click(trigger);
  const section = screen.getByRole('region', { name: 'Tạo đề nghị chi' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-controls', section.id);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(within(section).getByRole('heading')).toHaveFocus();
  expect(other).toBeDisabled();

  const title = within(section).getByLabelText('Tên khoản chi');
  await user.type(title, 'Chi TEST');
  await user.keyboard('{Escape}');
  const confirmation = screen.getByRole('alertdialog', { name: 'Đóng biểu mẫu?' });
  const keepEditing = within(confirmation).getByRole('button', { name: 'Tiếp tục nhập' });
  expect(keepEditing).toHaveFocus();
  await user.click(keepEditing);
  expect(confirmation).not.toBeInTheDocument();
  expect(title).toHaveValue('Chi TEST');

  const close = within(section).getByRole('button', { name: 'Đóng biểu mẫu' });
  await waitFor(() => expect(close).toHaveFocus());
  await user.click(close);
  await user.click(
    within(screen.getByRole('alertdialog', { name: 'Đóng biểu mẫu?' })).getByRole('button', {
      name: 'Đóng biểu mẫu',
    }),
  );
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(other).toBeEnabled();
  expect(write).not.toHaveBeenCalled();
});
