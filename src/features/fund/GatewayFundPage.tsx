import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FundRuntime,
  RuntimeFund,
  Destination,
  Contribution,
  ContributionRequest,
  Bank,
} from './model/runtime-fund';
import type { FundViewerRole } from './model/fund';
import type { TripDetailViewModel } from '../trips/model/trip-detail';
import type { CommandSession } from '../../shared/types/operations';
import type { LegacyCommandKind as CommandKind } from '../../shared/types/operations';
import { ExpensePanel } from './components/ExpensePanel';
import { FinancialNotesPanel } from './components/FinancialNotesPanel';
import { FinanceAction } from './components/FinanceAction';
import { FinanceDraftContext } from './components/FinanceDraftContext';
import {
  FinanceList,
  FinanceListCreateButton,
  FinanceListFilters,
  FinanceRowActions,
} from './components/FinanceList';
import { ContributionRoundList, contributionRoundLabels } from './components/ContributionRoundList';
import { RefundPanel } from './components/RefundPanel';
import { BankPicker } from './components/BankPicker';
import {
  PaymentAttemptStatus,
  fundReturnUrl,
  useContributionPayment,
  usePayosReturn,
} from './components/PayosCheckout';
import { ClosurePanel } from './components/ClosurePanel';
import { FinanceHistoryPanel } from './components/FinanceHistoryPanel';
import { HandoverPanel } from './components/HandoverPanel';
import { isFinanceCommand } from '../../shared/types/operations';
import { unresolved } from '../../shared/types/operations';
import { useTripRepository } from '../trips/repositories/repository-context';
import { useMembersRepositories } from '../members/repositories/members-context';
import { TripHero } from '../trips/components/TripHero';
import { Icon } from '../../shared/components/Icon';
import { Button } from '../../shared/components/Button';
import { Drawer } from '../../shared/components/Drawer';
import { ConfirmDialog } from '../../shared/components/Ui';
import { Input } from '../../shared/components/Input';
import { Badge } from '../../shared/components/Ui';
import { DropdownSelect } from '../../shared/components/DropdownSelect';
import { Alert } from '../../shared/components/Alert';
import { ContentState } from '../../shared/components/ContentState';
import { OperationStatus, useCommandSession } from '../../shared/components/OperationStatus';
import { toDomainError, money } from '../../shared/lib/runtime-validation';
import {
  validateContributionRequestDraft,
  type ContributionRequestErrors,
  type ContributionRequestField,
} from './model/contribution-request-form';
import type { MembershipViewModel } from '../members/model/members';
import {
  FinanceDetailFields,
  FinanceKpis,
  FinanceUnavailable,
} from './components/FinancePresentation';
import { FinanceTransactionPanel, type FinanceTransactionRow } from './components/FinanceDesktop';
import {
  canViewFinanceSection,
  FinanceSettings,
  type FinanceSection,
} from './components/FinanceSettings';
import workspaceStyles from './components/FinanceWorkspace.module.css';
import recordStyles from './components/FinanceRecords.module.css';
import styles from '../../shared/styles/DemoWorkspace.module.css';
import fundStyles from './FundPage.module.css';
import tripWorkspaceStyles from '../trips/components/TripWorkspace.module.css';

export const formatVnd = (value: string | null) =>
  value === null ? 'Chưa đặt' : value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
// The SVG comes from our own Finance service and was shape-checked by the decoder.
const svgDataUri = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
const labels: Record<CommandKind, string> = {
  enable: 'Bật quỹ',
  budget: 'Sửa ngân sách',
  'destination-create': 'Thêm tài khoản nhận',
  'destination-edit': 'Sửa tài khoản nhận',
  'destination-confirm': 'Xác nhận đích nhận',
  'request-create': 'Tạo đợt thu',
  'request-edit': 'Sửa đợt thu',
  amount: 'Sửa số tiền',
  waive: 'Miễn khoản đóng',
  cancel: 'Hủy khoản đóng',
  report: 'Báo đã chuyển',
  reject: 'Từ chối báo chuyển',
  confirm: 'Xác nhận đã nhận',
  leave: 'Rời chuyến đi',
  remove: 'Xóa thành viên',
};
const statusLabels = {
  PENDING: 'Chờ báo chuyển',
  TRANSFER_REPORTED: 'Đã báo chuyển',
  CONFIRMED: 'Đã xác nhận',
  WAIVED: 'Đã miễn',
  CANCELLED: 'Đã hủy',
  REVERSED: 'Đã đảo bút toán',
};
export function QueryError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <ContentState state="error" headingLevel={2} error={toDomainError(error)} onRetry={retry} />
  );
}
interface FormSpec {
  kind: CommandKind;
  resource?: Destination | Contribution | ContributionRequest | undefined;
  versions: Record<string, number>;
  recovery?: boolean;
}

function commandSection(kind: CommandKind): FinanceSection {
  if (kind === 'budget') return 'general';
  return kind.startsWith('destination-') ? 'receiving' : 'contributions';
}

function FundCommandForm({
  spec,
  trip,
  fund,
  destinations,
  members,
  session,
  banks,
  banksLoading,
  banksFailed,
  retryBanks,
  onEdit,
  onClose,
}: {
  spec: FormSpec;
  banks: readonly Bank[] | null;
  banksLoading: boolean;
  banksFailed: boolean;
  retryBanks: () => void;
  trip: TripDetailViewModel;
  fund: RuntimeFund | null;
  destinations: Destination[];
  members: readonly MembershipViewModel[];
  session: CommandSession;
  onEdit: () => void;
  onClose: () => void;
}) {
  const kind = spec.kind,
    resource = spec.resource;
  const destination = resource && 'destination_type' in resource ? resource : null;
  const request = resource && 'contributions' in resource ? resource : null;
  const contribution = resource && 'member_user_id' in resource ? resource : null;
  const [holder, setHolder] = useState(fund?.holder_user_id ?? '');
  const [budget, setBudget] = useState(fund?.budget_amount ?? '');
  const [bank, setBank] = useState(destination?.bank_code ?? '');
  const [destinationType, setDestinationType] = useState<'VIETQR' | 'MOMO_SANDBOX'>(
    destination?.destination_type ?? 'VIETQR',
  );
  const [phone, setPhone] = useState(destination?.momo_phone ?? '');
  const [account, setAccount] = useState(destination?.account_number ?? '');
  const [recipient, setRecipient] = useState(destination?.account_name ?? '');
  const [active, setActive] = useState(destination?.active ?? true);
  const [defaultDestination, setDefaultDestination] = useState(destination?.is_default ?? true);
  const [title, setTitle] = useState(request?.title ?? '');
  const [note, setNote] = useState(request?.note ?? '');
  const [due, setDue] = useState(''); // Blank on edit means omission, not clearing an existing deadline.
  const [amount, setAmount] = useState(contribution?.amount ?? '');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [destinationId, setDestinationId] = useState(
    destinations.find((d) => d.active && d.confirmed_by_holder_at)?.id ?? '',
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [requestErrors, setRequestErrors] = useState<ContributionRequestErrors>({});
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const contributionsErrorId = useId();
  const destinationFieldId = useId();
  const bankForm = ['enable', 'destination-create', 'destination-edit'].includes(kind);
  const requestForm = kind === 'request-create' || kind === 'request-edit';
  const clearRequestError = (field: ContributionRequestField) => {
    setRequestErrors((current) => {
      const clearGroup = field.startsWith('amount:') && current.contributions;
      if (!current[field] && !clearGroup) return current;
      const next = { ...current };
      delete next[field];
      if (clearGroup) delete next.contributions;
      return next;
    });
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    try {
      let body: Record<string, unknown> = { ...spec.versions };
      if (bankForm) {
        const bankCode = bank.trim();
        const accountNumber = account.replace(/\s+/g, '');
        if (destinationType === 'VIETQR') {
          if (!bankCode || !accountNumber || !recipient.trim())
            throw Error('Chọn ngân hàng, nhập số tài khoản và tên chủ tài khoản.');
          if (!/^[A-Za-z0-9]{1,19}$/.test(accountNumber))
            throw Error('Số tài khoản phải gồm 1–19 chữ cái hoặc chữ số, không tính khoảng trắng.');
          if (
            banks &&
            !banks.some(
              (item) => item.code.toUpperCase() === bankCode.toUpperCase() || item.bin === bankCode,
            )
          )
            throw Error('Chọn ngân hàng hỗ trợ VietQR hoặc nhập mã ngân hàng hợp lệ.');
        }
        if (destinationType === 'MOMO_SANDBOX' && !/^0[0-9]{9}$/.test(phone.trim()))
          throw Error('Nhập số điện thoại MoMo gồm 10 số, bắt đầu bằng 0.');
        const config = {
          destination_type: destinationType,
          ...(destinationType === 'VIETQR'
            ? {
                bank_code: bankCode,
                account_number: accountNumber,
                account_name: recipient.trim(),
              }
            : { momo_phone: phone.trim() }),
          active,
          is_default: defaultDestination,
        };
        if (kind === 'enable') {
          if (!members.some((m) => m.userId === holder && m.leftAt === null))
            throw Error('Chọn Holder đang là thành viên.');
          body = {
            holder_user_id: holder,
            currency: 'VND',
            destination: config,
            ...(budget === '' ? {} : { budget_amount: money(budget) }),
          };
        } else body = { ...body, ...config };
      } else if (kind === 'budget') body.budget_amount = budget === '' ? null : money(budget);
      else if (kind === 'amount') body.amount = money(amount, true);
      else if (requestForm) {
        const dueControl = e.currentTarget.elements.namedItem('due');
        const draft = validateContributionRequestDraft({
          creating: kind === 'request-create',
          recovery: spec.recovery ?? false,
          title,
          note,
          due,
          dueInvalid:
            dueControl instanceof HTMLInputElement &&
            (dueControl.validity.badInput || dueControl.validity.stepMismatch),
          timezone: trip.timezone,
          destinations,
          destinationId,
          members,
          amounts,
        });
        setRequestErrors(draft.errors);
        const [invalidField] = Object.keys(draft.errors);
        if (invalidField) {
          setError('');
          setFailedKey(null);
          const field =
            invalidField === 'destination'
              ? document.getElementById(destinationFieldId)
              : e.currentTarget.elements.namedItem(invalidField);
          if (field instanceof HTMLElement) field.focus();
          return;
        }
        body = { ...body, ...draft.body };
      } else if (['waive', 'cancel', 'reject'].includes(kind)) {
        if (!reason.trim())
          throw Error('Nhập lý do rõ ràng, không kèm thông tin ngân hàng hoặc bí mật.');
        body.reason = reason.trim();
      }
      setError('');
      setFailedKey(null);
      setPending(true);
      if (spec.recovery) await session.retry(body);
      else
        await session.submit({
          kind,
          tripId: trip.id,
          actorId: trip.currentMembership.userId,
          ...(fund ? { fundId: fund.id } : {}),
          ...(resource ? { resourceId: resource.id } : {}),
          body,
        });
      const result = session.getSnapshot();
      if (result.state === 'FAILED') setFailedKey(result.intent?.key ?? null);
      else onClose();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message !== 'Invalid int64'
          ? cause.message
          : 'Số tiền phải là chuỗi số nguyên VND từ 1 tới 9223372036854775807 (ngân sách cho phép 0).',
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <form
      className={styles.form}
      noValidate={requestForm}
      onChange={() => {
        onEdit();
        if (requestForm) {
          setError('');
          setFailedKey(null);
        }
      }}
      onSubmit={(e) => void submit(e)}
      aria-label={labels[kind]}
    >
      {failedKey && failedKey === session.getSnapshot().intent?.key && (
        <OperationStatus session={session} issuesOnly showCheckResult={false} />
      )}
      {error && (
        <Alert tone="error" live>
          {error}
        </Alert>
      )}
      {kind === 'enable' && (
        <DropdownSelect
          label="Người giữ quỹ (Holder)"
          placeholder="Chọn thành viên"
          options={members
            .filter((m) => !m.leftAt)
            .map((m) => ({
              value: m.userId,
              label: m.presentation.displayName ?? m.userId.slice(0, 8),
            }))}
          value={holder}
          onValueChange={(value) => {
            onEdit();
            setHolder(value);
          }}
          required
        />
      )}
      {(kind === 'enable' || kind === 'budget') && (
        <Input
          label="Ngân sách (VND)"
          inputMode="numeric"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          hint="Để trống để không đặt ngân sách. Ngân sách không làm tăng số dư."
        />
      )}
      {bankForm && (
        <>
          <DropdownSelect
            label="Loại đích nhận"
            value={destinationType}
            disabled={kind === 'destination-edit'}
            onValueChange={(value) => {
              onEdit();
              setDestinationType(value);
            }}
            options={[
              { value: 'VIETQR', label: 'Ngân hàng · VietQR' },
              { value: 'MOMO_SANDBOX', label: 'MoMo · Sandbox thử nghiệm' },
            ]}
          />
          {destinationType === 'MOMO_SANDBOX' ? (
            <Input
              label="Số điện thoại MoMo Sandbox"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              inputMode="tel"
              maxLength={10}
              hint="Dùng để thử nghiệm, không chuyển tiền thật."
            />
          ) : (
            <>
              <BankPicker
                banks={banks}
                searchable={false}
                loading={banksLoading}
                failed={banksFailed}
                retry={retryBanks}
                value={bank}
                onChange={(value) => {
                  onEdit();
                  setBank(value);
                }}
              />
              <Input
                label="Số tài khoản"
                value={account}
                maxLength={30}
                onChange={(e) => setAccount(e.target.value)}
                required
                autoComplete="off"
                hint="Chữ và số, tối đa 19 ký tự theo chuẩn NAPAS; khoảng trắng sẽ được bỏ."
              />
              <Input
                label="Tên chủ tài khoản"
                value={recipient}
                maxLength={150}
                onChange={(e) => setRecipient(e.target.value)}
                required
                hint="Ghi như ngân hàng in; thành viên thấy tên này khi chuyển khoản."
              />
            </>
          )}
          <label>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />{' '}
            Đích đang hoạt động
          </label>
          <label>
            <input
              type="checkbox"
              checked={defaultDestination}
              onChange={(e) => setDefaultDestination(e.target.checked)}
            />{' '}
            Đích mặc định
          </label>
          <p>Người giữ quỹ cần xác nhận thông tin nhận tiền trước khi tạo đợt thu.</p>
        </>
      )}
      {requestForm && (
        <>
          <Input
            label="Tên đợt thu"
            name="title"
            value={title}
            error={requestErrors.title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              clearRequestError('title');
            }}
            required
          />
          <Input
            label="Ghi chú đợt thu"
            name="note"
            value={note}
            error={requestErrors.note}
            maxLength={2000}
            onChange={(e) => {
              setNote(e.target.value);
              clearRequestError('note');
            }}
          />
          <Input
            label={`Hạn thu (${trip.timezone})`}
            name="due"
            type="datetime-local"
            value={due}
            error={requestErrors.due}
            onChange={(e) => {
              setDue(e.target.value);
              clearRequestError('due');
            }}
            hint={
              request?.due_at
                ? `Đang lưu: ${new Date(request.due_at).toLocaleString('vi-VN', { timeZone: trip.timezone })}. Để trống để giữ nguyên hạn thu.`
                : kind === 'request-create'
                  ? 'Không bắt buộc. Chọn thời điểm trong tương lai.'
                  : 'Không bắt buộc.'
            }
          />
          {kind === 'request-create' && (
            <>
              <DropdownSelect
                id={destinationFieldId}
                label="Đích nhận đã xác nhận"
                placeholder="Chọn đích nhận"
                value={destinationId}
                error={requestErrors.destination}
                onValueChange={(value) => {
                  onEdit();
                  setDestinationId(value);
                  clearRequestError('destination');
                  setError('');
                  setFailedKey(null);
                }}
                options={destinations
                  .filter((d) => d.active && d.confirmed_by_holder_at)
                  .map((d) => ({
                    value: d.id,
                    label: `${d.account_name ?? 'MoMo Sandbox'} · ${d.bank_code ?? 'Ví thử nghiệm'} · ${d.account_number ?? d.momo_phone}`,
                  }))}
                required
              />
              <fieldset
                name="contributions"
                tabIndex={-1}
                aria-describedby={requestErrors.contributions ? contributionsErrorId : undefined}
              >
                <legend>Số tiền từng người (VND) — để trống để bỏ qua</legend>
                {requestErrors.contributions && (
                  <Alert tone="error">
                    <span id={contributionsErrorId}>{requestErrors.contributions}</span>
                  </Alert>
                )}
                {members
                  .filter((m) => !m.leftAt)
                  .map((m) => (
                    <Input
                      key={m.id}
                      name={`amount:${m.userId}`}
                      label={`Khoản đóng · ${m.presentation.displayName ?? m.userId.slice(0, 8)}`}
                      inputMode="numeric"
                      value={amounts[m.userId] ?? ''}
                      error={requestErrors[`amount:${m.userId}`]}
                      onChange={(e) => {
                        setAmounts((a) => ({ ...a, [m.userId]: e.target.value }));
                        clearRequestError(`amount:${m.userId}`);
                      }}
                    />
                  ))}
              </fieldset>
            </>
          )}
        </>
      )}
      {kind === 'amount' && (
        <Input
          label="Số tiền mới (VND)"
          value={amount}
          inputMode="numeric"
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      )}
      {['reject', 'waive', 'cancel'].includes(kind) && (
        <Input
          label="Lý do"
          value={reason}
          maxLength={1000}
          onChange={(e) => setReason(e.target.value)}
          required
        />
      )}
      {contribution && (
        <p>
          {statusLabels[contribution.status]} · {formatVnd(contribution.amount)}. Không sửa số tiền
          khi xác nhận.
        </p>
      )}
      {kind === 'destination-confirm' && (
        <p>
          Xác nhận trách nhiệm với thông tin nhận tiền này. Thao tác không xác minh tài khoản ngân
          hàng.
        </p>
      )}
      <Button type="submit" loading={pending} disabled={pending}>
        {spec.recovery ? 'Đối chiếu và gửi lại yêu cầu cũ' : 'Xác nhận · ' + labels[kind]}
      </Button>
    </form>
  );
}

function FundWorkspace({ trip, runtime }: { trip: TripDetailViewModel; runtime: FundRuntime }) {
  const actor = trip.currentMembership.userId,
    qc = useQueryClient();
  const { membership } = useMembersRepositories();
  const session = runtime.commands.forScope(actor, trip.id);
  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['finance', actor, trip.id] });
    void qc.invalidateQueries({ queryKey: ['trip', 'detail', trip.id] });
  }, [qc, actor, trip.id]);
  const op = useCommandSession(session, refresh, { checkUnknown: true });
  const reload = () => {
    refresh();
    if (op.state === 'UNKNOWN' || op.state === 'PENDING_RECOVERY') void session.check();
  };
  const [form, setForm] = useState<FormSpec | null>(null);
  const [formEdited, setFormEdited] = useState(false);
  const instructionTriggerRef = useRef<HTMLElement | null>(null);
  const instructionHeadingRef = useRef<HTMLHeadingElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [financeSection, setFinanceSection] = useState<FinanceSection>('general');
  const [roundSearch, setRoundSearch] = useState('');
  const [roundStatus, setRoundStatus] = useState<ContributionRequest['status'] | ''>('');
  type ExitTarget = FinanceSection | 'back' | 'dismiss' | 'close-instruction';
  const [exitIntent, setExitIntent] = useState<ExitTarget | null>(null);
  const exitReturnFocusRef = useRef<HTMLElement | null>(null);
  const [childDraftId, setChildDraftId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [instructionId, setInstructionId] = useState<string | null>(null);
  const financeSettingsRef = useRef<HTMLButtonElement>(null);
  const requestCreateRef = useRef<HTMLButtonElement>(null);
  const destinationCreateRef = useRef<HTMLButtonElement>(null);
  const formHeadingRef = useRef<HTMLHeadingElement>(null);
  const formTriggerRef = useRef<HTMLElement | null>(null);
  const enableTriggerRef = useRef<HTMLButtonElement>(null);
  const refreshButtonRef = useRef<HTMLButtonElement>(null);
  const fundQuery = useQuery({
    queryKey: ['finance', actor, trip.id, 'fund'],
    queryFn: ({ signal }) => runtime.fund(trip.id, signal),
  });
  const fund = fundQuery.data ?? null;
  const fundShown = fundQuery.isSuccess && !!fund;
  const fundShownRef = useRef(fundShown);
  useEffect(() => {
    const wasShown = fundShownRef.current;
    fundShownRef.current = fundShown;
    if (wasShown && !fundShown && document.activeElement === document.body)
      refreshButtonRef.current?.focus();
  }, [fundShown]);
  const membersQuery = useInfiniteQuery({
    queryKey: ['members', trip.id, 'fund', actor],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ signal, pageParam }) => {
      const r = await membership.listMembers({
        tripId: trip.id,
        scenario: 'success',
        signal,
        ...(pageParam ? { cursor: pageParam } : {}),
        limit: 100,
      });
      if (r.status === 'error') throw r.error;
      return r.status === 'ready' ? r.data : { items: [], nextCursor: null };
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const members = [
    ...new Map(
      (membersQuery.data?.pages.flatMap((p) => p.items) ?? []).map((m) => [m.id, m]),
    ).values(),
  ];
  const destinations = useQuery({
    queryKey: ['finance', actor, trip.id, 'destinations', fund?.id],
    enabled: !!fund,
    queryFn: ({ signal }) => runtime.destinations(fund!.id, signal),
  });
  const requests = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'requests', fund?.id],
    initialPageParam: undefined as string | undefined,
    enabled: !!fund,
    queryFn: ({ pageParam, signal }) => runtime.requests(fund!.id, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const contributions = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'contributions', fund?.id],
    initialPageParam: undefined as string | undefined,
    enabled: !!fund,
    queryFn: ({ pageParam, signal }) => runtime.contributions(fund!.id, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const ledger = useInfiniteQuery({
    queryKey: ['finance', actor, trip.id, 'ledger', fund?.id],
    initialPageParam: undefined as string | undefined,
    enabled: !!fund,
    queryFn: ({ pageParam, signal }) => runtime.ledger(fund!.id, pageParam, signal),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  const instruction = useQuery({
    queryKey: ['finance', actor, trip.id, 'instruction', instructionId],
    enabled: !!instructionId,
    queryFn: ({ signal }) => runtime.instruction(instructionId!, signal),
    gcTime: 0,
  });
  const payment = useContributionPayment(runtime, actor, trip.id, session, instructionId);
  usePayosReturn(runtime, actor, trip.id, refresh);
  const [copied, setCopied] = useState('');
  const copyText = (value: string, done: string) => {
    if (!navigator.clipboard?.writeText) {
      setCopied('Trình duyệt không hỗ trợ sao chép; hãy chọn và sao chép thủ công.');
      return;
    }
    void navigator.clipboard.writeText(value).then(
      () => setCopied(done),
      () => setCopied('Không sao chép được; hãy chọn và sao chép thủ công.'),
    );
  };
  // Bank directory is static reference data; a failed read falls back to a code field.
  const bankFormOpen =
    form?.kind === 'enable' ||
    form?.kind === 'destination-create' ||
    form?.kind === 'destination-edit';
  const banks = useQuery({
    queryKey: ['finance', 'banks'],
    enabled: bankFormOpen,
    queryFn: ({ signal }) => runtime.banks(signal),
    staleTime: 86_400_000,
    retry: 1,
  });
  const name = (id: string) =>
    members.find((m) => m.userId === id)?.presentation.displayName ?? `User ${id.slice(0, 8)}`;
  const owner = trip.currentMembership.role === 'OWNER',
    holder = fund?.holder_user_id === actor;
  const role: FundViewerRole = holder ? 'HOLDER' : owner ? 'OWNER' : 'MEMBER';
  // A refresh can change the holder while a management section is open.
  if (!canViewFinanceSection(financeSection, role)) {
    setFinanceSection('general');
    setForm(null);
    setExitIntent(null);
    setChildDraftId(null);
  }
  const baseBlocked =
    op.busy ||
    unresolved(op) ||
    fundQuery.isError ||
    // A receipt settles the command before its invalidated projections finish
    // loading. New forms must snapshot versions from the completed reads.
    fundQuery.isFetching ||
    destinations.isFetching ||
    requests.isFetching ||
    contributions.isFetching ||
    membersQuery.isFetching ||
    trip.archivedAt !== null;
  const blocked = baseBlocked || (fund !== null && fund.status !== 'OPEN');
  const hasConfirmedDestination = destinations.data?.some(
    (d) => d.active && d.confirmed_by_holder_at,
  );
  const needsReceivingSetup =
    fund?.status === 'OPEN' && destinations.isSuccess && !hasConfirmedDestination;
  const rememberFormTrigger = () => {
    if (document.activeElement instanceof HTMLElement) {
      formTriggerRef.current = document.activeElement;
    }
  };
  const focusOpenForm = () => {
    formHeadingRef.current?.focus({ preventScroll: true });
    formHeadingRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const open = (kind: CommandKind, resource?: FormSpec['resource']) => {
    const section = commandSection(kind);
    if (childDraftId || op.busy || !canViewFinanceSection(section, role)) return;
    if (form) {
      if (form.kind === kind && form.resource?.id === resource?.id) requestExit('back');
      else focusOpenForm();
      return;
    }
    rememberFormTrigger();
    if (kind !== 'enable') {
      setFinanceSection(section);
      setSettingsOpen(true);
    }
    setInstructionId(null);
    setFormEdited(false);
    setForm({
      kind,
      resource,
      versions: {
        ...(fund ? { expected_finance_version: fund.finance_version } : {}),
        ...(resource ? { expected_version: resource.version } : {}),
      },
    });
  };
  const closeForm = useCallback(() => {
    setExitIntent(null);
    const trigger = formTriggerRef.current ?? enableTriggerRef.current;
    exitReturnFocusRef.current = trigger;
    formTriggerRef.current = null;
    setForm(null);
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected && !trigger.hasAttribute('disabled')) trigger.focus();
      else {
        const sectionButton = settingsOpen
          ? document.getElementById(`fund-settings-${financeSection}-toggle`)
          : null;
        const createButton =
          financeSection === 'contributions'
            ? requestCreateRef.current
            : financeSection === 'receiving'
              ? destinationCreateRef.current
              : null;
        (
          createButton ??
          sectionButton ??
          financeSettingsRef.current ??
          refreshButtonRef.current
        )?.focus();
      }
    });
  }, [settingsOpen, financeSection]);
  const cancelExit = () => setExitIntent(null);
  function leave(target: ExitTarget) {
    setExitIntent(null);
    setChildDraftId(null);
    if (target === 'back') {
      closeForm();
      return;
    }
    setForm(null);
    setInstructionId(null);
    setCopied('');
    formTriggerRef.current = null;
    if (target === 'dismiss') {
      exitReturnFocusRef.current = financeSettingsRef.current ?? refreshButtonRef.current;
      setSettingsOpen(false);
      window.requestAnimationFrame(() =>
        (financeSettingsRef.current ?? refreshButtonRef.current)?.focus(),
      );
    } else if (target === 'close-instruction') {
      exitReturnFocusRef.current = instructionTriggerRef.current;
      window.requestAnimationFrame(() => instructionTriggerRef.current?.focus());
    } else {
      exitReturnFocusRef.current = document.getElementById('fund-settings-heading');
      setFinanceSection(target);
    }
  }
  function requestExit(target: ExitTarget) {
    if (op.busy || uploading) return;
    if ((form && formEdited) || childDraftId) {
      exitReturnFocusRef.current =
        formHeadingRef.current ??
        (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      setExitIntent(target);
    } else leave(target);
  }
  useEffect(() => {
    if (!form) return;
    const frame = window.requestAnimationFrame(() => {
      formHeadingRef.current?.focus({ preventScroll: true });
      formHeadingRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [form]);
  const data = <T extends { id: string }>(pages: { items: T[] }[] | undefined): T[] => [
    ...new Map((pages?.flatMap((p) => p.items) ?? []).map((row) => [row.id, row])).values(),
  ];
  const requestRows = data(requests.data?.pages);
  const contributionRows = data(contributions.data?.pages);
  const transactionRows: FinanceTransactionRow[] = data(ledger.data?.pages).map((row) => ({
    id: row.id,
    type: row.transaction_type,
    title:
      row.reason ??
      {
        CONTRIBUTION: 'Đợt đóng góp',
        EXPENSE: 'Khoản chi',
        REFUND: 'Hoàn tiền',
        REVERSAL: 'Điều chỉnh',
      }[row.transaction_type],
    timeLabel: new Date(row.created_at).toLocaleString('vi-VN', { timeZone: trip.timezone }),
    memberId: row.actor_user_id,
    memberName: row.actor_user_id ? name(row.actor_user_id) : null,
    actorName: row.actor_user_id ? name(row.actor_user_id) : 'Chưa xác định',
    amount: row.amount,
    direction: row.direction,
    sequence: row.sequence,
    balanceAfter: row.balance_after,
    reason: row.reason,
  }));
  const discardConfirmation = exitIntent && (
    <ConfirmDialog
      open
      returnFocusRef={exitReturnFocusRef}
      title="Thoát và bỏ bản nháp?"
      description="Các thay đổi chưa gửi trong biểu mẫu này sẽ bị xóa."
      cancelLabel="Tiếp tục chỉnh sửa"
      confirmLabel="Bỏ bản nháp và thoát"
      disabled={op.busy || uploading}
      onCancel={cancelExit}
      onConfirm={() => leave(exitIntent)}
    />
  );
  const renderCommand = () => {
    if (!form) return null;
    const creating = form.kind === 'request-create' || form.kind === 'destination-create';
    return (
      <section
        id="fund-command-form"
        className={workspaceStyles.inlineForm}
        data-create={creating || undefined}
        aria-label={form.kind === 'enable' ? 'Thiết lập bật quỹ' : 'Biểu mẫu thao tác quỹ'}
      >
        <div className={workspaceStyles.panelHeader}>
          <h3 ref={formHeadingRef} tabIndex={-1}>
            {labels[form.kind]}
          </h3>
          <Button variant="plain" disabled={op.busy} onClick={() => requestExit('back')}>
            {creating ? 'Quay lại' : 'Đóng biểu mẫu'}
          </Button>
        </div>
        <FundCommandForm
          key={form.kind + ':' + (form.resource?.id ?? '')}
          spec={form}
          trip={trip}
          fund={fund}
          destinations={destinations.data ?? []}
          members={members}
          session={session}
          banks={banks.data ?? null}
          banksLoading={banks.isFetching}
          banksFailed={banks.isError}
          retryBanks={() => void banks.refetch()}
          onEdit={() => setFormEdited(true)}
          onClose={closeForm}
        />
      </section>
    );
  };
  // payOS is offered on the transfer instruction of the viewer's own PENDING contribution only
  // when Finance says payOS pays into exactly this destination.
  const instructionOwed =
    contributionRows.find((row) => row.id === instructionId) ??
    requestRows.flatMap((row) => row.contributions).find((row) => row.id === instructionId);
  const ownInstruction = instructionOwed?.member_user_id === actor;
  const payosReturnUrl = fundReturnUrl(trip.id);
  const offerPayos =
    !!runtime.paymentAttempt &&
    !!fund &&
    ownInstruction &&
    instructionOwed?.status === 'PENDING' &&
    !!instruction.data?.online_payment_providers.includes('PAYOS') &&
    !!payosReturnUrl &&
    !payment.open;
  const renderInstruction = () => (
    <section aria-label="Mã QR chuyển khoản">
      <h3 tabIndex={-1} ref={instructionHeadingRef}>
        Mã QR chuyển khoản
      </h3>
      <Button variant="outline" onClick={() => requestExit('close-instruction')}>
        Đóng hướng dẫn
      </Button>
      {ownInstruction && payment.recoveryNeeded && (
        <Button disabled={op.busy} onClick={payment.retry}>
          Khôi phục mã thanh toán từ yêu cầu cũ
        </Button>
      )}
      {ownInstruction && payment.attemptId && <PaymentAttemptStatus attempt={payment.attempt} />}
      {instruction.isError && ownInstruction && payment.open ? (
        <p>Mã QR chuyển khoản tạm ẩn trong lúc thanh toán trực tuyến đang xử lý.</p>
      ) : instruction.isError ? (
        <QueryError error={instruction.error} retry={() => void instruction.refetch()} />
      ) : instruction.data ? (
        (() => {
          const info = instruction.data;
          const owed = instructionOwed;
          return (
            <div className={fundStyles.qrPanel}>
              <p className={fundStyles.qrAmount}>
                <span>Số tiền cần chuyển</span>
                <strong>{formatVnd(info.amount)}</strong>
              </p>
              <div className={fundStyles.qrLayout}>
                <img
                  className={fundStyles.qr}
                  src={svgDataUri(info.qr_svg)}
                  alt={`Mã VietQR chuyển ${formatVnd(info.amount)} tới ${info.bank_name}`}
                  width={280}
                  height={280}
                />
                <dl className={fundStyles.qrDetails}>
                  <div>
                    <dt>Ngân hàng</dt>
                    <dd>
                      {info.bank_name} ({info.bank_code})
                    </dd>
                  </div>
                  <div>
                    <dt>Số tài khoản</dt>
                    <dd className={fundStyles.qrCopyRow}>
                      <span className={fundStyles.qrMono}>{info.account_number}</span>
                      <Button
                        variant="plain"
                        aria-label="Sao chép số tài khoản"
                        onClick={() => copyText(info.account_number, 'Đã sao chép số tài khoản.')}
                      >
                        Sao chép
                      </Button>
                    </dd>
                  </div>
                  <div>
                    <dt>Chủ tài khoản</dt>
                    <dd>{info.recipient_name}</dd>
                  </div>
                  <div>
                    <dt>Nội dung chuyển khoản</dt>
                    <dd className={fundStyles.qrCopyRow}>
                      <span className={fundStyles.qrMono}>{info.reference}</span>
                      <Button
                        variant="plain"
                        aria-label="Sao chép nội dung chuyển khoản"
                        onClick={() =>
                          copyText(info.reference, 'Đã sao chép nội dung chuyển khoản.')
                        }
                      >
                        Sao chép
                      </Button>
                    </dd>
                  </div>
                </dl>
              </div>
              {copied && <p role="status">{copied}</p>}
              {info.warning && <p>{info.warning}</p>}
              {offerPayos && payment.storageError && (
                <Alert tone="error">
                  Không lưu được mã thanh toán trong trình duyệt nên tạm khóa thanh toán payOS. Hãy
                  chuyển khoản bằng mã QR.
                </Alert>
              )}
              {owed?.status === 'PENDING' && owed.member_user_id === actor && (
                <div className={styles.actions}>
                  {offerPayos && fund && payosReturnUrl && (
                    <FinanceAction
                      label="Thanh toán qua payOS"
                      payment="PAYOS"
                      variant="primary"
                      session={session}
                      disabled={blocked || payment.storageError}
                      definition={{
                        kind: 'payment-create',
                        actorId: actor,
                        tripId: trip.id,
                        fundId: fund.id,
                        resourceId: owed.id,
                        body: {
                          provider: 'PAYOS',
                          return_url: payosReturnUrl,
                          expected_version: owed.version,
                          expected_finance_version: fund.finance_version,
                        },
                      }}
                    />
                  )}
                  <Button
                    variant={offerPayos ? 'outline' : 'primary'}
                    disabled={blocked || payment.open}
                    onClick={() => {
                      setInstructionId(null);
                      setCopied('');
                      open('report', owed);
                    }}
                  >
                    Tôi đã chuyển — Báo đã chuyển
                  </Button>
                </div>
              )}
            </div>
          );
        })()
      ) : (
        <ContentState state="loading" />
      )}
    </section>
  );

  const renderContribution = (c: Contribution, currentFund: RuntimeFund) => {
    const memberName = name(c.member_user_id);
    return (
      <li
        key={c.id}
        className={recordStyles.contributionRow}
        data-testid={'contribution-' + c.member_user_id}
      >
        <div className={recordStyles.contributionColumns}>
          <div className={recordStyles.contributionMember}>
            <span className={recordStyles.avatar} aria-hidden="true">
              {memberName
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part.charAt(0))
                .join('')
                .toLocaleUpperCase('vi-VN')}
            </span>
            <strong>{memberName}</strong>
          </div>
          <strong>{formatVnd(c.amount)}</strong>
          <span>
            <Badge
              tone={
                c.status === 'CONFIRMED'
                  ? 'success'
                  : c.status === 'PENDING' || c.status === 'TRANSFER_REPORTED'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {statusLabels[c.status]}
            </Badge>
          </span>
          <span className={recordStyles.contributionNote}>
            {c.cancelled_reason ? `Lý do hủy: ${c.cancelled_reason}` : '—'}
          </span>
        </div>
        <div className={recordStyles.contributionActions}>
          {c.rejected_reason && <p>Lý do từ chối gần nhất: {c.rejected_reason}</p>}
          {c.waived_reason && <p>Lý do miễn: {c.waived_reason}</p>}
        </div>
        <FinanceRowActions label={'Thao tác khoản đóng của ' + memberName}>
          {c.status === 'CONFIRMED' && holder && (
            <FinanceAction
              label="Đảo khoản đóng"
              session={session}
              disabled={
                blocked ||
                fundQuery.isError ||
                contributions.isError ||
                requests.isError ||
                requestRows.some((r) => r.id === c.request_id && r.status !== 'OPEN')
              }
              fields={[{ key: 'reason', label: 'Lý do đảo khoản đóng', required: true }]}
              description="Giữ giao dịch gốc và tạo giao dịch đảo. Backend kiểm tra đợt đóng còn mở, số dư khả dụng và các giao dịch đang đối chiếu."
              definition={{
                kind: 'contribution-reverse',
                actorId: actor,
                tripId: trip.id,
                fundId: currentFund.id,
                resourceId: c.id,
                body: {
                  expected_version: c.version,
                  expected_finance_version: currentFund.finance_version,
                },
              }}
            />
          )}
          {c.status === 'PENDING' && c.member_user_id === actor && (
            <>
              <Button
                variant="outline"
                disabled={blocked || !!form || !!childDraftId}
                aria-expanded={instructionId === c.id}
                onClick={(event) => {
                  if (instructionId === c.id) {
                    requestExit('close-instruction');
                    return;
                  }
                  instructionTriggerRef.current = event.currentTarget;
                  setCopied('');
                  setInstructionId(c.id);
                  window.requestAnimationFrame(() => instructionHeadingRef.current?.focus());
                }}
              >
                Mã QR chuyển khoản
              </Button>
              <Button disabled={blocked} onClick={() => open('report', c)}>
                Báo đã chuyển
              </Button>
            </>
          )}
          {c.status === 'TRANSFER_REPORTED' && holder && (
            <>
              <Button disabled={blocked} onClick={() => open('confirm', c)}>
                Xác nhận đã nhận
              </Button>
              <Button variant="outline" disabled={blocked} onClick={() => open('reject', c)}>
                Từ chối báo chuyển
              </Button>
            </>
          )}
          {c.status === 'PENDING' && owner && (
            <>
              <Button variant="outline" disabled={blocked} onClick={() => open('amount', c)}>
                Sửa số tiền
              </Button>
              <Button variant="outline" disabled={blocked} onClick={() => open('waive', c)}>
                Miễn khoản đóng
              </Button>
              <Button variant="outline" disabled={blocked} onClick={() => open('cancel', c)}>
                Hủy khoản đóng
              </Button>
            </>
          )}
        </FinanceRowActions>
        <div className={recordStyles.contributionActions}>
          {form?.resource?.id === c.id && renderCommand()}
          {instructionId === c.id && renderInstruction()}
        </div>
      </li>
    );
  };
  const creatingRound = form?.kind === 'request-create';
  const creatingDestination = form?.kind === 'destination-create';
  const editingRound = !!form || !!childDraftId || !!instructionId;
  const usesListToolbar =
    financeSection === 'contributions' ||
    financeSection === 'receiving' ||
    (financeSection === 'expenses' && !!runtime.expenses) ||
    (financeSection === 'notes' && !!runtime.notes) ||
    (financeSection === 'refunds' && !!runtime.refunds) ||
    (financeSection === 'handover' && !!runtime.handovers) ||
    (financeSection === 'closure' && !!runtime.closures && !!runtime.closure);
  const reloadButton = (
    <Button ref={refreshButtonRef} variant="outline" onClick={reload}>
      Tải lại quỹ
    </Button>
  );
  const loadMoreMembers = membersQuery.hasNextPage ? (
    <Button variant="outline" onClick={() => void membersQuery.fetchNextPage()}>
      Tải thêm thành viên
    </Button>
  ) : null;
  const intent = op.intent;
  const canReenterCommand =
    intent &&
    !isFinanceCommand(intent.kind) &&
    canViewFinanceSection(commandSection(intent.kind), role);
  const reenterCommand = () => {
    if (!intent || isFinanceCommand(intent.kind)) return;
    if (form) {
      focusOpenForm();
      return;
    }
    rememberFormTrigger();
    if (intent.kind !== 'enable') {
      setFinanceSection(commandSection(intent.kind));
      setSettingsOpen(true);
    }
    setFormEdited(false);
    setForm({
      kind: intent.kind,
      recovery: true,
      versions: intent.versions,
      resource: destinations.data?.find((d) => d.id === intent.resourceId),
    });
  };
  const operationNotice = unresolved(op) && (
    <OperationStatus
      session={session}
      {...(canReenterCommand ? { onReenter: reenterCommand } : {})}
      issuesOnly
      showCheckResult={false}
    />
  );
  const enableOpen = form?.kind === 'enable';
  const fundReadError = fundQuery.isError && (
    <QueryError error={fundQuery.error} retry={() => void fundQuery.refetch()} />
  );
  const memberReadError = membersQuery.isError && (
    <QueryError error={membersQuery.error} retry={() => void membersQuery.refetch()} />
  );
  return (
    <FinanceDraftContext.Provider
      value={{
        activeId: form ? 'fund-command' : childDraftId,
        setActiveId: setChildDraftId,
        setUploadInProgress: setUploading,
      }}
    >
      {!settingsOpen && !enableOpen && operationNotice}
      {!fundShown && <div className={styles.actions}>{reloadButton}</div>}
      {!settingsOpen && !enableOpen && memberReadError}
      {fundShown && fund && (
        <>
          <FinanceKpis
            budget={fund.budget_amount}
            balance={fund.current_balance}
            reserved={fund.reserved_refund}
            available={fund.available_balance}
            format={formatVnd}
          />
        </>
      )}
      {fundQuery.isError ? (
        !settingsOpen && !enableOpen && fundReadError
      ) : fundQuery.isPending ? (
        <ContentState state="loading" />
      ) : !fund ? (
        <section className={styles.panel} aria-label="Thiết lập quỹ nhóm">
          <h2>Chuyến đi chưa bật quỹ</h2>
          <p>Chủ chuyến có thể chọn người giữ quỹ và thêm thông tin nhận tiền.</p>
          <div className={styles.actions}>
            {owner && (
              <Button
                ref={enableTriggerRef}
                disabled={blocked || !members.length}
                aria-haspopup="dialog"
                onClick={() => open('enable')}
              >
                Bật quỹ
              </Button>
            )}
            {loadMoreMembers}
          </div>
        </section>
      ) : null}
      {enableOpen && (
        <Drawer
          open
          side="center"
          label="Thiết lập bật quỹ"
          showHeader={false}
          initialFocusRef={formHeadingRef}
          returnFocusRef={enableTriggerRef}
          onDismiss={() => (exitIntent ? cancelExit() : requestExit('back'))}
        >
          {operationNotice}
          {fundReadError}
          {memberReadError}
          {renderCommand()}
          {discardConfirmation}
        </Drawer>
      )}
      {fund && (fundShown || settingsOpen) && (
        <FinanceSettings
          open={settingsOpen && !enableOpen}
          onDismiss={() => (exitIntent ? cancelExit() : requestExit('dismiss'))}
          section={financeSection}
          onSectionChange={(section) => {
            if (section !== financeSection) requestExit(section);
          }}
          tripName={trip.name}
          status={fund.status}
          role={role}
          count={
            financeSection === 'contributions' && !creatingRound && requests.isSuccess
              ? requestRows.length
              : financeSection === 'receiving' && !creatingDestination && destinations.isSuccess
                ? destinations.data.length
                : undefined
          }
          returnFocusRef={financeSettingsRef}
          toolbar={
            !usesListToolbar && (
              <Button variant="outline" onClick={reload}>
                Tải lại quỹ
              </Button>
            )
          }
        >
          <div className={workspaceStyles.workspace}>
            {operationNotice}
            {fundReadError}
            {memberReadError}
            {discardConfirmation}
            <div className={workspaceStyles.sectionStack}>
              {financeSection === 'general' ? (
                <div className={workspaceStyles.general}>
                  <FinanceDetailFields
                    fields={[
                      ['Tên quỹ', 'Quỹ nhóm – ' + trip.name],
                      ['Ngân sách mục tiêu', formatVnd(fund.budget_amount)],
                      [
                        'Trạng thái quỹ',
                        fund.status === 'OPEN'
                          ? 'Đang mở'
                          : fund.status === 'CLOSING'
                            ? 'Đang đóng'
                            : 'Đã đóng',
                      ],
                      ['Người giữ quỹ', name(fund.holder_user_id)],
                    ]}
                  />
                  {canViewFinanceSection('receiving', role) && (
                    <div className={workspaceStyles.actions}>
                      {owner && (
                        <Button disabled={blocked} onClick={() => open('budget')}>
                          Sửa ngân sách
                        </Button>
                      )}
                      <Button variant="outline" onClick={() => requestExit('receiving')}>
                        Xem thông tin nhận tiền
                      </Button>
                    </div>
                  )}
                  {form?.kind === 'budget' && renderCommand()}
                </div>
              ) : financeSection === 'receiving' ? (
                <section aria-label="Đích nhận">
                  <FinanceList
                    creating={creatingDestination}
                    tools={
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Tải lại quỹ"
                        icon={<Icon name="refresh" size={18} />}
                        onClick={reload}
                        disabled={destinations.isFetching}
                      />
                    }
                    create={
                      creatingDestination
                        ? renderCommand()
                        : owner && (
                            <FinanceListCreateButton
                              ref={destinationCreateRef}
                              icon={<Icon name="plus" size={18} />}
                              disabled={blocked || !!form || !!childDraftId}
                              onClick={() => open('destination-create')}
                            >
                              Thêm tài khoản nhận
                            </FinanceListCreateButton>
                          )
                    }
                  >
                    {destinations.isError ? (
                      <QueryError
                        error={destinations.error}
                        retry={() => void destinations.refetch()}
                      />
                    ) : destinations.isPending ? (
                      <ContentState state="loading" />
                    ) : !destinations.data.length ? (
                      <p className={recordStyles.listEmpty}>Chưa có tài khoản nhận.</p>
                    ) : (
                      <ul className={recordStyles.destinationCards}>
                        {destinations.data.map((destination, index) => {
                          const bank = destination.destination_type === 'VIETQR';
                          const title = bank
                            ? ['Tài khoản ngân hàng', destination.bank_code]
                                .filter(Boolean)
                                .join(' · ')
                            : 'MoMo Sandbox';
                          const number = bank
                            ? destination.account_number
                            : (destination.momo_phone ?? destination.account_number);
                          return (
                            <li className={recordStyles.listRecord} key={destination.id}>
                              <details className={recordStyles.roundDetails} open={index === 0}>
                                <summary
                                  className={recordStyles.roundSummary}
                                  onClick={(event) => {
                                    if (form) event.preventDefault();
                                  }}
                                >
                                  <Icon
                                    name="chevronRight"
                                    size={18}
                                    className={recordStyles.roundChevron ?? ''}
                                  />
                                  <span className={recordStyles.recordIcon}>
                                    <Icon name="fund" size={22} />
                                  </span>
                                  <span className={recordStyles.recordHeading}>
                                    <strong>{title}</strong>
                                    <Badge tone={destination.active ? 'success' : 'neutral'}>
                                      {destination.active ? 'Đang hoạt động' : 'Đã tắt'}
                                    </Badge>
                                  </span>
                                </summary>
                                <div className={recordStyles.recordBody}>
                                  <FinanceDetailFields
                                    fields={[
                                      ...(bank
                                        ? ([
                                            ['Ngân hàng', destination.bank_code ?? 'Chưa cung cấp'],
                                          ] as const)
                                        : []),
                                      ...(bank || destination.account_name
                                        ? ([
                                            [
                                              'Chủ tài khoản',
                                              destination.account_name ?? 'Chưa cung cấp',
                                            ],
                                          ] as const)
                                        : []),
                                      [
                                        bank ? 'Số tài khoản' : 'Số điện thoại',
                                        number ?? 'Chưa cung cấp',
                                      ],
                                    ]}
                                  />
                                </div>
                              </details>
                              <FinanceRowActions
                                label={
                                  'Thao tác tài khoản nhận ' +
                                  title +
                                  (number ? ' · ' + number.slice(-4) : '')
                                }
                              >
                                {owner && (
                                  <Button
                                    variant="outline"
                                    disabled={blocked}
                                    onClick={() => open('destination-edit', destination)}
                                  >
                                    Sửa đích nhận
                                  </Button>
                                )}
                                {holder &&
                                  destination.active &&
                                  !destination.confirmed_by_holder_at && (
                                    <Button
                                      disabled={blocked}
                                      onClick={() => open('destination-confirm', destination)}
                                    >
                                      Xác nhận đích nhận
                                    </Button>
                                  )}
                              </FinanceRowActions>
                              {form?.resource?.id === destination.id && (
                                <div className={recordStyles.recordBody}>{renderCommand()}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </FinanceList>
                </section>
              ) : financeSection === 'contributions' ? (
                <section aria-label="Đợt thu">
                  <FinanceList
                    creating={creatingRound}
                    tools={
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Tải lại quỹ"
                        icon={<Icon name="refresh" size={18} />}
                        onClick={reload}
                        disabled={editingRound || requests.isFetching || contributions.isFetching}
                      />
                    }
                    create={
                      creatingRound
                        ? renderCommand()
                        : owner && (
                            <FinanceListCreateButton
                              ref={requestCreateRef}
                              icon={<Icon name="plus" size={18} />}
                              disabled={blocked || !hasConfirmedDestination || editingRound}
                              onClick={() => open('request-create')}
                            >
                              Tạo đợt đóng góp
                            </FinanceListCreateButton>
                          )
                    }
                  >
                    <FinanceListFilters
                      label="Tìm đợt đóng góp"
                      search={roundSearch}
                      onSearch={setRoundSearch}
                      disabled={editingRound}
                    >
                      <DropdownSelect
                        label="Trạng thái đợt đóng góp"
                        labelHidden
                        compact
                        value={roundStatus}
                        disabled={editingRound}
                        onValueChange={(value) => setRoundStatus(value as typeof roundStatus)}
                        options={[
                          { value: '', label: 'Tất cả trạng thái' },
                          ...Object.entries(contributionRoundLabels).map(([value, label]) => ({
                            value,
                            label,
                          })),
                        ]}
                      />
                    </FinanceListFilters>
                    {owner && needsReceivingSetup && (
                      <div className={recordStyles.setupNotice}>
                        <p>
                          {destinations.data?.some((d) => d.active)
                            ? 'Người giữ quỹ cần xác nhận tài khoản nhận trước khi tạo đợt thu.'
                            : 'Thêm tài khoản nhận đang hoạt động để người giữ quỹ xác nhận trước khi tạo đợt thu.'}
                        </p>
                        <Button variant="outline" onClick={() => requestExit('receiving')}>
                          Mở thông tin nhận tiền
                        </Button>
                      </div>
                    )}
                    {(requests.isPending || contributions.isPending) && (
                      <ContentState state="loading" />
                    )}
                    {requests.isError && (
                      <QueryError
                        error={requests.error}
                        retry={() =>
                          void (requests.isFetchNextPageError
                            ? requests.fetchNextPage()
                            : requests.refetch())
                        }
                      />
                    )}
                    {contributions.isError && (
                      <QueryError
                        error={contributions.error}
                        retry={() =>
                          void (contributions.isFetchNextPageError
                            ? contributions.fetchNextPage()
                            : contributions.refetch())
                        }
                      />
                    )}
                    <ContributionRoundList
                      rounds={requestRows}
                      contributions={contributionRows}
                      search={roundSearch}
                      status={roundStatus}
                      timezone={trip.timezone}
                      editing={editingRound}
                      loaded={requests.isSuccess && contributions.isSuccess}
                      renderContribution={(row) => renderContribution(row, fund)}
                      renderRoundActions={(round) => (
                        <>
                          {owner && round.status === 'OPEN' && (
                            <FinanceRowActions label={'Thao tác đợt đóng góp ' + round.title}>
                              <Button
                                variant="outline"
                                disabled={blocked}
                                onClick={() => open('request-edit', round)}
                              >
                                Sửa đợt thu
                              </Button>
                            </FinanceRowActions>
                          )}
                          {form?.resource?.id === round.id && (
                            <div className={recordStyles.roundActions}>{renderCommand()}</div>
                          )}
                        </>
                      )}
                    />
                    {requests.hasNextPage && (
                      <Button
                        loading={requests.isFetchingNextPage}
                        onClick={() => void requests.fetchNextPage()}
                      >
                        Tải thêm đợt thu
                      </Button>
                    )}
                    {contributions.hasNextPage && (
                      <Button
                        loading={contributions.isFetchingNextPage}
                        onClick={() => void contributions.fetchNextPage()}
                      >
                        Tải thêm khoản đóng
                      </Button>
                    )}
                  </FinanceList>
                </section>
              ) : financeSection === 'audit' && fund && runtime.history ? (
                <FinanceHistoryPanel
                  runtime={runtime}
                  fundId={fund.id}
                  trip={trip}
                  members={members}
                />
              ) : financeSection === 'closure' && fund && runtime.closures && runtime.closure ? (
                <ClosurePanel
                  onReload={reload}
                  onSectionChange={requestExit}
                  onViewBalance={() => requestExit('dismiss')}
                  runtime={runtime}
                  fund={fund}
                  trip={trip}
                  members={members}
                  blocked={baseBlocked || fundQuery.isError}
                />
              ) : financeSection === 'handover' && fund && runtime.handovers ? (
                <HandoverPanel
                  onReload={reload}
                  runtime={runtime}
                  fund={fund}
                  trip={trip}
                  members={members}
                  blocked={blocked || fundQuery.isError || membersQuery.isError}
                />
              ) : financeSection === 'refunds' && fund && runtime.refunds ? (
                <RefundPanel
                  onReload={reload}
                  runtime={runtime}
                  fund={fund}
                  trip={trip}
                  members={members}
                  blocked={blocked || fundQuery.isError || membersQuery.isError}
                  loadMoreMembers={
                    membersQuery.hasNextPage ? () => void membersQuery.fetchNextPage() : undefined
                  }
                />
              ) : financeSection === 'notes' && fund && runtime.notes ? (
                <FinancialNotesPanel
                  onReload={reload}
                  loadMoreMembers={
                    membersQuery.hasNextPage ? () => void membersQuery.fetchNextPage() : undefined
                  }
                  runtime={runtime}
                  fund={fund}
                  trip={trip}
                  blocked={blocked || fundQuery.isError || membersQuery.isError}
                  members={members}
                />
              ) : financeSection === 'expenses' && fund && runtime.expenses ? (
                <ExpensePanel
                  onReload={reload}
                  runtime={runtime}
                  fund={fund}
                  trip={trip}
                  blocked={blocked || fundQuery.isError}
                  name={name}
                />
              ) : (
                <FinanceUnavailable
                  title={
                    financeSection === 'expenses'
                      ? 'Khoản chi'
                      : financeSection === 'refunds'
                        ? 'Hoàn tiền'
                        : financeSection === 'handover'
                          ? 'Bàn giao Fund Holder'
                          : 'Đóng quỹ'
                  }
                >
                  {financeSection === 'handover'
                    ? 'Bàn giao người giữ quỹ chưa được hỗ trợ.'
                    : 'Chức năng này đang được tích hợp trên Web, hiện chỉ có thể xem tổng quan giao dịch.'}
                </FinanceUnavailable>
              )}
            </div>
          </div>
        </FinanceSettings>
      )}
      {fundShown && fund && (
        <FinanceTransactionPanel
          rows={transactionRows}
          onSettings={() => setSettingsOpen(true)}
          settingsRef={financeSettingsRef}
          format={formatVnd}
          statusSummary={`Quỹ ${fund.status === 'OPEN' ? 'đang mở' : fund.status === 'CLOSING' ? 'đang chốt' : 'đã đóng'} · Người giữ quỹ: ${holder ? 'bạn' : name(fund.holder_user_id)}`}
          loading={ledger.isPending}
          feedback={
            ledger.isError ? (
              <QueryError
                error={ledger.error}
                retry={() =>
                  void (ledger.isFetchNextPageError ? ledger.fetchNextPage() : ledger.refetch())
                }
              />
            ) : undefined
          }
          hasMore={ledger.hasNextPage}
          loadingMore={ledger.isFetchingNextPage}
          onLoadMore={() => void ledger.fetchNextPage()}
          memberAction={loadMoreMembers}
        />
      )}
    </FinanceDraftContext.Provider>
  );
}
export function GatewayFundPage({ runtime }: { runtime: FundRuntime }) {
  const { tripId = '' } = useParams(),
    repo = useTripRepository();
  const query = useQuery({
    queryKey: ['trip', 'detail', tripId, 'success'],
    queryFn: ({ signal }) => repo.getTrip({ tripId, scenario: 'success', signal }),
  });
  const trip = query.data?.status === 'ready' ? query.data.data : null;
  return (
    <section
      className={`${styles.page} ${tripWorkspaceStyles.fullWidth} ${fundStyles.gatewayPage}`}
      data-flow="fund-server"
    >
      {trip && trip.permissions.canRead && !trip.currentMembership.leftAt ? (
        <>
          <TripHero trip={trip} compact variant="landscape" />
          <FundWorkspace
            key={trip.currentMembership.userId + ':' + trip.id}
            trip={trip}
            runtime={runtime}
          />
        </>
      ) : query.isPending ? (
        <ContentState state="loading" />
      ) : (
        <ContentState
          state="error"
          error={
            query.data?.status === 'error'
              ? query.data.error
              : { code: 'PERMISSION_DENIED', correlationId: null, retryable: false }
          }
          onRetry={() => void query.refetch()}
        />
      )}
    </section>
  );
}
