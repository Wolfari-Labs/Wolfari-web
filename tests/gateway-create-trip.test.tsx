import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { GatewayCreateTripPage } from '../src/features/trips/create/GatewayCreateTripPage';
import { TripRepositoryProvider } from '../src/features/trips/repositories/repository-context';
import { createFixtureTripRepository } from '../src/infrastructure/fixtures/trip.fixture-repository';
import { previewTripId } from '../src/infrastructure/fixtures/trip-catalog';
import type { TripRepository } from '../src/features/trips/repositories/trip.repository';

// Radix scrolls the active option into view when opening a select.
if (!HTMLElement.prototype.scrollIntoView) {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: () => {},
  });
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubEnv('VITE_GEOAPIFY_BROWSER_KEY', '');
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-31T17:00:00Z'));
});
afterEach(() => {
  vi.mocked(Date.now).mockRestore();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function setup(actor = 'actor-A', overrides: Partial<TripRepository> = {}) {
  const createTrip = vi
    .fn<TripRepository['createTrip']>()
    .mockResolvedValue({ status: 'unknown', correlationId: null, retryable: true });
  const repo = { ...createFixtureTripRepository(), createTrip, ...overrides };
  const view = (id: string) => (
    <MemoryRouter>
      <TripRepositoryProvider repository={repo}>
        <GatewayCreateTripPage key={id} actorId={id} />
      </TripRepositoryProvider>
    </MemoryRouter>
  );
  return { ...render(view(actor)), view, createTrip, user: userEvent.setup() };
}
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Tên chuyến đi'), 'Demo riêng');
  fireEvent.change(screen.getByLabelText('Ngày đi'), { target: { value: '01/11/2026' } });
  fireEvent.change(screen.getByLabelText('Ngày về'), { target: { value: '03/11/2026' } });
  expect(screen.getByLabelText('Ngày đi')).toHaveValue('01/11/2026');
}
function timezoneCombobox() {
  return screen.getByRole('combobox', { name: 'Múi giờ' });
}
async function chooseTimezone(user: ReturnType<typeof userEvent.setup>, option: string) {
  timezoneCombobox().focus();
  await user.keyboard('{Enter}');
  const menu = await screen.findByRole('listbox', { name: 'Múi giờ' });
  await user.click(within(menu).getByRole('option', { name: option }));
}
describe('Gateway Create Trip', () => {
  it('blocks typed past dates and offers today in the date picker', async () => {
    const { user, createTrip } = setup();
    fireEvent.change(screen.getByLabelText('Tên chuyến đi'), { target: { value: 'Du lịch Huế' } });
    const start = screen.getByLabelText('Ngày đi');
    const end = screen.getByLabelText('Ngày về');
    fireEvent.change(start, { target: { value: '31/10/2026' } });
    fireEvent.change(end, { target: { value: '31/10/2026' } });
    expect(start).toHaveAccessibleDescription('Ngày đi không thể là ngày trong quá khứ.');
    expect(end).toHaveAccessibleDescription('Ngày về không thể là ngày trong quá khứ.');
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(createTrip).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Lịch khởi hành' }));
    const calendar = screen.getByRole('dialog', { name: 'Lịch khởi hành' });
    expect(within(calendar).getByRole('button', { name: 'Tháng trước' })).toBeDisabled();
    await user.click(within(calendar).getByRole('button', { name: '01/11/2026' }));
    expect(start).toHaveValue('01/11/2026');
    expect(start).not.toHaveAccessibleDescription('Ngày đi không thể là ngày trong quá khứ.');
    expect(end).toHaveAccessibleDescription('Ngày về không thể là ngày trong quá khứ.');
  });

  it('dismisses the destination card without clearing the draft or submitting the form', async () => {
    const { user, createTrip } = setup();
    const mapPreview = within(screen.getByRole('complementary', { name: 'Bản đồ điểm đến' }));
    const destination = screen.getByRole('combobox', { name: 'Điểm đến chính' });
    await user.click(mapPreview.getByRole('button', { name: /^Huế/ }));
    await user.click(mapPreview.getByRole('button', { name: 'Đóng thẻ điểm đến' }));

    expect(mapPreview.queryByText('Điểm đến đã chọn')).not.toBeInTheDocument();
    expect(mapPreview.getByText('Đang xem bản đồ Huế')).toBeInTheDocument();
    expect(mapPreview.getByRole('heading', { name: 'Bản đồ điểm đến' })).toHaveFocus();
    expect(destination).toHaveValue('Huế');
    expect(createTrip).not.toHaveBeenCalled();

    await user.click(mapPreview.getByRole('button', { name: /^Phú Quốc/ }));
    expect(mapPreview.getByText('Điểm đến đã chọn')).toBeInTheDocument();
    await user.click(mapPreview.getByRole('button', { name: /^Huế/ }));
    expect(mapPreview.getByRole('button', { name: 'Đóng thẻ điểm đến' })).toBeVisible();
  });

  it('debounces destination suggestions, discards stale results, and selects through the keyboard', async () => {
    vi.stubEnv('VITE_GEOAPIFY_BROWSER_KEY', 'browser-key-for-tests');
    let respondToFirst!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => {
      respondToFirst = resolve;
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce(
        Response.json({
          results: [
            {
              place_id: 'hoi-an',
              address_line1: 'Phố cổ Hội An',
              address_line2: 'Quảng Nam, Việt Nam',
              lat: 15.88,
              lon: 108.33,
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { user } = setup();
    const destination = screen.getByRole('combobox', { name: 'Điểm đến chính' });
    await user.click(destination);

    vi.useFakeTimers();
    const advance = (ms = 350) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    try {
      fireEvent.change(destination, { target: { value: 'Đ' } });
      await advance();
      expect(fetchMock).not.toHaveBeenCalled();

      fireEvent.change(destination, { target: { value: 'Đà' } });
      await advance(349);
      expect(fetchMock).not.toHaveBeenCalled();
      await advance(1);
      expect(fetchMock).toHaveBeenCalledOnce();
      const firstSignal = fetchMock.mock.calls[0]![1]?.signal;
      expect(firstSignal?.aborted).toBe(false);

      fireEvent.change(destination, { target: { value: 'Hội An' } });
      expect(firstSignal?.aborted).toBe(true);
      await advance();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const query = new URL(String(fetchMock.mock.calls[1]![0])).searchParams;
      expect(query.get('text')).toBe('Hội An');
      expect(query.get('limit')).toBe('5');

      await act(async () => {
        respondToFirst(
          Response.json({
            results: [
              { place_id: 'da-nang', address_line1: 'Sân bay Đà Nẵng', lat: 16.04, lon: 108.2 },
            ],
          }),
        );
      });
      const menu = screen.getByRole('listbox', { name: 'Gợi ý điểm đến' });
      const option = within(menu).getByRole('option', { name: /Phố cổ Hội An/ });
      expect(
        within(menu).queryByRole('option', { name: /Sân bay Đà Nẵng/ }),
      ).not.toBeInTheDocument();
      fireEvent.keyDown(destination, { key: 'ArrowDown' });
      expect(destination).toHaveAttribute('aria-activedescendant', option.id);
      fireEvent.keyDown(destination, { key: 'Enter' });
      expect(destination).toHaveValue('Phố cổ Hội An');
      expect(screen.queryByRole('listbox', { name: 'Gợi ý điểm đến' })).not.toBeInTheDocument();
      await advance();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('focuses invalid fields before making a request and accepts a corrected timezone', async () => {
    const { user, createTrip } = setup();
    expect(screen.getByRole('form', { name: 'Thông tin cơ bản' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Bản đồ điểm đến' })).toBeInTheDocument();
    expect(screen.getByLabelText('Điểm đến chính')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Phong cách chuyến đi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Mẫu chuyến đi' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveFocus();
    expect(screen.getByText('Vui lòng nhập tên chuyến đi.')).toBeInTheDocument();
    expect(createTrip).not.toHaveBeenCalled();

    await fill(user);
    await chooseTimezone(user, 'Múi giờ khác — nhập mã IANA');
    const timezone = screen.getByLabelText('Múi giờ IANA');
    await user.type(timezone, 'Not/A_Timezone');
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(timezone).toHaveFocus();
    expect(screen.getByText('Vui lòng nhập múi giờ IANA hợp lệ.')).toBeInTheDocument();
    expect(createTrip).not.toHaveBeenCalled();

    await chooseTimezone(user, 'Việt Nam — UTC+07:00');
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    await waitFor(() => expect(createTrip).toHaveBeenCalledOnce());
    expect(createTrip.mock.calls[0]![0].intent.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(createTrip.mock.calls[0]![0].intent).toMatchObject({
      startAt: '2026-10-31T17:00:00.000Z',
      endAt: '2026-11-03T17:00:00.000Z',
    });
  });

  it('shows server field errors without discarding the editable draft', async () => {
    const { user, createTrip } = setup();
    createTrip.mockResolvedValueOnce({
      status: 'validation-error',
      fieldErrors: { name: 'Tên đã được sử dụng.', endAt: 'Ngày về chưa hợp lệ.' },
      correlationId: 'trip-create-validation',
    });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(await screen.findByText('Tên đã được sử dụng.')).toBeInTheDocument();
    expect(screen.getByText('Ngày về chưa hợp lệ.')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveFocus();
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('Demo riêng');
    expect(screen.getByLabelText('Tên chuyến đi')).not.toBeDisabled();
    await user.type(screen.getByLabelText('Tên chuyến đi'), ' khác');
    expect(screen.queryByText('Tên đã được sử dụng.')).not.toBeInTheDocument();
  });

  it('validates and submits the supported trip budget as a decimal string', async () => {
    const { user, createTrip } = setup();
    await fill(user);
    const budget = screen.getByLabelText('Ngân sách dự kiến');
    fireEvent.change(budget, { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(budget).toHaveFocus();
    expect(createTrip).not.toHaveBeenCalled();
    fireEvent.change(budget, { target: { value: '999999999999' } });
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    await waitFor(() => expect(createTrip).toHaveBeenCalledOnce());
    expect(createTrip.mock.calls[0]![0].intent.budgetAmount).toBe('999999999999');
  });

  it('isolates drafts between actors in one tab and never imports ownerless legacy drafts', async () => {
    sessionStorage.setItem('wolfari:create-trip:v2', JSON.stringify({ name: 'Private legacy' }));
    const { user, rerender, view } = setup();
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('');
    await fill(user);
    rerender(view('actor-B'));
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('');
    rerender(view('actor-A'));
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('Demo riêng');
    expect(sessionStorage.getItem('wolfari:create-trip:v2')).toBeNull();
  });
  it('freezes and restores the exact uncertain intent across reload', async () => {
    const { user, createTrip, unmount } = setup();
    await fill(user);
    await user.type(screen.getByLabelText('Điểm đến chính'), 'Hội An');
    await user.click(screen.getByRole('button', { name: '3 thành viên' }));
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    await waitFor(() => expect(createTrip).toHaveBeenCalledTimes(1));
    const intent = createTrip.mock.calls[0]![0].intent;
    expect(screen.getByLabelText('Tên chuyến đi')).toBeDisabled();
    expect(intent).toMatchObject({
      startAt: '2026-10-31T17:00:00.000Z',
      endAt: '2026-11-03T17:00:00.000Z',
    });
    expect(intent).not.toHaveProperty('destination');
    expect(intent).not.toHaveProperty('expectedMembers');
    unmount();
    const record = JSON.parse(sessionStorage.getItem('wolfari:create-trip:v3:actor-A')!) as {
      draft: Record<string, string>;
      intent: unknown;
    };
    delete record.draft.budgetAmount;
    sessionStorage.setItem('wolfari:create-trip:v3:actor-A', JSON.stringify(record));
    const next = setup();
    await next.user.click(screen.getByRole('button', { name: 'Thử lại đúng yêu cầu cũ' }));
    expect(next.createTrip.mock.calls[0]![0].intent).toEqual(intent);
  });
  it('keeps a custom IANA timezone and its date serialization across an uncertain retry', async () => {
    const { user, createTrip, unmount } = setup();
    await fill(user);
    await chooseTimezone(user, 'Múi giờ khác — nhập mã IANA');
    await user.type(screen.getByLabelText('Múi giờ IANA'), 'America/New_York');
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    await waitFor(() => expect(createTrip).toHaveBeenCalledOnce());
    const intent = createTrip.mock.calls[0]![0].intent;
    expect(intent).toMatchObject({
      timezone: 'America/New_York',
      startAt: '2026-11-01T04:00:00.000Z',
      endAt: '2026-11-04T05:00:00.000Z',
    });
    unmount();
    const next = setup();
    expect(timezoneCombobox()).toHaveTextContent('Múi giờ khác — nhập mã IANA');
    expect(timezoneCombobox()).toBeDisabled();
    expect(screen.getByLabelText('Múi giờ IANA')).toHaveValue('America/New_York');
    await next.user.click(screen.getByRole('button', { name: 'Thử lại đúng yêu cầu cũ' }));
    expect(next.createTrip.mock.calls[0]![0].intent).toEqual(intent);
  });
  it('uploads the selected cover only after the trip ID is confirmed', async () => {
    const detail = await createFixtureTripRepository().getTrip({
      tripId: previewTripId,
      scenario: 'success',
      signal: new AbortController().signal,
    });
    if (detail.status !== 'ready') throw Error('Fixture unavailable');
    const uploadCover = vi
      .fn<NonNullable<TripRepository['uploadCover']>>()
      .mockResolvedValue(detail.data);
    const { createTrip, user } = setup('actor-A', { uploadCover });
    await fill(user);
    const preset = screen.getByRole('button', { name: 'Chọn ảnh bìa Bầu trời xanh' });
    await user.click(preset);
    const remove = screen.getByRole('button', { name: 'Bỏ ảnh bìa' });
    expect(remove.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    await user.click(remove);
    expect(preset).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Bỏ ảnh bìa' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Chọn ảnh bìa')).toHaveFocus();
    const file = new File(['image'], 'trip-cover.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Chọn ảnh bìa'), file);
    expect(uploadCover).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(uploadCover).not.toHaveBeenCalled();
    const sent = createTrip.mock.calls[0]![0].intent;
    expect(sent).not.toHaveProperty('cover');

    createTrip.mockResolvedValueOnce({
      status: 'created',
      tripId: previewTripId,
      correlationId: null,
    });
    await user.click(screen.getByRole('button', { name: 'Thử lại đúng yêu cầu cũ' }));
    expect(
      await screen.findByRole('dialog', { name: 'Chuyến đi đã sẵn sàng' }),
    ).toBeInTheDocument();
    expect(createTrip.mock.calls[1]![0].intent).toEqual(sent);
    expect(uploadCover).toHaveBeenCalledExactlyOnceWith({
      tripId: previewTripId,
      file,
      signal: expect.any(AbortSignal),
    });
  });
  it('closes a confirmed success with a blank form and no duplicate create request', async () => {
    const { user, createTrip } = setup();
    createTrip.mockResolvedValueOnce({
      status: 'created',
      tripId: 'new-trip',
      correlationId: null,
    });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi đã sẵn sàng' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở chuyến đi/ })).toHaveFocus();
    expect(screen.getByRole('link', { name: /Mở chuyến đi/ })).toHaveAttribute(
      'href',
      '/trips/new-trip',
    );
    await user.click(screen.getByRole('button', { name: 'Đóng thông báo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('');
    expect(screen.getByLabelText('Ngày đi')).toHaveValue('');
    expect(screen.getByLabelText('Ngày về')).toHaveValue('');
    expect(createTrip).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(createTrip).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveFocus();
  });
  it('closes the success dialog with Escape and returns focus to the create action', async () => {
    const { user, createTrip } = setup();
    createTrip.mockResolvedValueOnce({
      status: 'created',
      tripId: 'new-trip',
      correlationId: null,
    });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Tạo chuyến đi' })).toHaveFocus();
    expect(screen.getByLabelText('Tên chuyến đi')).toHaveValue('');
  });
});
