import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useOutletContext, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { RouteContext } from '../../app/route-context';
import { useTripRepository } from '../trips/repositories/repository-context';
import { TripHero } from '../trips/components/TripHero';
import { useFundRepository } from './repositories/fund-context';
import {
  fundScenarios,
  isMoneyVnd,
  type ContributionStatus,
  type ExpenseStatus,
  type FundScenario,
  type FundViewModel,
  type FundViewerRole,
  type RefundStatus,
} from './model/fund';
import { Button } from '../../shared/components/Button';
import { Icon, type IconName } from '../../shared/components/Icon';
import { Badge } from '../../shared/components/Ui';
import { Input } from '../../shared/components/Input';
import { Select } from '../../shared/components/Select';
import { DropdownSelect } from '../../shared/components/DropdownSelect';
import { Alert } from '../../shared/components/Alert';
import { ContentState } from '../../shared/components/ContentState';
import { CapabilityNote } from '../../shared/components/CapabilityNote';
import type { DomainError } from '../../shared/types/result';
import styles from './FundPage.module.css';
import { FinanceTransactionPanel, type FinanceTransactionRow } from './components/FinanceDesktop';
import { FinanceDetailFields } from './components/FinancePresentation';
import {
  FinanceList,
  FinanceListCreateButton,
  FinanceListFilters,
  FinanceRecordHeader,
  matchesFinanceSearch,
} from './components/FinanceList';
import recordStyles from './components/FinanceRecords.module.css';
import {
  canViewFinanceSection,
  FinanceSettings,
  type FinanceSection,
} from './components/FinanceSettings';
import { GatewayFundPage } from './GatewayFundPage';

/** Keep Finance decimal strings as strings; null is an intentional unknown value. */
export const formatMoneyVnd = (value: string | null | undefined) => {
  if (value == null) return '—';
  const normalized = value.trim();
  if (!/^\d+$/.test(normalized)) return '—';
  const whole = normalized.replace(/^0+(?=\d)/, '');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
};

const date = (value: string | null) =>
  value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : '—';

const pendingLabels: Record<ContributionStatus | ExpenseStatus | RefundStatus, string> = {
  PENDING: 'Đang chờ',
  TRANSFER_REPORTED: 'Đã báo chuyển khoản',
  CONFIRMED: 'Đã xác nhận',
  WAIVED: 'Đã miễn',
  CANCELLED: 'Đã hủy',
  REVERSED: 'Đã đảo bút toán',
  DRAFT: 'Bản nháp',
  SUBMITTED: 'Chờ xác nhận',
  REJECTED: 'Bị từ chối',
  HOLDER_REPORTED: 'Người giữ quỹ đã báo',
};

const fundStatusLabel = (status: FundViewModel['fund']['status']) =>
  status === 'OPEN' ? 'Đang mở' : status === 'CLOSING' ? 'Đang đóng' : 'Đã đóng';
function ErrorState({ error, retry }: { error: DomainError; retry: () => void }) {
  return (
    <ContentState
      state={error.code === 'SERVICE_UNAVAILABLE' && !error.retryable ? 'unavailable' : 'error'}
      error={error}
      headingLevel={2}
      onRetry={retry}
    />
  );
}

function PreviewFinanceList({
  searchLabel,
  empty,
  items,
  icon,
  create,
  creating = false,
}: {
  searchLabel: string;
  empty: string;
  items: {
    id: string;
    title: string;
    amount: string | null;
    status?: ContributionStatus | ExpenseStatus | RefundStatus;
  }[];
  icon: IconName;
  create?: ReactNode;
  creating?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const statuses = [...new Set(items.flatMap((item) => (item.status ? [item.status] : [])))];
  const rows = items.filter(
    (item) => (!status || item.status === status) && matchesFinanceSearch(item.title, search),
  );
  return (
    <FinanceList create={create} creating={creating}>
      <FinanceListFilters label={searchLabel} search={search} onSearch={setSearch}>
        {statuses.length > 0 && (
          <DropdownSelect
            label="Trạng thái"
            labelHidden
            compact
            value={status}
            onValueChange={setStatus}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              ...statuses.map((value) => ({ value, label: pendingLabels[value] })),
            ]}
          />
        )}
      </FinanceListFilters>
      {!rows.length && (
        <p className={recordStyles.listEmpty}>
          {search || status ? 'Không tìm thấy kết quả.' : empty}
        </p>
      )}
      {rows.map((item) => (
        <article className={recordStyles.listRecord} key={item.id}>
          <FinanceRecordHeader
            icon={icon}
            title={item.title}
            amount={formatMoneyVnd(item.amount)}
            status={
              item.status && (
                <Badge
                  tone={
                    item.status === 'CONFIRMED'
                      ? 'success'
                      : item.status === 'PENDING'
                        ? 'warning'
                        : 'neutral'
                  }
                >
                  {pendingLabels[item.status]}
                </Badge>
              )
            }
          />
        </article>
      ))}
    </FinanceList>
  );
}

function FundWorkspace({
  data,
  tripName,
  role,
}: {
  data: FundViewModel;
  tripName: string;
  role: FundViewerRole;
}) {
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [paidAt, setPaidAt] = useState('2026-10-12');
  const [note, setNote] = useState('');
  const [draftStatus, setDraftStatus] = useState<'idle' | 'invalid' | 'valid'>('idle');
  const [creatingExpense, setCreatingExpense] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedSection, setFinanceSection] = useState<FinanceSection>('general');
  const financeSection = canViewFinanceSection(selectedSection, role) ? selectedSection : 'general';
  const financeSettingsRef = useRef<HTMLButtonElement>(null);
  const createExpenseRef = useRef<HTMLButtonElement>(null);
  const expenseHeadingRef = useRef<HTMLHeadingElement>(null);
  const readOnly = data.fund.status !== 'OPEN' || !data.permissions.canCreateExpense;
  useEffect(() => {
    if (creatingExpense) expenseHeadingRef.current?.focus();
  }, [creatingExpense]);
  const resetExpense = () => {
    setCreatingExpense(false);
    setCategory('');
    setAmount('');
    setPaidAt('2026-10-12');
    setNote('');
    setDraftStatus('idle');
  };
  const transactionRows: FinanceTransactionRow[] = data.ledger.map((row) => ({
    id: row.id,
    type: row.transactionType,
    title: row.presentation.title,
    timeLabel: date(row.createdAt),
    memberId: row.actorUserId,
    memberName: row.presentation.actor.displayName,
    actorName: row.presentation.actor.displayName ?? 'Chưa xác định',
    amount: row.amount,
    direction: row.direction,
    sequence: row.sequence,
    balanceAfter: row.balanceAfter,
    reason: row.reason,
  }));
  return (
    <>
      <section className={styles.metrics} aria-label="Tổng hợp quỹ">
        <div data-tone="budget">
          <span className={styles.metricIcon} aria-hidden="true">
            <Icon name="tag" size={22} />
          </span>
          <p>
            <span>Ngân sách mục tiêu</span>
            <strong>{formatMoneyVnd(data.fund.budgetAmount)}</strong>
          </p>
        </div>
        <div data-tone="contributions">
          <span className={styles.metricIcon} aria-hidden="true">
            <Icon name="members" size={22} />
          </span>
          <p>
            <span>Đóng góp đã xác nhận</span>
            <strong className={styles.green}>
              {formatMoneyVnd(data.totals.confirmedContributions)}
            </strong>
          </p>
        </div>
        <div data-tone="expenses">
          <span className={styles.metricIcon} aria-hidden="true">
            <Icon name="receipt" size={22} />
          </span>
          <p>
            <span>Đã chi từ quỹ</span>
            <strong className={styles.blue}>{formatMoneyVnd(data.totals.confirmedExpenses)}</strong>
          </p>
        </div>
        <div data-tone="available">
          <span className={styles.metricIcon} aria-hidden="true">
            <Icon name="fund" size={22} />
          </span>
          <p>
            <span>Khả dụng</span>
            <strong className={styles.teal}>{formatMoneyVnd(data.fund.availableBalance)}</strong>
            <small className={styles.metricHint}>
              Giữ hoàn dư {formatMoneyVnd(data.fund.reservedRefund)}
            </small>
          </p>
        </div>
      </section>
      <div className={styles.workspace}>
        <div className={styles.transactionColumn}>
          <FinanceTransactionPanel
            rows={transactionRows}
            format={formatMoneyVnd}
            statusSummary={`Quỹ ${fundStatusLabel(data.fund.status).toLocaleLowerCase('vi-VN')} · ${role === 'HOLDER' ? 'Bạn giữ quỹ' : role === 'OWNER' ? 'Chủ chuyến' : 'Thành viên'}`}
            onSettings={() => setSettingsOpen(true)}
            settingsRef={financeSettingsRef}
          />
        </div>
      </div>
      <FinanceSettings
        open={settingsOpen}
        onDismiss={() => {
          resetExpense();
          setSettingsOpen(false);
        }}
        section={financeSection}
        onSectionChange={(section) => {
          if (section !== financeSection) resetExpense();
          setFinanceSection(section);
        }}
        tripName={tripName}
        status={data.fund.status}
        role={role}
        returnFocusRef={financeSettingsRef}
      >
        {financeSection === 'general' ? (
          <FinanceDetailFields
            fields={[
              ['Tên quỹ', 'Quỹ nhóm – ' + tripName],
              ['Ngân sách mục tiêu', formatMoneyVnd(data.fund.budgetAmount)],
              ['Trạng thái quỹ', fundStatusLabel(data.fund.status)],
              [
                'Người giữ quỹ',
                data.ledger.find((row) => row.actorUserId === data.fund.holderUserId)?.presentation
                  .actor.displayName ?? (role === 'HOLDER' ? 'Bạn' : 'Chưa có thông tin'),
              ],
            ]}
          />
        ) : financeSection === 'contributions' ? (
          <PreviewFinanceList
            key="contributions"
            searchLabel="Tìm khoản đóng góp"
            empty="Chưa có khoản đóng góp."
            icon="calendar"
            items={data.contributions.map((item) => ({
              ...item,
              title: item.presentation.displayName ?? 'Thành viên',
            }))}
          />
        ) : financeSection === 'expenses' ? (
          <PreviewFinanceList
            key="expenses"
            searchLabel="Tìm khoản chi"
            empty="Chưa có khoản chi."
            icon="receipt"
            items={[...data.expenses]}
            creating={creatingExpense}
            create={
              creatingExpense ? (
                <section className={styles.formPanel} aria-labelledby="fund-draft-title">
                  <div className={styles.formHeader}>
                    <span className={styles.formIcon} aria-hidden="true">
                      <Icon name="receipt" size={22} />
                    </span>
                    <div>
                      <h3 id="fund-draft-title" ref={expenseHeadingRef} tabIndex={-1}>
                        Đề nghị chi từ quỹ
                      </h3>
                      <p className={styles.formHint}>Người giữ quỹ xác nhận trước khi ghi sổ.</p>
                    </div>
                  </div>
                  <Button
                    variant="plain"
                    icon={<Icon name="chevronLeft" size={17} />}
                    onClick={() => {
                      resetExpense();
                      window.requestAnimationFrame(() => createExpenseRef.current?.focus());
                    }}
                  >
                    Quay lại
                  </Button>
                  <DropdownSelect
                    label="Hạng mục"
                    value={category}
                    placeholder="Chọn hạng mục"
                    onValueChange={(value) => {
                      setCategory(value);
                      setDraftStatus('idle');
                    }}
                    disabled={readOnly}
                    options={[
                      { value: '', label: 'Chọn hạng mục' },
                      { value: 'hotel', label: 'Khách sạn' },
                      { value: 'transport', label: 'Di chuyển' },
                      { value: 'food', label: 'Ăn uống' },
                    ]}
                  />
                  <div className={styles.twoFields}>
                    <Input
                      label="Số tiền (VND)"
                      aria-label="Số tiền (VND)"
                      inputMode="numeric"
                      placeholder="Nhập số tiền"
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setDraftStatus('idle');
                      }}
                      disabled={readOnly}
                      leadingIcon={
                        <span className={styles.fieldChip}>
                          <Icon name="fund" size={18} />
                        </span>
                      }
                    />
                    <Input
                      label="Ngày chi"
                      type="date"
                      value={paidAt}
                      onChange={(e) => setPaidAt(e.target.value)}
                      disabled={readOnly}
                      leadingIcon={
                        <span className={styles.fieldChip}>
                          <Icon name="calendar" size={18} />
                        </span>
                      }
                    />
                  </div>
                  <Input
                    label="Ghi chú"
                    placeholder="Nhập ghi chú..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={readOnly}
                    leadingIcon={
                      <span className={styles.fieldChip}>
                        <Icon name="edit" size={18} />
                      </span>
                    }
                  />
                  {draftStatus === 'invalid' && (
                    <Alert tone="error" live>
                      Chọn hạng mục và nhập số tiền VND là số nguyên dương.
                    </Alert>
                  )}
                  <Button
                    onClick={() =>
                      setDraftStatus(
                        category && isMoneyVnd(amount) && amount !== '0' ? 'valid' : 'invalid',
                      )
                    }
                    disabled={readOnly || draftStatus === 'valid'}
                    icon={<Icon name="check" size={17} />}
                  >
                    {draftStatus === 'valid' ? 'Bản nháp hợp lệ' : 'Kiểm tra bản nháp'}
                  </Button>
                </section>
              ) : (
                <FinanceListCreateButton
                  ref={createExpenseRef}
                  icon={<Icon name="plus" size={18} />}
                  onClick={() => setCreatingExpense(true)}
                >
                  Tạo đề nghị chi
                </FinanceListCreateButton>
              )
            }
          />
        ) : financeSection === 'notes' ? (
          <PreviewFinanceList
            key="notes"
            searchLabel="Tìm khoản chi ngoài quỹ"
            empty="Chưa có khoản chi ngoài quỹ."
            icon="fileText"
            items={data.notes.map((item) => ({ ...item, title: item.description }))}
          />
        ) : financeSection === 'refunds' ? (
          <PreviewFinanceList
            key="refunds"
            searchLabel="Tìm khoản hoàn tiền"
            empty="Chưa có khoản hoàn tiền."
            icon="handover"
            items={data.refunds.map((item) => ({
              ...item,
              title: item.reason ?? item.presentation.displayName ?? 'Hoàn dư',
            }))}
          />
        ) : financeSection === 'closure' ? (
          <>
            <h3>Điều kiện đóng quỹ</h3>
            <p>Trạng thái: {fundStatusLabel(data.fund.status)}.</p>
            {data.blockers.length ? (
              <ul className={styles.simpleList}>
                {data.blockers.map((blocker) => (
                  <li key={blocker.code}>
                    <strong>{blocker.label}</strong>
                    <span>{formatMoneyVnd(blocker.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Không còn khoản cần xử lý.</p>
            )}
            <p>Bản xem trước chỉ hiển thị điều kiện, không thay đổi trạng thái quỹ.</p>
          </>
        ) : (
          <CapabilityNote tone="warning">
            Bản xem trước chưa có dữ liệu cho phần này. Mở một chuyến đi dùng dữ liệu hệ thống để
            thực hiện thao tác quỹ.
          </CapabilityNote>
        )}
      </FinanceSettings>
    </>
  );
}

export function FundPage() {
  const repository = useFundRepository();
  return repository.runtime ? (
    <GatewayFundPage runtime={repository.runtime} />
  ) : (
    <FixtureFundPage />
  );
}
function FixtureFundPage() {
  const { tripId = '' } = useParams();
  const { previewEnabled } = useOutletContext<RouteContext>();
  const tripRepository = useTripRepository();
  const repository = useFundRepository();
  const [scenario, setScenario] = useState<FundScenario>('success');
  const tripQuery = useQuery({
    queryKey: ['trip', 'detail', tripId, 'success'],
    queryFn: ({ signal }) => tripRepository.getTrip({ tripId, scenario: 'success', signal }),
  });
  const trip = tripQuery.data?.status === 'ready' ? tripQuery.data.data : null;
  const allowed =
    !!trip &&
    trip.id === tripId &&
    trip.permissions.canRead &&
    trip.currentMembership.leftAt === null;
  const fundQuery = useQuery({
    queryKey: ['fund', tripId, scenario],
    queryFn: ({ signal }) => repository.getFund({ tripId, scenario, signal }),
    enabled: allowed,
  });
  const result = fundQuery.data;
  const fund = result?.status === 'ready' ? result.data : null;
  const error =
    tripQuery.isError || fundQuery.isError
      ? { code: 'SERVICE_UNAVAILABLE' as const, correlationId: null, retryable: true }
      : tripQuery.data?.status === 'error'
        ? tripQuery.data.error
        : trip && !allowed
          ? { code: 'PERMISSION_DENIED' as const, correlationId: null, retryable: false }
          : result?.status === 'error'
            ? result.error
            : null;
  return (
    <section className={styles.page} data-flow="fund-preview" data-node-id="768:7778">
      {trip && <TripHero trip={trip} compact variant="landscape" />}
      {error ? (
        <ErrorState
          error={error}
          retry={() => {
            void tripQuery.refetch();
            void fundQuery.refetch();
          }}
        />
      ) : tripQuery.isPending || (allowed && fundQuery.isPending) ? (
        <ContentState state="loading" headingLevel={2} />
      ) : fund && trip ? (
        <FundWorkspace
          data={fund}
          tripName={trip.name}
          role={fund.viewerRole === 'HOLDER' ? 'HOLDER' : trip.currentMembership.role}
        />
      ) : (
        <ContentState state="empty" headingLevel={2} />
      )}
      {previewEnabled && (
        <details className="preview" data-preview="fund">
          <summary>Fund preview · Dữ liệu minh họa</summary>
          <Select
            label="Trạng thái quỹ"
            value={scenario}
            onChange={(e) => {
              const next = fundScenarios.find((item) => item === e.target.value);
              if (next) setScenario(next);
            }}
          >
            {fundScenarios.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
          {fund && (
            <p>
              Finance version {fund.fund.financeVersion} · {fund.viewerRole} · {fund.environment}{' '}
              fixture
            </p>
          )}
        </details>
      )}
    </section>
  );
}
