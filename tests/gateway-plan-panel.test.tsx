import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '../src/app/providers';
import { GatewayPlanPanel } from '../src/features/plan/components/GatewayPlanPanel';
import { createFixturePlanRepository } from '../src/infrastructure/fixtures/plan.fixture-repository';
import { createFixtureTripRepository } from '../src/infrastructure/fixtures/trip.fixture-repository';
import { createFixtureShellRepository } from '../src/infrastructure/fixtures/shell.fixture-repository';
import { previewTripId } from '../src/infrastructure/fixtures/trip-catalog';
import type {
  PlanCommandResult,
  PlanRepository,
  PlanViewModel,
} from '../src/features/plan/model/plan';

// jsdom does not implement media queries; real responsive planner behavior is
// exercised by Gateway Chromium tests at desktop, tablet and narrow widths.
beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(min-width: 1201px)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function setup(options: { member?: boolean; archived?: boolean } = {}) {
  const tripRepository = createFixtureTripRepository();
  const planRepository = createFixturePlanRepository();
  const input = {
    tripId: previewTripId,
    scenario: 'success' as const,
    signal: new AbortController().signal,
  };
  const [p, t] = await Promise.all([planRepository.getPlan(input), tripRepository.getTrip(input)]);
  if (p.status !== 'ready' || t.status !== 'ready') throw Error('fixture missing');
  const trip = { ...t.data, archivedAt: options.archived ? '2026-01-01T00:00:00Z' : null };
  const base = p.data.activities[0]!;
  const plan: PlanViewModel = {
    ...p.data,
    permissions: { canRead: true, canEdit: !options.member, canComplete: true },
    activities: [
      {
        ...base,
        id: 'todo',
        title: 'Todo activity',
        position: 0,
        scheduledDate: null,
        startsAt: null,
        endsAt: null,
      },
      {
        ...base,
        id: 'mine',
        title: 'My completed',
        position: 1,
        scheduledDate: null,
        startsAt: null,
        endsAt: null,
        status: 'COMPLETED',
        completedByUserId: trip.currentMembership.userId,
      },
      {
        ...base,
        id: 'theirs',
        title: 'Their completed',
        position: 2,
        scheduledDate: null,
        startsAt: null,
        endsAt: null,
        status: 'COMPLETED',
        completedByUserId: 'other-user',
      },
    ],
  };
  const success = { status: 'success' as const, data: base, correlationId: null };
  const create = vi.fn<NonNullable<PlanRepository['createActivity']>>().mockResolvedValue(success);
  const update = vi.fn<NonNullable<PlanRepository['updateActivity']>>().mockResolvedValue(success);
  const complete = vi
    .fn<NonNullable<PlanRepository['setActivityCompletion']>>()
    .mockResolvedValue(success);
  const remove = vi.fn<NonNullable<PlanRepository['deleteActivity']>>().mockResolvedValue({
    status: 'success',
    data: { planVersion: 2, exportRevision: 2 },
    correlationId: null,
  });
  const reorder = vi.fn<NonNullable<PlanRepository['reorderActivities']>>().mockResolvedValue({
    status: 'success',
    data: { planVersion: 2, exportRevision: 2 },
    correlationId: null,
  });
  const repo = {
    ...planRepository,
    createActivity: create,
    updateActivity: update,
    setActivityCompletion: complete,
    deleteActivity: remove,
    reorderActivities: reorder,
  };
  const refresh = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const busy = vi.fn();
  const view = (value = plan) => (
    <Providers
      repository={createFixtureShellRepository()}
      tripRepository={tripRepository}
      planRepository={repo}
    >
      <GatewayPlanPanel trip={trip} plan={value} refresh={refresh} onBusyChange={busy} />
    </Providers>
  );
  const rendered = render(view());
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Tất cả' }));
  return {
    user,
    plan,
    trip,
    create,
    update,
    complete,
    remove,
    reorder,
    refresh,
    busy,
    rerender: (value: PlanViewModel) => rendered.rerender(view(value)),
  };
}
const item = (title: string) => within(screen.getByRole('listitem', { name: title }));
const add = () => screen.getByRole('button', { name: 'Thêm hoạt động' });
async function openManualCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(add());
  const trigger = screen.getByRole('button', { name: 'Tạo hoạt động thủ công' });
  await user.click(trigger);
  return trigger;
}
const save = () => screen.getByRole('button', { name: 'Lưu' });

describe('Gateway Plan controls', () => {
  it('opens and closes the selected-place pool without writing, then returns focus', async () => {
    const { user, create, update, complete, remove, reorder, refresh } = await setup();
    expect(screen.queryByLabelText('Tùy chọn lịch trình')).not.toBeInTheDocument();
    await user.click(add());
    const pool = within(
      screen.getByRole('region', { name: 'Địa điểm và hoạt động chưa xếp ngày' }),
    );
    expect(pool.getByRole('heading', { name: 'Chưa xếp lịch' })).toBeInTheDocument();
    const reload = pool.getByRole('button', { name: 'Tải lại lịch trình' });
    expect(reload).toHaveTextContent(/^$/);
    expect(pool.queryByText('Tải lại để đối chiếu')).not.toBeInTheDocument();
    expect(pool.queryByText('Chi tiết đồng bộ')).not.toBeInTheDocument();
    expect(pool.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Thêm hoạt động' })).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    await user.click(reload);
    expect(refresh).toHaveBeenCalledTimes(1);
    await user.click(pool.getByRole('button', { name: 'Đóng danh sách hoạt động' }));
    expect(screen.queryByRole('heading', { name: 'Chưa xếp lịch' })).not.toBeInTheDocument();
    await waitFor(() => expect(add()).toHaveFocus());
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(reorder).not.toHaveBeenCalled();
  });
  it('opens the approved centered activity dialog with every Gateway field and returns focus', async () => {
    const { user } = await setup();
    const trigger = await openManualCreate(user);
    const dialog = screen.getByRole('dialog', { name: 'Thêm hoạt động' });
    for (const label of [
      'Tên hoạt động',
      'Ngày bắt đầu hoặc ngày chưa có giờ',
      'Giờ bắt đầu',
      'Giờ kết thúc',
      'Ngày kết thúc (nếu có giờ)',
      'Địa điểm',
      'Loại hoạt động',
      'Mô tả',
      'Mô tả công khai',
    ]) {
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    }
    expect(within(dialog).getByLabelText('Tên hoạt động')).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Hủy chỉnh sửa' }));
    expect(screen.queryByRole('dialog', { name: 'Thêm hoạt động' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
  it('reconciles an unknown create and retries the exact intent before closing the form', async () => {
    const { user, create, refresh, plan } = await setup();
    create.mockResolvedValueOnce({
      status: 'error',
      error: { code: 'SERVICE_UNAVAILABLE', retryable: true, correlationId: 'unknown-create' },
    });
    create.mockResolvedValueOnce({
      status: 'success',
      data: plan.activities[0]!,
      correlationId: 'confirmed',
    });
    await openManualCreate(user);
    await user.type(screen.getByLabelText('Tên hoạt động'), 'Uncertain stop');
    await user.click(save());
    expect(create).toHaveBeenCalledTimes(1);
    const original = create.mock.calls[0]![0];
    expect(save()).toBeDisabled();
    expect(screen.getByLabelText('Tên hoạt động')).toHaveValue('Uncertain stop');
    const retry = screen.getByRole('button', { name: 'Thử lại đúng yêu cầu cũ' });
    expect(retry).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tải lại để đối chiếu' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(retry).toBeEnabled();
    expect(save()).toBeDisabled();
    await user.click(retry);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]![0]).toMatchObject({
      tripId: original.tripId,
      activity: original.activity,
      expectedPlanVersion: original.expectedPlanVersion,
      idempotencyKey: original.idempotencyKey,
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đóng danh sách hoạt động' }));
    expect(add()).toBeEnabled();
    expect(screen.queryByText('Đã lưu thay đổi.')).not.toBeInTheDocument();
    expect(screen.queryByText('Đang lưu thay đổi…')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Thử lại đúng yêu cầu cũ' }),
    ).not.toBeInTheDocument();
  }, 15000);
  it('allows members to complete and reopen only their own completion', async () => {
    const { user, complete } = await setup({ member: true });
    expect(screen.queryByRole('button', { name: 'Thêm hoạt động' })).not.toBeInTheDocument();
    expect(
      item('Their completed').queryByRole('button', { name: 'Thao tác Their completed' }),
    ).not.toBeInTheDocument();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(screen.getByRole('menuitem', { name: 'Hoàn tất' }));
    await waitFor(() =>
      expect(complete).toHaveBeenCalledWith(
        expect.objectContaining({ activityId: 'todo', status: 'COMPLETED' }),
      ),
    );
    await user.click(item('My completed').getByRole('button', { name: 'Thao tác My completed' }));
    await user.click(screen.getByRole('menuitem', { name: 'Mở lại' }));
    expect(complete).toHaveBeenLastCalledWith(
      expect.objectContaining({ activityId: 'mine', status: 'TODO' }),
    );
  });
  it('makes archived trips read only even when snapshot permissions allow commands', async () => {
    await setup({ archived: true });
    expect(screen.queryByRole('button', { name: 'Hoàn tất' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Thao tác / })).not.toBeInTheDocument();
  });
  it('blocks empty create and preserves form input', async () => {
    const { user, create } = await setup();
    await openManualCreate(user);
    await user.click(save());
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole('form', { name: 'Thêm hoạt động' })).toBeInTheDocument();
  });
  it('rejects a day outside the Trip even without times', async () => {
    const { user, create } = await setup();
    await openManualCreate(user);
    await user.type(screen.getByLabelText('Tên hoạt động'), 'Lunch');
    fireEvent.change(screen.getByLabelText('Ngày bắt đầu hoặc ngày chưa có giờ'), {
      target: { value: '2026-10-01' },
    });
    await user.click(save());
    expect(create).not.toHaveBeenCalled();
  });
  it('saves a day-only activity with null timestamps', async () => {
    const { user, create } = await setup();
    await openManualCreate(user);
    await user.type(screen.getByLabelText('Tên hoạt động'), 'Lịch chưa giờ');
    fireEvent.change(screen.getByLabelText('Ngày bắt đầu hoặc ngày chưa có giờ'), {
      target: { value: '2026-09-22' },
    });
    await user.click(save());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.objectContaining({
          scheduledDate: '2026-09-22',
          startsAt: null,
          endsAt: null,
        }),
      }),
    );
  });
  it('schedules a previously unscheduled activity overnight', async () => {
    const { user, update } = await setup();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa hoạt động' }));
    fireEvent.change(screen.getByLabelText('Ngày bắt đầu hoặc ngày chưa có giờ'), {
      target: { value: '2026-09-22' },
    });
    fireEvent.change(screen.getByLabelText('Ngày kết thúc (nếu có giờ)'), {
      target: { value: '2026-09-23' },
    });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), {
      target: { value: '23:00' },
    });
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), {
      target: { value: '01:00' },
    });
    await user.click(save());
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        activityId: 'todo',
        fields: expect.objectContaining({
          scheduledDate: null,
          startsAt: '2026-09-22T16:00:00.000Z',
          endsAt: '2026-09-22T18:00:00.000Z',
        }),
      }),
    );
  });
  it('creates unscheduled activities and offers only server selected locations', async () => {
    const { user, create, plan, refresh } = await setup();
    await openManualCreate(user);
    const select = screen.getByRole('combobox');
    expect(within(select).getAllByRole('option')).toHaveLength(plan.selectedLocations.length + 1);
    await user.type(screen.getByLabelText('Tên hoạt động'), 'New stop');
    await user.selectOptions(select, plan.selectedLocations[0]!.id);
    await user.click(save());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.objectContaining({
          title: 'New stop',
          startsAt: null,
          endsAt: null,
          selectedLocationId: plan.selectedLocations[0]!.id,
          position: 3,
        }),
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });
  it('blocks invalid edited title without sending a PATCH', async () => {
    const { user, update } = await setup();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa hoạt động' }));
    await user.clear(screen.getByLabelText('Tên hoạt động'));
    await user.click(save());
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Ngày bắt đầu hoặc ngày chưa có giờ')).toBeEnabled();
  });
  it('requires explicit delete confirmation and supports cancellation', async () => {
    const { user, remove } = await setup();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Xóa' }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Xóa' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({ activityId: 'todo', expectedPlanVersion: 1 }),
    );
  });
  it('submits a complete reorder permutation and prevents boundary movement', async () => {
    const { user, reorder } = await setup();
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    expect(await screen.findByRole('menuitem', { name: 'Đưa lên' })).toHaveAttribute(
      'data-disabled',
    );
    await user.click(screen.getByRole('menuitem', { name: 'Đưa xuống' }));
    expect(reorder).toHaveBeenCalledWith(
      expect.objectContaining({ activityIds: ['mine', 'todo', 'theirs'] }),
    );
  });
  it('locks all actions while an operation is pending and prevents duplicate submits', async () => {
    const { user, create } = await setup();
    let resolve!: (result: PlanCommandResult<never>) => void;
    create.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await openManualCreate(user);
    await user.type(screen.getByLabelText('Tên hoạt động'), 'Pending');
    await user.dblClick(save());
    expect(create).toHaveBeenCalledTimes(1);
    expect(save()).toBeDisabled();
    await act(async () =>
      resolve({
        status: 'error',
        error: { code: 'VALIDATION_FAILED', retryable: false, correlationId: null },
      }),
    );
    expect(save()).toBeEnabled();
  });
  it('retains edited content on conflict and requires reconciliation before resubmission', async () => {
    const { user, update, refresh, plan, rerender } = await setup();
    update.mockResolvedValue({
      status: 'error',
      error: { code: 'VERSION_CONFLICT', retryable: false, correlationId: 'conflict-trace' },
    });
    await user.click(item('Todo activity').getByRole('button', { name: 'Thao tác Todo activity' }));
    await user.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa hoạt động' }));
    await user.clear(screen.getByLabelText('Tên hoạt động'));
    await user.type(screen.getByLabelText('Tên hoạt động'), 'Keep my edit');
    await user.click(save());
    expect(screen.getByLabelText('Tên hoạt động')).toHaveValue('Keep my edit');
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tải lại để đối chiếu' }));
    expect(refresh).toHaveBeenCalled();
    rerender({ ...plan, planVersion: 2 });
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Đã đối chiếu, giữ nội dung nhập' }));
    expect(save()).toBeEnabled();
    expect(screen.getByLabelText('Tên hoạt động')).toHaveValue('Keep my edit');
  });
});
