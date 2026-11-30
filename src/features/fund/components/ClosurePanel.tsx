import { Fragment, useContext, useId, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { FundRuntime, RuntimeFund, Closure, ClosureReadiness } from '../model/runtime-fund';
import type { TripDetailViewModel } from '../../trips/model/trip-detail';
import type { MembershipViewModel } from '../../members/model/members';
import type { FinanceCommandKind } from '../../../shared/types/operations';
import { FinanceAction } from './FinanceAction';
import { FinanceDraftContext } from './FinanceDraftContext';
import { FinanceList, FinanceRecordHeader } from './FinanceList';
import type { FinanceSection } from './FinanceSettings';
import { Button } from '../../../shared/components/Button';
import { Icon } from '../../../shared/components/Icon';
import { Badge } from '../../../shared/components/Ui';
import { ContentState } from '../../../shared/components/ContentState';
import { toDomainError } from '../../../shared/lib/runtime-validation';
import styles from './FinanceRecords.module.css';
import closureStyles from './ClosurePanel.module.css';
const groupLabels: Record<string, string> = {
  contribution_requests: 'Đợt đóng góp',
  contributions: 'Khoản đóng',
  expenses: 'Khoản chi',
  financial_notes: 'Ngoài quỹ',
  refunds: 'Hoàn tiền',
  ledger: 'Sổ giao dịch',
};
const labels = { PENDING_CONFIRMATIONS: 'Chờ xác nhận', CANCELLED: 'Đã hủy', COMPLETED: 'Đã đóng' };
type BlockerKind = ClosureReadiness['blockers'][number]['kind'];
const conditionLabels: Record<BlockerKind, string> = {
  CONTRIBUTIONS_OPEN: 'Hoàn tất các khoản đóng góp',
  BALANCE_NOT_ZERO: 'Số dư quỹ bằng 0',
  EXPENSES_OPEN: 'Hoàn tất các khoản chi',
  REFUNDS_OPEN: 'Hoàn tất các khoản hoàn tiền',
  PAYMENTS_OPEN: 'Hoàn tất các thanh toán',
  PAYMENT_WEBHOOKS_OPEN: 'Hoàn tất đối soát thanh toán',
  BANK_TRANSFERS_REVIEW: 'Đối soát chuyển khoản ngân hàng',
  HOLDER_HANDOVER_OPEN: 'Hoàn tất bàn giao người giữ quỹ',
};
const conditionActions: Partial<Record<BlockerKind, { label: string; section: FinanceSection }>> = {
  CONTRIBUTIONS_OPEN: { label: 'Xem đóng góp', section: 'contributions' },
  EXPENSES_OPEN: { label: 'Xem khoản chi', section: 'expenses' },
  REFUNDS_OPEN: { label: 'Xem hoàn tiền', section: 'refunds' },
  PAYMENTS_OPEN: { label: 'Xem đóng góp', section: 'contributions' },
  HOLDER_HANDOVER_OPEN: { label: 'Xem bàn giao', section: 'handover' },
};
const vnd = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
export function ClosurePanel({
  runtime,
  fund,
  trip,
  blocked,
  members,
  onReload,
  onSectionChange,
  onViewBalance,
}: {
  runtime: FundRuntime;
  fund: RuntimeFund;
  trip: TripDetailViewModel;
  blocked: boolean;
  members: readonly MembershipViewModel[];
  onReload: () => void;
  onSectionChange: (section: FinanceSection) => void;
  onViewBalance: () => void;
}) {
  const actor = trip.currentMembership.userId,
    owner = trip.currentMembership.role === 'OWNER',
    session = runtime.commands.forScope(actor, trip.id);
  const [selected, setSelected] = useState<string | null>(null),
    [reviewed, setReviewed] = useState('');
  const snapshotId = useId();
  const editing = !!useContext(FinanceDraftContext)?.activeId;
  const list = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'closures', fund.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => runtime.closures!(fund.id, trip.id, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const readiness = useQuery({
    queryKey: ['finance', actor, trip.id, 'closure-readiness', fund.id],
    enabled: !!runtime.closureReadiness,
    queryFn: ({ signal }) => runtime.closureReadiness!(fund.id, signal),
  });
  const detail = useQuery({
    queryKey: ['finance', actor, trip.id, 'closure', selected],
    enabled: !!selected,
    queryFn: ({ signal }) => runtime.closure!(selected!, fund.id, trip.id, signal),
  });
  const row = detail.data;
  const name = (id: string) =>
    members.find((m) => m.userId === id)?.presentation.displayName ?? `User ${id.slice(0, 8)}`;
  const action = (
    kind: FinanceCommandKind,
    label: string,
    entry?: Closure,
    extraBlocked = false,
  ) => (
    <FinanceAction
      label={label}
      variant={kind === 'closure-create' ? 'primary' : 'outline'}
      session={session}
      disabled={
        blocked ||
        list.isFetching ||
        list.isError ||
        (kind === 'closure-create' &&
          (!readiness.data?.ready || readiness.isFetching || readiness.isError)) ||
        extraBlocked ||
        (!!entry && (detail.isFetching || detail.isError))
      }
      fields={
        kind === 'closure-cancel'
          ? [{ key: 'reason', label: 'Lý do hủy đợt chốt', required: true }]
          : []
      }
      description={
        kind === 'closure-remind'
          ? 'Thành công chỉ có nghĩa backend tiếp nhận yêu cầu nhắc, không chứng minh thông báo đã giao.'
          : 'Đóng quỹ là chỉ đọc, không có mở lại. Xác nhận chỉ áp dụng cho snapshot của đợt chốt này.'
      }
      definition={{
        kind,
        actorId: actor,
        tripId: trip.id,
        fundId: fund.id,
        ...(entry ? { resourceId: entry.id } : {}),
        body:
          kind === 'closure-create'
            ? { expected_finance_version: fund.finance_version }
            : kind === 'closure-confirm'
              ? { snapshot_hash: entry!.snapshot_hash }
              : {},
      }}
    />
  );
  const snapshot = (
    <>
      {selected && detail.isPending && <p role="status">Đang tải snapshot…</p>}
      {selected && detail.isError && (
        <ContentState
          state="error"
          error={toDomainError(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      )}
      {row && (
        <section aria-label="Chi tiết snapshot" className={closureStyles.snapshot}>
          <h3>
            {labels[row.status]} · Snapshot v{row.snapshot_finance_version}
          </h3>
          <p>Mã đối chiếu: {row.snapshot_hash}</p>
          <p>
            Số dư chốt: {vnd(row.snapshot.fund.current_balance)} · Ngân sách:{' '}
            {row.snapshot.fund.budget_amount === null
              ? 'Chưa đặt'
              : vnd(row.snapshot.fund.budget_amount)}{' '}
            · Người giữ quỹ: {name(row.snapshot.fund.holder_user_id)}
          </p>
          {row.cancelled_reason && <p>Lý do hủy: {row.cancelled_reason}</p>}
          <h4>Người cần xác nhận snapshot này</h4>
          <ul>
            {row.confirmations.map((c) => (
              <li key={c.user_id}>
                {name(c.user_id)}:{' '}
                {c.confirmed_at
                  ? `Đã xác nhận ${new Date(c.confirmed_at).toLocaleString('vi-VN', { timeZone: trip.timezone })}`
                  : 'Chưa xác nhận'}
              </li>
            ))}
          </ul>
          {Object.entries(row.snapshot.records).map(([group, records]) => (
            <details key={group}>
              <summary>
                {groupLabels[group]} ({records.length})
              </summary>
              {!records.length && <p>Không có bản ghi.</p>}
              {records.map((record, i) => (
                <dl key={i} className={styles.details}>
                  {Object.entries(record).map(([key, value]) => (
                    <Fragment key={key}>
                      <dt>{key}</dt>
                      <dd>{value === null ? '—' : String(value)}</dd>
                    </Fragment>
                  ))}
                </dl>
              ))}
            </details>
          ))}
          {fund.status === 'CLOSING' && row.status === 'PENDING_CONFIRMATIONS' && (
            <>
              {row.confirmations.some((c) => c.user_id === actor && !c.confirmed_at) && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={reviewed === row.id + row.snapshot_hash}
                      onChange={(e) =>
                        setReviewed(e.target.checked ? row.id + row.snapshot_hash : '')
                      }
                    />{' '}
                    Tôi đã xem snapshot và danh sách xác nhận của đợt chốt này
                  </label>
                  {action(
                    'closure-confirm',
                    'Xác nhận snapshot',
                    row,
                    reviewed !== row.id + row.snapshot_hash,
                  )}
                </>
              )}
              {owner && (
                <div className={styles.actions}>
                  {action('closure-cancel', 'Hủy đợt chốt', row)}
                  {action('closure-remind', 'Yêu cầu nhắc xác nhận', row)}
                </div>
              )}
              <p>Yêu cầu nhắc được tiếp nhận không đồng nghĩa thông báo đã được giao.</p>
            </>
          )}
        </section>
      )}
    </>
  );
  const readinessData = readiness.data;
  const blockers = readinessData?.blockers ?? [];
  const conditionKinds: BlockerKind[] = [
    'CONTRIBUTIONS_OPEN',
    'BALANCE_NOT_ZERO',
    ...blockers
      .filter(
        (blocker) => blocker.kind !== 'CONTRIBUTIONS_OPEN' && blocker.kind !== 'BALANCE_NOT_ZERO',
      )
      .map((blocker) => blocker.kind),
  ];
  const readinessLabel = !runtime.closureReadiness
    ? 'Chưa khả dụng'
    : readiness.isError
      ? 'Chưa kiểm tra được'
      : readiness.isFetching || !readinessData
        ? 'Đang kiểm tra'
        : readinessData.fund_status === 'CLOSED'
          ? 'Quỹ đã đóng'
          : readinessData.fund_status === 'CLOSING'
            ? 'Đang chốt quỹ'
            : readinessData.ready
              ? 'Đã đủ điều kiện'
              : 'Chưa đủ điều kiện';
  const readinessTone =
    readinessData && !readiness.isError && !readiness.isFetching
      ? readinessData.fund_status === 'CLOSED' || readinessData.ready
        ? 'success'
        : readinessData.fund_status === 'OPEN'
          ? 'warning'
          : 'neutral'
      : 'neutral';
  const readinessSummary =
    fund.status === 'CLOSED'
      ? 'Quỹ đã đóng và chỉ cho phép xem.'
      : fund.status === 'CLOSING'
        ? 'Đang chờ xác nhận đợt chốt quỹ.'
        : !runtime.closureReadiness
          ? 'Chưa thể kiểm tra điều kiện đóng quỹ.'
          : readiness.isError
            ? 'Tải lại điều kiện để tiếp tục.'
            : readiness.isFetching || !readinessData
              ? 'Đang kiểm tra các điều kiện đóng quỹ…'
              : readinessData.ready
                ? owner
                  ? 'Đã đủ điều kiện để bắt đầu chốt quỹ.'
                  : 'Chủ chuyến có thể bắt đầu chốt quỹ.'
                : blockers.length
                  ? `Hoàn tất ${blockers.length} điều kiện để bắt đầu chốt quỹ.`
                  : 'Chưa thể bắt đầu chốt quỹ. Tải lại để kiểm tra trạng thái.';
  const closureRows = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section aria-label="Đợt chốt quỹ" className={styles.panel}>
      <FinanceList
        tools={
          <Button
            variant="outline"
            icon={<Icon name="refresh" size={18} />}
            disabled={editing || list.isFetching || readiness.isFetching}
            onClick={onReload}
          >
            Tải lại quỹ
          </Button>
        }
      >
        <section className={closureStyles.readiness} aria-label="Điều kiện đóng quỹ">
          <header className={closureStyles.readinessHeader}>
            <h3>Điều kiện đóng quỹ</h3>
            <Badge tone={readinessTone}>{readinessLabel}</Badge>
          </header>
          {runtime.closureReadiness ? (
            <>
              {readiness.isPending && (
                <p className={closureStyles.feedback} role="status">
                  Đang kiểm tra điều kiện…
                </p>
              )}
              {readiness.isError && (
                <div className={closureStyles.feedback}>
                  <ContentState
                    state="error"
                    error={toDomainError(readiness.error)}
                    onRetry={() => void readiness.refetch()}
                  />
                </div>
              )}
              {readinessData && (
                <div className={closureStyles.tableScroll}>
                  <table className={closureStyles.conditions}>
                    <thead>
                      <tr>
                        <th scope="col">Điều kiện</th>
                        <th scope="col">Hiện tại</th>
                        <th scope="col">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {conditionKinds.map((kind) => {
                        const blocker = blockers.find((entry) => entry.kind === kind);
                        const complete =
                          !blocker &&
                          (kind !== 'BALANCE_NOT_ZERO' || readinessData.current_balance === '0');
                        const navigation = conditionActions[kind];
                        const current =
                          kind === 'BALANCE_NOT_ZERO'
                            ? vnd(readinessData.current_balance)
                            : !blocker
                              ? 'Đã hoàn tất'
                              : kind === 'PAYMENTS_OPEN'
                                ? `Còn ${blocker.count} thanh toán chờ xử lý`
                                : kind === 'PAYMENT_WEBHOOKS_OPEN'
                                  ? `Còn ${blocker.count} thông báo thanh toán cần xử lý`
                                  : kind === 'BANK_TRANSFERS_REVIEW'
                                    ? `Còn ${blocker.count} chuyển khoản cần xem xét`
                                    : kind === 'HOLDER_HANDOVER_OPEN'
                                      ? `Còn ${blocker.count} lượt bàn giao đang mở`
                                      : `Còn ${blocker.count} khoản đang mở`;
                        return (
                          <tr key={kind}>
                            <th scope="row">
                              <span className={closureStyles.conditionLabel}>
                                <span
                                  className={closureStyles.conditionStatus}
                                  data-complete={complete}
                                  role="img"
                                  aria-label={complete ? 'Đã hoàn tất' : 'Chưa hoàn tất'}
                                >
                                  {complete && <Icon name="check" size={13} />}
                                </span>
                                {conditionLabels[kind]}
                              </span>
                            </th>
                            <td>
                              <span
                                className={
                                  kind === 'BALANCE_NOT_ZERO' ? closureStyles.balance : undefined
                                }
                              >
                                {current}
                              </span>
                            </td>
                            <td>
                              {kind === 'BALANCE_NOT_ZERO' || navigation ? (
                                <Button
                                  variant="plain"
                                  className={closureStyles.conditionLink}
                                  disabled={editing}
                                  onClick={() =>
                                    kind === 'BALANCE_NOT_ZERO'
                                      ? onViewBalance()
                                      : navigation && onSectionChange(navigation.section)
                                  }
                                >
                                  {kind === 'BALANCE_NOT_ZERO'
                                    ? 'Kiểm tra số dư'
                                    : navigation?.label}{' '}
                                  <span aria-hidden="true">→</span>
                                </Button>
                              ) : (
                                <span className={closureStyles.reviewNote}>Cần đối soát</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className={closureStyles.feedback}>
              Danh sách điều kiện đóng quỹ chưa khả dụng trong chế độ dữ liệu hiện tại.
            </p>
          )}
          <footer className={closureStyles.readinessFooter}>
            <p>{readinessSummary}</p>
            {owner && fund.status === 'OPEN' && action('closure-create', 'Bắt đầu chốt quỹ')}
          </footer>
        </section>
        <p className={closureStyles.note}>
          Sau khi đóng, quỹ chỉ cho phép xem và không thể mở lại.
        </p>
        <section className={closureStyles.history} aria-label="Lịch sử chốt quỹ">
          <h3>Lịch sử chốt quỹ</h3>
          {list.isPending && <p role="status">Đang tải đợt chốt…</p>}
          {list.isError && (
            <ContentState
              state="error"
              error={toDomainError(list.error)}
              onRetry={() => void list.refetch()}
            />
          )}
          {list.data && !closureRows.length && (
            <div className={closureStyles.emptyHistory}>
              <Icon name="fileText" size={28} />
              <p>Chưa có đợt chốt quỹ</p>
            </div>
          )}
          {closureRows.map((item) => (
            <article key={item.id} className={styles.listRecord}>
              <FinanceRecordHeader
                icon="fileText"
                title={`Đợt chốt quỹ · phiên bản ${item.snapshot_finance_version}`}
                subtitle={`Người yêu cầu: ${name(item.requested_by_user_id)}`}
                amount={new Date(item.requested_at).toLocaleString('vi-VN', {
                  timeZone: trip.timezone,
                })}
                status={
                  <Badge
                    tone={
                      item.status === 'COMPLETED'
                        ? 'success'
                        : item.status === 'PENDING_CONFIRMATIONS'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {labels[item.status]}
                  </Badge>
                }
              />
              <div className={styles.recordBody}>
                <Button
                  variant="outline"
                  className={closureStyles.snapshotToggle}
                  disabled={editing}
                  aria-expanded={selected === item.id}
                  aria-controls={selected === item.id ? snapshotId : undefined}
                  onClick={() => {
                    setSelected(selected === item.id ? null : item.id);
                    setReviewed('');
                  }}
                >
                  {selected === item.id ? 'Ẩn snapshot' : 'Xem snapshot'} · {item.id.slice(0, 8)}
                </Button>
                {selected === item.id && <div id={snapshotId}>{snapshot}</div>}
              </div>
            </article>
          ))}
          {list.hasNextPage && (
            <Button disabled={list.isFetching} onClick={() => void list.fetchNextPage()}>
              Tải thêm đợt chốt
            </Button>
          )}
        </section>
      </FinanceList>
    </section>
  );
}
