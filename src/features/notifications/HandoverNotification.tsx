import { useCallback, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { paths } from '../../app/route-paths';
import { Drawer } from '../../shared/components/Drawer';
import { Button } from '../../shared/components/Button';
import { Icon } from '../../shared/components/Icon';
import { Input } from '../../shared/components/Input';
import { Alert } from '../../shared/components/Alert';
import { ContentState } from '../../shared/components/ContentState';
import { OperationStatus, useCommandSession } from '../../shared/components/OperationStatus';
import { unresolved, type FinanceCommandKind } from '../../shared/types/operations';
import { toDomainError } from '../../shared/lib/runtime-validation';
import { useTripRepository } from '../trips/repositories/repository-context';
import { tripQueryKeys } from '../trips/model/trip-query-keys';
import type { TripDetailViewModel } from '../trips/model/trip-detail';
import { useFundRepositoryOptional } from '../fund/repositories/fund-context';
import type { FundRuntime } from '../fund/model/runtime-fund';
import { useMembersRepositoriesOptional } from '../members/repositories/members-context';
import type { NotificationItem } from './notification.repository';
import styles from './HandoverNotification.module.css';

const vnd = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
const statusLabels = {
  NOMINATED: 'Chờ xác nhận nhận bàn giao',
  ACCEPTED: 'Đã đồng ý, chờ hai bên xác nhận bàn giao',
  COMPLETED: 'Đã hoàn tất bàn giao',
  CANCELLED: 'Đã hủy bàn giao',
} as const;

function HandoverDetails({
  actor,
  item,
  trip,
  runtime,
}: {
  actor: string;
  item: NotificationItem;
  trip: TripDetailViewModel;
  runtime: FundRuntime;
}) {
  const cache = useQueryClient();
  const session = runtime.commands.forScope(actor, trip.id);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const { membership } = useMembersRepositoriesOptional() ?? {};
  const refresh = useCallback(() => {
    void cache.invalidateQueries({ queryKey: ['finance', actor, trip.id] });
    void cache.invalidateQueries({ queryKey: tripQueryKeys.detail(trip.id, 'success') });
    void cache.invalidateQueries({ queryKey: ['notifications', actor] });
  }, [actor, cache, trip.id]);
  const op = useCommandSession(session, refresh, { checkUnknown: true });
  const fundQuery = useQuery({
    queryKey: ['finance', actor, trip.id, 'fund'],
    queryFn: ({ signal }) => runtime.fund(trip.id, signal),
    staleTime: 0,
  });
  const fund = fundQuery.data;
  const detail = useQuery({
    queryKey: ['finance', actor, trip.id, 'handover', item.sourceId, fund?.id],
    queryFn: ({ signal }) => runtime.handover!(item.sourceId!, fund!.id, signal),
    enabled: !!fund && !!runtime.handover,
    staleTime: 0,
    refetchInterval: 15_000,
    retry: false,
  });
  const members = useInfiniteQuery({
    queryKey: ['members', trip.id, 'handover-notification', actor],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ signal, pageParam }) => {
      const result = await membership!.listMembers({
        tripId: trip.id,
        scenario: 'success',
        signal,
        limit: 100,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
      return result.status === 'ready' ? result.data : { items: [], nextCursor: null };
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !!membership,
    retry: false,
  });
  const name = (id: string) =>
    members.data?.pages.flatMap((page) => page.items).find((member) => member.userId === id)
      ?.presentation.displayName ?? (id === actor ? 'Bạn' : `Thành viên ${id.slice(0, 8)}`);
  const row = !detail.isError ? detail.data : undefined;
  const next = row?.new_holder_user_id === actor;
  const old = row?.old_holder_user_id === actor;
  const party = next || old || trip.currentMembership.role === 'OWNER';
  const active = row?.status === 'NOMINATED' || row?.status === 'ACCEPTED';
  const blocked =
    op.busy ||
    unresolved(op) ||
    fundQuery.isFetching ||
    detail.isFetching ||
    fundQuery.isError ||
    detail.isError ||
    fund?.status !== 'OPEN' ||
    !!trip.archivedAt;
  const submit = async (kind: FinanceCommandKind) => {
    if (!row || !fund || blocked) return;
    setError('');
    try {
      await session.submit({
        kind,
        actorId: actor,
        tripId: trip.id,
        fundId: fund.id,
        resourceId: row.id,
        body: {
          expected_version: row.version,
          expected_finance_version: fund.finance_version,
          ...(kind === 'handover-confirm'
            ? { expected_snapshot_finance_version: row.snapshot_finance_version }
            : {}),
          ...(kind === 'handover-cancel' ? { reason: reason.trim() } : {}),
        },
      });
      if (session.getSnapshot().state === 'SUCCEEDED') {
        setDeclining(false);
        setReason('');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa thể xử lý bàn giao. Thử lại.');
    }
  };
  return (
    <>
      <p className={styles.tripName}>Chuyến đi · {trip.name}</p>
      {fundQuery.isPending && <ContentState state="loading" />}
      {fundQuery.isError && (
        <ContentState
          state="error"
          error={toDomainError(fundQuery.error)}
          onRetry={() => void fundQuery.refetch()}
        />
      )}
      {fundQuery.isSuccess && (!fund || !runtime.handover) && (
        <ContentState state="unavailable" title="Bàn giao không còn khả dụng" />
      )}
      {fund && runtime.handover && detail.isPending && <ContentState state="loading" />}
      {detail.isError && (
        <ContentState
          state="error"
          error={toDomainError(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      )}
      {row && (
        <>
          <p className={styles.status} role="status">
            {statusLabels[row.status]}
          </p>
          <dl className={styles.details}>
            <div>
              <dt>Người bàn giao</dt>
              <dd>{name(row.old_holder_user_id)}</dd>
            </div>
            <div>
              <dt>Người nhận bàn giao</dt>
              <dd>{name(row.new_holder_user_id)}</dd>
            </div>
            <div>
              <dt>Người đề cử</dt>
              <dd>{name(row.nominated_by_user_id)}</dd>
            </div>
            <div>
              <dt>Thời gian đề cử</dt>
              <dd>
                {new Date(row.created_at).toLocaleString('vi-VN', { timeZone: trip.timezone })}
              </dd>
            </div>
            <div>
              <dt>{row.snapshot ? 'Số dư khi chốt bàn giao' : 'Số dư quỹ hiện tại'}</dt>
              <dd>{vnd(row.snapshot?.current_balance ?? fund!.current_balance)}</dd>
            </div>
            {row.snapshot && (
              <>
                <div>
                  <dt>Giữ chỗ hoàn tiền</dt>
                  <dd>{vnd(row.snapshot.reserved_refund)}</dd>
                </div>
                <div>
                  <dt>Có thể chi</dt>
                  <dd>{vnd(row.snapshot.available_balance)}</dd>
                </div>
                <div>
                  <dt>Việc đang chờ bàn giao</dt>
                  <dd>
                    {row.snapshot.pending_contribution_ids.length} khoản góp ·{' '}
                    {row.snapshot.pending_expense_ids.length} khoản chi ·{' '}
                    {row.snapshot.pending_refund_ids.length} hoàn tiền ·{' '}
                    {row.snapshot.pending_payment_ids.length +
                      row.snapshot.pending_payment_exception_ids.length}{' '}
                    thanh toán
                  </dd>
                </div>
              </>
            )}
          </dl>
          {members.hasNextPage && (
            <Button
              variant="plain"
              loading={members.isFetchingNextPage}
              onClick={() => void members.fetchNextPage()}
            >
              Tải thêm tên thành viên
            </Button>
          )}
          {row.status === 'NOMINATED' && (
            <p>
              Đồng ý nhận trách nhiệm giữ quỹ cho chuyến đi này. Sau đó, hai bên bàn giao tiền và
              cùng xác nhận số dư đã chốt.
            </p>
          )}
          {row.status === 'ACCEPTED' &&
            (row.snapshot_stale ? (
              <Alert>Số liệu quỹ đã thay đổi. Cập nhật bản chốt rồi hai bên xác nhận lại.</Alert>
            ) : (
              <p>
                Người bàn giao: {row.old_holder_confirmed_at ? 'đã xác nhận' : 'chưa xác nhận'} ·
                Người nhận: {row.new_holder_confirmed_at ? 'đã xác nhận' : 'chưa xác nhận'}. Chỉ xác
                nhận khi đã giao nhận đủ tiền.
              </p>
            ))}
          {row.cancellation_reason && <p>Lý do hủy: {row.cancellation_reason}</p>}
          {(fund?.status !== 'OPEN' || trip.archivedAt) && active && (
            <p>Chuyến đi hoặc quỹ hiện không cho phép xử lý bàn giao.</p>
          )}
          {error && (
            <Alert tone="error" live>
              {error}
            </Alert>
          )}
          <OperationStatus session={session} showCheckResult={unresolved(op)} />
          {!declining && (
            <div className={styles.actions}>
              {row.status === 'NOMINATED' && next && (
                <Button disabled={blocked} onClick={() => void submit('handover-accept')}>
                  Xác nhận nhận bàn giao
                </Button>
              )}
              {row.status === 'ACCEPTED' && row.snapshot_stale && party && (
                <Button disabled={blocked} onClick={() => void submit('handover-refresh-snapshot')}>
                  Cập nhật bản chốt
                </Button>
              )}
              {row.status === 'ACCEPTED' &&
                !row.snapshot_stale &&
                ((next && !row.new_holder_confirmed_at) ||
                  (old && !row.old_holder_confirmed_at)) && (
                  <Button disabled={blocked} onClick={() => void submit('handover-confirm')}>
                    {next ? 'Xác nhận đã nhận đủ tiền' : 'Xác nhận đã bàn giao tiền'}
                  </Button>
                )}
              {active && next && (
                <Button variant="outline" disabled={blocked} onClick={() => setDeclining(true)}>
                  Từ chối
                </Button>
              )}
            </div>
          )}
          {declining && active && next && (
            <form
              className={styles.decline}
              onSubmit={(event) => {
                event.preventDefault();
                if (reason.trim()) void submit('handover-cancel');
              }}
            >
              <Input
                label="Lý do từ chối"
                required
                maxLength={1024}
                value={reason}
                disabled={blocked}
                onChange={(event) => setReason(event.target.value)}
              />
              <p>
                Từ chối sẽ hủy yêu cầu bàn giao. Nếu đã giao nhận tiền, hai bên cần tự đối chiếu.
              </p>
              <div className={styles.actions}>
                <Button type="submit" variant="destructive" disabled={blocked || !reason.trim()}>
                  Xác nhận từ chối
                </Button>
                <Button variant="plain" onClick={() => setDeclining(false)}>
                  Quay lại
                </Button>
              </div>
            </form>
          )}
          <Link to={paths.fund(trip.id)} className={styles.fundLink}>
            Mở quỹ chuyến đi
          </Link>
        </>
      )}
    </>
  );
}

export function HandoverNotification({
  actor,
  item,
  onDismiss,
}: {
  actor: string;
  item: NotificationItem;
  onDismiss: () => void;
}) {
  const repository = useTripRepository();
  const runtime = useFundRepositoryOptional()?.runtime;
  const closeRef = useRef<HTMLButtonElement>(null);
  const tripQuery = useQuery({
    queryKey: tripQueryKeys.detail(item.tripId!, 'success'),
    queryFn: ({ signal }) =>
      repository.getTrip({ tripId: item.tripId!, scenario: 'success', signal }),
    staleTime: 0,
    retry: false,
  });
  const trip =
    !tripQuery.isError && tripQuery.data?.status === 'ready' ? tripQuery.data.data : null;
  const readable =
    trip?.id === item.tripId &&
    trip.permissions.canRead &&
    trip.currentMembership.userId === actor &&
    !trip.currentMembership.leftAt;
  return (
    <Drawer
      open
      label="Chi tiết bàn giao quỹ"
      side="center"
      showHeader={false}
      className={styles.overlay ?? ''}
      initialFocusRef={closeRef}
      onDismiss={onDismiss}
    >
      <header className={styles.heading}>
        <h2>Chi tiết bàn giao quỹ</h2>
        <Button
          ref={closeRef}
          variant="ghost"
          size="icon"
          aria-label="Đóng chi tiết bàn giao"
          onClick={onDismiss}
        >
          <Icon name="close" />
        </Button>
      </header>
      {tripQuery.isPending ? (
        <ContentState state="loading" />
      ) : tripQuery.isError ? (
        <ContentState
          state="error"
          error={toDomainError(tripQuery.error)}
          onRetry={() => void tripQuery.refetch()}
        />
      ) : readable && runtime ? (
        <HandoverDetails actor={actor} item={item} trip={trip} runtime={runtime} />
      ) : (
        <ContentState
          state="unavailable"
          title="Bàn giao không còn khả dụng"
          description="Bạn không còn quyền xem chuyến đi hoặc thông tin bàn giao này."
        />
      )}
    </Drawer>
  );
}
