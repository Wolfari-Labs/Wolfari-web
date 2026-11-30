import { useContext, useEffect, useId, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Expense, FundRuntime, RuntimeFund } from '../model/runtime-fund';
import type { TripDetailViewModel } from '../../trips/model/trip-detail';
import { FinanceAction, type FinanceField } from './FinanceAction';
import { FinanceDraftContext } from './FinanceDraftContext';
import {
  FinanceList,
  FinanceListFilters,
  FinanceRecordHeader,
  FinanceRowActionDetails,
  FinanceRowActions,
  matchesFinanceSearch,
} from './FinanceList';
import type { FinanceCommandKind } from '../../../shared/types/operations';
import { Button } from '../../../shared/components/Button';
import { Icon } from '../../../shared/components/Icon';
import { DropdownSelect } from '../../../shared/components/DropdownSelect';
import { ContentState } from '../../../shared/components/ContentState';
import { toDomainError } from '../../../shared/lib/runtime-validation';
import { Badge } from '../../../shared/components/Ui';
import styles from './FinanceRecords.module.css';
const tones: Record<Expense['status'], 'neutral' | 'success' | 'warning' | 'danger'> = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  CONFIRMED: 'success',
  REJECTED: 'danger',
  REVERSED: 'neutral',
};

const statuses = {
  DRAFT: 'Bản nháp',
  SUBMITTED: 'Chờ xác nhận',
  CONFIRMED: 'Đã ghi sổ',
  REJECTED: 'Đã từ chối',
  REVERSED: 'Đã đảo',
};

function ExpenseReceipt({
  actor,
  tripId,
  expense,
  loadReceipt,
}: {
  actor: string;
  tripId: string;
  expense: Expense;
  loadReceipt: NonNullable<FundRuntime['expenseReceipt']>;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ file: Blob; url: string } | null>(null);
  const id = useId();
  const receipt = useQuery({
    queryKey: [
      'finance',
      actor,
      tripId,
      'expense-receipt',
      open ? expense.id : null,
      expense.version,
    ],
    queryFn: ({ signal }) => loadReceipt(expense.id, signal),
    enabled: open,
    gcTime: 0,
  });
  const file = receipt.data;
  useEffect(() => {
    if (!open || !file) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [open, file]);
  const url = preview?.file === file ? preview?.url : undefined;

  return (
    <div>
      <Button
        variant="plain"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) setPreview(null);
          setOpen(!open);
        }}
      >
        {open ? 'Ẩn chứng từ' : 'Xem chứng từ'}
      </Button>
      {open && (
        <FinanceRowActionDetails>
          <section
            id={id}
            className={styles.receiptPreview}
            aria-label={`Chứng từ ${expense.title}`}
          >
            <Button
              variant="plain"
              onClick={() => {
                setPreview(null);
                setOpen(false);
              }}
            >
              Ẩn chứng từ
            </Button>
            {receipt.isError ? (
              <ContentState
                state="error"
                error={toDomainError(receipt.error)}
                onRetry={() => void receipt.refetch()}
              />
            ) : file && url ? (
              <>
                {file.type === 'application/pdf' ? (
                  <iframe src={url} title={`Chứng từ của ${expense.title}`} />
                ) : (
                  <img src={url} alt={`Chứng từ của ${expense.title}`} />
                )}
                <a
                  href={url}
                  download={`chung-tu.${file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg'}`}
                >
                  Tải chứng từ
                </a>
              </>
            ) : (
              <ContentState state="loading" />
            )}
          </section>
        </FinanceRowActionDetails>
      )}
    </div>
  );
}

export function ExpensePanel({
  runtime,
  fund,
  trip,
  blocked,
  onReload,
  name,
}: {
  runtime: FundRuntime;
  fund: RuntimeFund;
  trip: TripDetailViewModel;
  blocked: boolean;
  onReload: () => void;
  name: (id: string) => string;
}) {
  const actor = trip.currentMembership.userId,
    owner = trip.currentMembership.role === 'OWNER',
    holder = actor === fund.holder_user_id;
  const session = runtime.commands.forScope(actor, trip.id);
  const [status, setStatus] = useState<Expense['status'] | ''>('');
  const [search, setSearch] = useState('');
  const createFormId = useId();
  const activeDraft = useContext(FinanceDraftContext)?.activeId;
  const query = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'expenses', fund.id, status],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      runtime.expenses!(fund.id, pageParam, signal, status || undefined),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const action = (
    kind: FinanceCommandKind,
    label: string,
    row?: Expense,
    fields?: FinanceField[],
  ) => (
    <FinanceAction
      label={label}
      session={session}
      disabled={blocked || query.isFetching || query.isError}
      {...(kind === 'expense-create' ? { createFormId } : {})}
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
      {...(fields ? { fields } : {})}
    />
  );
  const editFields = (row?: Expense): FinanceField[] => [
    {
      key: 'title',
      label: 'Tên khoản chi',
      required: true,
      maxLength: 200,
      initial: row?.title ?? '',
    },
    { key: 'amount', label: 'Số tiền VND', required: true, initial: row?.amount ?? '' },
    { key: 'description', label: 'Mô tả', maxLength: 10000, initial: row?.description ?? '' },
    { key: 'category', label: 'Danh mục', maxLength: 80, initial: row?.category ?? '' },
    ...(runtime.uploadReceipt
      ? [
          {
            key: 'receipt_object_key',
            label: row?.receipt_available ? 'Thay chứng từ (tùy chọn)' : 'Chứng từ (tùy chọn)',
            type: 'file' as const,
            accept: 'image/jpeg,image/png,application/pdf',
            omitWhenEmpty: true,
            hint: row?.receipt_available
              ? 'Để trống để giữ chứng từ hiện tại. JPEG, PNG hoặc PDF, tối đa 10 MB.'
              : 'Ảnh hóa đơn hoặc PDF, tối đa 10 MB. Chỉ thành viên chuyến đi xem được.',
            upload: async (file: File) => (await runtime.uploadReceipt!(fund.id, file)).object_key,
          },
        ]
      : []),
  ];
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const filteredRows = rows.filter((row) => matchesFinanceSearch(row.title, search));
  return (
    <section aria-label="Danh sách khoản chi" className={styles.panel}>
      <FinanceList
        creating={activeDraft === createFormId}
        create={action('expense-create', 'Tạo đề nghị chi', undefined, editFields())}
        tools={
          <Button
            variant="outline"
            size="icon"
            aria-label="Tải lại khoản chi"
            disabled={query.isFetching || !!activeDraft}
            onClick={onReload}
            icon={<Icon name="refresh" size={18} />}
          />
        }
      >
        <FinanceListFilters
          label="Tìm khoản chi"
          search={search}
          onSearch={setSearch}
          disabled={!!activeDraft}
        >
          <DropdownSelect
            label="Lọc trạng thái khoản chi"
            labelHidden
            compact
            value={status}
            disabled={!!activeDraft}
            onValueChange={(value) => setStatus(value as typeof status)}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              ...Object.entries(statuses).map(([value, label]) => ({ value, label })),
            ]}
          />
        </FinanceListFilters>
        {query.isPending && <p role="status">Đang tải khoản chi…</p>}
        {query.isError && (
          <ContentState
            state="error"
            headingLevel={2}
            error={toDomainError(query.error)}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.isSuccess && !filteredRows.length && (
          <p className={styles.listEmpty}>
            {search ? 'Không tìm thấy khoản chi.' : 'Chưa có khoản chi.'}
          </p>
        )}
        {filteredRows.map((row) => (
          <article key={row.id} className={styles.listRecord} aria-label={row.title}>
            <FinanceRecordHeader
              icon="receipt"
              title={row.title}
              amount={row.amount.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫'}
              status={<Badge tone={tones[row.status]}>{statuses[row.status]}</Badge>}
              subtitle={`${name(row.created_by_user_id)} · ${new Date(row.created_at).toLocaleString('vi-VN', { timeZone: trip.timezone })}`}
            />
            <div className={styles.recordBody}>
              {row.description && <p>{row.description}</p>}
              {row.rejected_reason && <p>Lý do: {row.rejected_reason}</p>}
            </div>
            <FinanceRowActions label={'Thao tác khoản chi ' + row.title}>
              {row.receipt_available && runtime.expenseReceipt && (
                <ExpenseReceipt
                  actor={actor}
                  tripId={trip.id}
                  expense={row}
                  loadReceipt={runtime.expenseReceipt}
                />
              )}
              {row.status === 'DRAFT' && (owner || actor === row.created_by_user_id) && (
                <>
                  {action('expense-edit', 'Sửa nháp', row, editFields(row))}
                  {action('expense-delete', 'Xóa nháp', row)}
                  {action('expense-submit', 'Gửi đề nghị', row)}
                </>
              )}
              {row.status === 'SUBMITTED' &&
                actor === row.created_by_user_id &&
                action('expense-withdraw', 'Rút đề nghị', row)}
              {row.status === 'SUBMITTED' && holder && (
                <>
                  {action('expense-confirm', 'Xác nhận khoản chi', row, [
                    {
                      key: 'paid_at',
                      label: 'Thời điểm chi (giờ máy)',
                      type: 'datetime-local',
                      required: true,
                    },
                    {
                      key: 'payment_method',
                      label: 'Phương thức chi',
                      required: true,
                      maxLength: 30,
                    },
                  ])}
                  {action('expense-reject', 'Từ chối khoản chi', row, [
                    { key: 'reason', label: 'Lý do', required: true, maxLength: 1024 },
                  ])}
                </>
              )}
              {row.status === 'CONFIRMED' &&
                holder &&
                action('expense-reverse', 'Đảo khoản chi', row, [
                  { key: 'reason', label: 'Lý do', required: true, maxLength: 1024 },
                ])}
            </FinanceRowActions>
          </article>
        ))}
        {query.hasNextPage && (
          <Button disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
            Tải thêm khoản chi
          </Button>
        )}
      </FinanceList>
    </section>
  );
}
