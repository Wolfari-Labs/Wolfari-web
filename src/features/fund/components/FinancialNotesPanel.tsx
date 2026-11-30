import { useContext, useId, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { FinancialNote, FundRuntime, RuntimeFund } from '../model/runtime-fund';
import type { TripDetailViewModel } from '../../trips/model/trip-detail';
import type { MembershipViewModel } from '../../members/model/members';
import { FinanceAction, type FinanceField } from './FinanceAction';
import { FinanceDraftContext } from './FinanceDraftContext';
import {
  FinanceList,
  FinanceListFilters,
  FinanceRecordHeader,
  FinanceRowActions,
  matchesFinanceSearch,
} from './FinanceList';
import { Button } from '../../../shared/components/Button';
import { Icon } from '../../../shared/components/Icon';
import { ContentState } from '../../../shared/components/ContentState';
import { toDomainError } from '../../../shared/lib/runtime-validation';
import styles from './FinanceRecords.module.css';
export function FinancialNotesPanel({
  runtime,
  fund,
  trip,
  blocked,
  onReload,
  members,
  loadMoreMembers,
}: {
  runtime: FundRuntime;
  fund: RuntimeFund;
  trip: TripDetailViewModel;
  blocked: boolean;
  onReload: () => void;
  members: readonly MembershipViewModel[];
  loadMoreMembers?: (() => void) | undefined;
}) {
  const actor = trip.currentMembership.userId,
    session = runtime.commands.forScope(actor, trip.id);
  const [search, setSearch] = useState('');
  const createFormId = useId();
  const activeDraft = useContext(FinanceDraftContext)?.activeId;
  const query = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'notes', fund.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => runtime.notes!(fund.id, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const name = (id: string) =>
    members.find((m) => m.userId === id)?.presentation.displayName ?? `User ${id.slice(0, 8)}`;
  const moreMembers = loadMoreMembers && (
    <Button disabled={blocked} onClick={loadMoreMembers}>
      Tải thêm thành viên để chọn người chi
    </Button>
  );
  const action = (
    kind: 'note-create' | 'note-edit' | 'note-delete',
    label: string,
    row?: FinancialNote,
  ) => {
    const fields: FinanceField[] =
      kind === 'note-delete'
        ? []
        : [
            {
              key: 'description',
              label: 'Nội dung chi ngoài quỹ',
              required: true,
              initial: row?.description ?? '',
            },
            { key: 'amount', label: 'Số tiền VND (không bắt buộc)', initial: row?.amount ?? '' },
            {
              key: 'payer_user_id',
              label: 'Người chi',
              initial: row?.payer_user_id ?? '',
              options: members
                .filter((m) => m.leftAt === null)
                .map((m) => ({ value: m.userId, label: name(m.userId) })),
            },
          ];
    return (
      <FinanceAction
        label={label}
        session={session}
        disabled={blocked || query.isFetching || query.isError}
        {...(kind === 'note-create' ? { createFormId } : {})}
        fields={fields}
        description="Ghi chú không trừ số dư, không tạo công nợ hoặc yêu cầu hoàn ứng."
        definition={{
          kind,
          actorId: actor,
          tripId: trip.id,
          fundId: fund.id,
          ...(row ? { resourceId: row.id } : {}),
          body: {
            expected_finance_version: fund.finance_version,
            ...(row ? { expected_version: row.version } : {}),
          },
        }}
      >
        {kind === 'note-create' && moreMembers}
      </FinanceAction>
    );
  };
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const filteredRows = rows.filter((row) => matchesFinanceSearch(row.description, search));
  return (
    <section aria-label="Ghi chú ngoài quỹ" className={styles.panel}>
      <FinanceList
        creating={activeDraft === createFormId}
        create={action('note-create', 'Thêm chi ngoài quỹ')}
        tools={
          <Button
            variant="outline"
            size="icon"
            aria-label="Tải lại ghi chú"
            disabled={query.isFetching || !!activeDraft}
            onClick={onReload}
            icon={<Icon name="refresh" size={18} />}
          />
        }
      >
        <FinanceListFilters
          label="Tìm khoản chi ngoài quỹ"
          search={search}
          onSearch={setSearch}
          disabled={!!activeDraft}
        >
          {moreMembers}
        </FinanceListFilters>
        {query.isPending && <p role="status">Đang tải ghi chú…</p>}
        {query.isError && (
          <ContentState
            state="error"
            error={toDomainError(query.error)}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.isSuccess && !filteredRows.length && (
          <p className={styles.listEmpty}>
            {search ? 'Không tìm thấy ghi chú ngoài quỹ.' : 'Chưa có ghi chú ngoài quỹ.'}
          </p>
        )}
        {filteredRows.map((row) => (
          <article className={styles.listRecord} key={row.id} aria-label={row.description}>
            <FinanceRecordHeader
              icon="fileText"
              title={row.description}
              subtitle={
                row.payer_user_id
                  ? 'Người chi · ' + name(row.payer_user_id)
                  : 'Chưa xác định người chi'
              }
              amount={
                row.amount === null
                  ? 'Chưa ghi số tiền'
                  : row.amount.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫'
              }
            />
            <div className={styles.recordBody}>
              <p>
                Người ghi: {name(row.created_by_user_id)} ·{' '}
                {new Date(row.updated_at).toLocaleString('vi-VN', { timeZone: trip.timezone })}
              </p>
            </div>
            {(trip.currentMembership.role === 'OWNER' || actor === row.created_by_user_id) && (
              <FinanceRowActions label={'Thao tác ghi chú ' + row.description}>
                {action('note-edit', 'Sửa ghi chú', row)}
                {action('note-delete', 'Xóa ghi chú', row)}
              </FinanceRowActions>
            )}
          </article>
        ))}
        {query.hasNextPage && (
          <Button disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
            Tải thêm ghi chú
          </Button>
        )}
      </FinanceList>
    </section>
  );
}
