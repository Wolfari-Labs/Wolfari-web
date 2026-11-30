import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { useRuntimeServices } from '../src/app/gateway-context';
import { ApiError } from '../src/infrastructure/http/api-error';
import { NotificationCenterPage } from '../src/features/notifications/NotificationCenter';
import NotificationInbox from '../src/features/notifications/NotificationInbox';
import { NotificationPreferences } from '../src/features/notifications/NotificationPreferences';
import { TripRepositoryProvider } from '../src/features/trips/repositories/repository-context';
import { fixtureTripCatalog } from '../src/infrastructure/fixtures/trip-catalog';
import { createFixtureTripRepository } from '../src/infrastructure/fixtures/trip.fixture-repository';

vi.mock('../src/app/gateway-context', () => ({ useRuntimeServices: vi.fn() }));

const initial = {
  push_enabled: false,
  email_enabled: true,
  group_overrides: { PRICE: { email: false } },
  version: 2,
} as const;

function mount(element: React.ReactNode, notifications: object) {
  vi.mocked(useRuntimeServices).mockReturnValue({
    notifications,
  } as ReturnType<typeof useRuntimeServices>);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CP10 notification outcome and recovery', () => {
  it('names and opens readable trips across notification types while preserving pending invitations', async () => {
    const trip = fixtureTripCatalog[0]!;
    const { id: tripId, name } = trip;
    const viewerId = 'viewer-a';
    const unavailableTripId = '77777777-3333-4333-8333-333333333333';
    const incoming = {
      type: 'TRIP_INVITATION',
      title: 'Lời mời chuyến đi',
      body: 'Bạn có lời mời tham gia chuyến đi.',
      sourceId: null,
      createdAt: '2026-10-29T10:00:00Z',
      readAt: null,
    };
    const accepted = {
      ...incoming,
      type: 'INVITATION_ACCEPTED',
      title: 'Thành viên mới',
      body: 'Một người vừa nhận lời mời và tham gia chuyến đi.',
      tripId,
    };
    const tripNotices = [
      { id: 'due-soon', type: 'CONTRIBUTION_DUE_SOON', title: 'Sắp đến hạn góp quỹ' },
      { id: 'contribution', type: 'CONTRIBUTION_REQUESTED', title: 'Yêu cầu đóng góp' },
      { id: 'incoming-visible', type: 'TRIP_INVITATION', title: 'Lời mời cho chuyến đã tham gia' },
    ];
    const maskedTitle = 'Thông báo không còn khả dụng';
    const tripRepository = createFixtureTripRepository({
      viewerId,
      records: [{ ...trip, currentMembership: { ...trip.currentMembership, userId: viewerId } }],
    });
    const getTrip = vi.spyOn(tripRepository, 'getTrip');
    mount(
      <TripRepositoryProvider repository={tripRepository}>
        <Routes>
          <Route element={<Outlet context={{ viewer: { id: viewerId } }} />}>
            <Route index element={<NotificationCenterPage />} />
          </Route>
        </Routes>
      </TripRepositoryProvider>,
      {
        list: vi.fn().mockResolvedValue({
          items: [
            { ...incoming, id: 'incoming-redacted', tripId: null },
            ...tripNotices.map((notice) => ({ ...incoming, ...notice, tripId })),
            {
              ...incoming,
              id: 'joined',
              type: 'MEMBER_JOINED',
              title: 'Đã tham gia chuyến đi',
              tripId,
            },
            { ...accepted, id: 'accepted' },
            { ...accepted, id: 'accepted-again' },
            { ...accepted, id: 'accepted-unavailable', tripId: unavailableTripId },
            {
              ...accepted,
              id: 'accepted-redacted',
              title: maskedTitle,
              body: 'Nội dung này không còn khả dụng theo quyền hiện tại.',
              tripId: null,
            },
          ],
          nextCursor: null,
        }),
      },
    );

    const descriptions = await screen.findAllByText(
      `Một thành viên đã tham gia chuyến đi “${name}”.`,
    );
    expect(descriptions).toHaveLength(2);
    for (const description of descriptions) {
      expect(
        within(description.closest('li')!).getByRole('link', { name: 'Xem chuyến đi' }),
      ).toHaveAttribute('href', `/trips/${tripId}`);
    }
    for (const notice of tripNotices) {
      const row = within(screen.getByText(notice.title).closest('li')!);
      expect(row.getByText(`Chuyến đi · ${name}`)).toBeVisible();
      expect(row.getByRole('link', { name: 'Xem chuyến đi' })).toHaveAttribute(
        'href',
        `/trips/${tripId}`,
      );
    }
    const joined = within(screen.getByText('Đã tham gia chuyến đi').closest('li')!);
    expect(joined.getByText(`Bạn đã tham gia chuyến đi “${name}”.`)).toBeVisible();
    expect(joined.getByRole('link', { name: 'Xem chuyến đi' })).toHaveAttribute(
      'href',
      `/trips/${tripId}`,
    );
    expect(screen.getByText(accepted.body)).toBeVisible();
    expect(within(screen.getByText(maskedTitle).closest('li')!).queryByRole('link')).toBeNull();
    expect(screen.getByRole('link', { name: 'Xem lời mời' })).toHaveAttribute(
      'href',
      '/invitations',
    );
    expect(getTrip).toHaveBeenCalledTimes(2);
    expect(getTrip.mock.calls.map(([request]) => request.tripId)).toEqual([
      tripId,
      unavailableTripId,
    ]);
  });

  it('keeps a preferences draft editable after a definite rejection', async () => {
    const user = userEvent.setup();
    const save = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('Rejected', 'http', 400, 'VALIDATION_ERROR', null, false))
      .mockResolvedValueOnce({ ...initial, email_enabled: false, version: 3 });
    mount(<NotificationPreferences actor="viewer-a" />, {
      preferences: vi.fn().mockResolvedValue(initial),
      save,
    });
    await user.click(await screen.findByRole('switch', { name: 'Cho phép email' }));
    const button = screen.getByRole('button', { name: 'Lưu tùy chọn' });
    await user.click(button);
    expect(await screen.findByText(/Yêu cầu bị từ chối/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Cho phép email' })).not.toBeChecked();
    expect(button).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Tải lại và dùng tùy chọn hiện tại' })).toBeNull();
    await user.click(button);
    expect(await screen.findByText('Đã lưu tùy chọn thông báo.')).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ email_enabled: false, version: 2 }),
      expect.any(AbortSignal),
    );
  });

  it('requires reconciliation after an uncertain preferences save', async () => {
    const user = userEvent.setup();
    const preferences = vi.fn().mockResolvedValue(initial);
    const save = vi
      .fn()
      .mockRejectedValue(
        new ApiError('Unavailable', 'http', 503, 'SERVICE_UNAVAILABLE', null, true),
      );
    mount(<NotificationPreferences actor="viewer-a" />, { preferences, save });
    await user.click(await screen.findByRole('switch', { name: 'Cho phép email' }));
    await user.click(screen.getByRole('button', { name: 'Lưu tùy chọn' }));
    expect(await screen.findByText(/Chưa xác nhận được kết quả/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Cho phép email' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Lưu tùy chọn' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tải lại và dùng tùy chọn hiện tại' }));
    expect(await screen.findByText(/Đã tải tùy chọn hiện tại/)).toBeInTheDocument();
    expect(preferences).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Lưu tùy chọn' })).toBeEnabled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reconciles an uncertain read before permitting another mark-read command', async () => {
    const user = userEvent.setup();
    let readAt: string | null = null;
    const item = {
      id: '99999999-1111-4111-8111-111111111111',
      type: 'PLAN_UPDATED',
      title: 'Lịch trình có cập nhật',
      body: 'Mở chuyến đi để xem chi tiết.',
      tripId: null,
      sourceId: null,
      createdAt: '2026-10-29T10:00:00Z',
    };
    const list = vi.fn(async () => ({ items: [{ ...item, readAt }], nextCursor: null }));
    const read = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('Timeout', 'network', null, null, null, true));
    mount(<NotificationInbox actor="viewer-a" onNavigate={() => {}} />, { list, read });
    await user.click(await screen.findByRole('button', { name: 'Đánh dấu đã đọc' }));
    expect(await screen.findByText(/Chưa xác nhận được trạng thái đã đọc/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đánh dấu đã đọc' })).toBeDisabled();
    readAt = '2026-10-29T11:00:00Z';
    await user.click(screen.getByRole('button', { name: 'Tải lại danh sách' }));
    expect(await screen.findByText('Lịch trình có cập nhật')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đánh dấu đã đọc' })).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
