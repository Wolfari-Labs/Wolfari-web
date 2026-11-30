import { useEffect, useSyncExternalStore } from 'react';
import type { CommandSession } from '../types/operations';
import type { DomainError } from '../types/result';
import { Alert } from './Alert';
import { Button } from './Button';

export function useCommandSession(
  session: CommandSession,
  onSettled: () => void,
  { checkUnknown = false }: { checkUnknown?: boolean } = {},
) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useEffect(() => {
    if (state.state === 'SUCCEEDED' || state.state === 'FAILED') onSettled();
  }, [state.state, state.intent?.key, onSettled]);
  useEffect(() => {
    if (
      !state.intent ||
      (!['PROCESSING', 'PENDING_RECOVERY'].includes(state.state) &&
        !(checkUnknown && state.state === 'UNKNOWN'))
    )
      return;
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    let count = 0;
    const poll = async () => {
      if (cancelled || count >= 6) return;
      count += 1;
      await session.check();
      if (!cancelled && ['PROCESSING', 'PENDING_RECOVERY'].includes(session.getSnapshot().state))
        timer = setTimeout(() => void poll(), Math.min(30000, 1000 * 2 ** count));
    };
    timer = setTimeout(() => void poll(), 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session, state.intent?.key, state.state, checkUnknown]);
  return state;
}
/**
 * Optional machine-readable sub-reason from the Gateway (error.details.reason).
 * Only known reasons have user-facing text.
 */
const reasonMessages: Record<string, string> = {
  FUND_NOT_OPEN: 'Quỹ không còn mở nên không thể thực hiện thao tác này.',
  CLOSURE_PENDING:
    'Quỹ đang chốt đóng; các thao tác tiền bị khóa cho tới khi chốt xong hoặc chủ chuyến hủy chốt.',
  FUND_ALREADY_EXISTS: 'Chuyến đi đã có quỹ. Tải lại để xem quỹ hiện tại.',
  HOLDER_NOT_ACTIVE: 'Người giữ quỹ không còn là thành viên đang hoạt động của chuyến đi.',
  MEMBER_NOT_ACTIVE: 'Thành viên liên quan không còn hoạt động trong chuyến đi.',
  TRIP_ARCHIVED: 'Chuyến đi đã lưu trữ nên không thể thay đổi quỹ.',
  INSUFFICIENT_AVAILABLE_BALANCE:
    'Số dư có thể chi không đủ (đã trừ phần giữ chỗ hoàn tiền). Tải lại để xem số dư hiện tại.',
  HANDOVER_IN_PROGRESS:
    'Đang bàn giao người giữ quỹ; hoàn tất hoặc hủy bàn giao trước khi thực hiện thao tác này.',
  INVALID_TRANSITION: 'Trạng thái bản ghi đã thay đổi nên thao tác này không còn hợp lệ.',
  CONTRIBUTION_DUE_AT_PAST: 'Hạn thu đã qua. Chọn thời điểm trong tương lai hoặc để trống.',
  CONTRIBUTION_DUE_DATE_LOCKED:
    'Hạn thu bị khóa do trạng thái khoản đóng hoặc giao dịch thanh toán. Để trống ô Hạn thu để giữ hạn hiện tại và lưu các thay đổi khác.',
  PROVIDER_QUERY_UNSUPPORTED:
    'Nguồn giá hiện tại không so sánh được lựa chọn này (hành trình, hạng ghế hoặc số hành khách). Tải lại trang để xem các lựa chọn được hỗ trợ.',
  PRICE_PROVIDER_NOT_CONFIGURED:
    'Nguồn giá chưa sẵn sàng nên tạm thời chưa tạo được theo dõi mới. Thử lại sau.',
  PAYMENT_PROVIDER_ACCOUNT_MISMATCH:
    'payOS không còn trả tiền vào tài khoản nhận của khoản đóng này. Hãy chuyển khoản bằng mã QR rồi báo đã chuyển.',
  MEMBER_ACTIVE_WATCH_LIMIT:
    'Bạn đã có tối đa 20 theo dõi giá đang chạy trong chuyến này. Tạm dừng hoặc dừng bớt một theo dõi.',
  TRIP_ACTIVE_WATCH_LIMIT:
    'Chuyến đi đã đạt tối đa 200 theo dõi giá đang chạy. Tạm dừng hoặc dừng bớt một theo dõi.',
};
export function errorReasonMessage(details: unknown): string | null {
  if (!details || typeof details !== 'object') return null;
  const reason = (details as Record<string, unknown>).reason;
  return typeof reason === 'string' && Object.hasOwn(reasonMessages, reason)
    ? (reasonMessages[reason] ?? null)
    : null;
}

const formFailureMessages: Partial<Record<DomainError['code'], string>> = {
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.',
  VALIDATION_FAILED: 'Thông tin gửi lên chưa hợp lệ. Kiểm tra các trường trong biểu mẫu.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy dữ liệu của thao tác. Tải lại thông tin rồi thử lại.',
  RESOURCE_EXHAUSTED: 'Đã quá giới hạn yêu cầu. Vui lòng thử lại sau.',
};

export function OperationStatus({
  session,
  onReenter,
  hideSuccess = false,
  showCheckResult = true,
  issuesOnly = false,
}: {
  session: CommandSession;
  onReenter?: () => void;
  hideSuccess?: boolean;
  showCheckResult?: boolean;
  issuesOnly?: boolean;
}) {
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  if (s.recoveryBlocked)
    return (
      <Alert tone="error">
        Nhật ký phục hồi không khả dụng hoặc không hợp lệ. Đã chặn giao dịch mới để tránh gửi lặp.
        Liên hệ hỗ trợ để đối chiếu; không xóa dữ liệu trình duyệt để vượt chặn.
      </Alert>
    );
  if (!s.intent || (hideSuccess && s.state === 'SUCCEEDED')) return null;
  if (issuesOnly && !['FAILED', 'UNKNOWN', 'NEEDS_REVIEW'].includes(s.state)) return null;
  const formFailure = issuesOnly && s.error ? formFailureMessages[s.error.code] : undefined;
  const reasonMessage = errorReasonMessage(s.error?.details);
  const requestFailure =
    s.state === 'FAILED' && ['request-create', 'request-edit'].includes(s.intent.kind)
      ? reasonMessage
      : null;
  const messages = {
    IDLE: '',
    PROCESSING: 'Đang xử lý. Vui lòng chờ xác nhận.',
    PENDING_RECOVERY: 'Đang chờ kết nối phục hồi. Không tạo giao dịch thay thế.',
    UNKNOWN: showCheckResult
      ? 'Chưa xác nhận được kết quả. Kiểm tra lại hoặc gửi lại đúng yêu cầu.'
      : 'Chưa xác nhận được kết quả. Tải lại dữ liệu để đối chiếu.',
    SUCCEEDED: 'Đã hoàn tất thao tác.',
    FAILED: requestFailure ?? formFailure ?? 'Không thể hoàn tất. Kiểm tra thông tin và quyền thao tác.',
    NEEDS_REVIEW:
      'Thao tác cần đối soát. Không tự gửi lại hoặc tạo giao dịch thay thế; liên hệ người vận hành với mã thao tác.',
  };
  const retryAction =
    s.state === 'UNKNOWN' &&
    (s.intent.body ? (
      <Button disabled={s.busy} onClick={() => void session.retry()}>
        Gửi lại đúng yêu cầu
      </Button>
    ) : (
      onReenter && (
        <Button disabled={s.busy} onClick={onReenter}>
          Nhập lại để đối chiếu yêu cầu
        </Button>
      )
    ));
  return (
    <section aria-label={issuesOnly ? 'Sự cố thao tác' : 'Kết quả thao tác'}>
      <Alert
        tone={s.state === 'SUCCEEDED' ? 'success' : s.state === 'FAILED' ? 'error' : 'warning'}
        live
      >
        {messages[s.state]}
        {s.error?.code === 'FINANCE_OBLIGATION_BLOCKED' && (
          <p>
            Nghĩa vụ hoặc trách nhiệm quỹ chưa được giải quyết. Người giữ quỹ không thể rời quỹ đang
            mở; kiểm tra các khoản đóng góp còn chờ xử lý.
          </p>
        )}
        {reasonMessage ? (
          !requestFailure && <p>{reasonMessage}</p>
        ) : (
          (s.error?.code === 'STATE_CONFLICT' || s.error?.code === 'VERSION_CONFLICT') && (
            <p>
              Dữ liệu đã thay đổi. Đọc lại và xác nhận bản nháp trước khi gửi yêu cầu mới; không tự
              ghi đè phiên bản.
            </p>
          )
        )}
        {s.error?.code === 'PERMISSION_DENIED' && (
          <p>Bạn không còn quyền thực hiện. Tải lại quyền chuyến đi.</p>
        )}
        {s.error?.code === 'IDEMPOTENCY_CONFLICT' && (
          <p>Nội dung không khớp ý định ban đầu. Không đổi mã yêu cầu để vượt qua xung đột.</p>
        )}
      </Alert>
      {(showCheckResult || retryAction) && (
        <div className="demo-actions">
          {showCheckResult && (
            <Button variant="outline" disabled={s.busy} onClick={() => void session.check()}>
              Kiểm tra lại kết quả
            </Button>
          )}
          {retryAction}
        </div>
      )}
      <details>
        <summary>Chi tiết hỗ trợ</summary>
        <p>
          Mã thao tác: {s.intent.key} · {s.state}
        </p>
        {s.error?.correlationId && <p>Mã tra cứu: {s.error.correlationId}</p>}
      </details>
    </section>
  );
}
