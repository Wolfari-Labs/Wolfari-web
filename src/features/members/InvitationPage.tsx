import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ContentState } from '../../shared/components/ContentState';
import { Button } from '../../shared/components/Button';
import { Alert } from '../../shared/components/Alert';
import { Input } from '../../shared/components/Input';
import { useOptionalSessionManager } from '../../app/session-context';
import { paths } from '../../app/route-paths';
import { useMembersRepositories } from './repositories/members-context';
import { invitationResponseAttempt, invitationToken } from './invitation-token';
import {
  formatJoinCode,
  isJoinCode,
  normalizeJoinCode,
  type InvitationPreview,
} from './model/members';
import type { DomainError } from '../../shared/types/result';
import {
  invitationErrorMessage,
  recipientInvitationErrorMessage,
  refreshInvitationProjections,
} from './invitation-feedback';
import { WolfariIcon } from '../../shared/brand/WolfariIcon';
import styles from './InvitationPage.module.css';
import mascot from '../../shared/assets/wolfi/wolfi-wave.webp';
import invitationStyles from './Invitations.module.css';

const invitationStatus = {
  PENDING: 'Đang chờ phản hồi',
  ACCEPTED: 'Đã chấp nhận',
  DECLINED: 'Đã từ chối',
  EXPIRED: 'Đã hết hạn',
  REVOKED: 'Đã thu hồi',
};
const day = (value: string) => new Date(value).toLocaleDateString('vi-VN');
/** "12/12/2026 – 15/12/2026"; null when the Trip has no dates yet (or an older server). */
function tripDates(preview: InvitationPreview): string | null {
  if (preview.tripStartAt && preview.tripEndAt)
    return `${day(preview.tripStartAt)} – ${day(preview.tripEndAt)}`;
  if (preview.tripStartAt) return `Từ ${day(preview.tripStartAt)}`;
  if (preview.tripEndAt) return `Đến ${day(preview.tripEndAt)}`;
  return null;
}

function ResponseCard({
  title = 'Lời mời chuyến đi',
  tripName,
  subtitle,
  landing = false,
  children,
}: {
  title?: string;
  tripName?: string;
  subtitle?: ReactNode;
  landing?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={landing ? `${styles.response} ${styles.landing}` : styles.response}
      data-flow="invitation-response"
      data-has-trip={tripName ? true : undefined}
    >
      <img className={styles.mascot} src={mascot} alt="" width={150} height={124} />
      <header className={styles.responseHeader}>
        <div className={styles.banner}>
          <h1>{title}</h1>
        </div>
        {tripName && <h2>{tripName}</h2>}
        {subtitle}
      </header>
      {children}
    </section>
  );
}

/** A typed join code opens the same preview/accept flow as a share link. */
function CodeEntry({ onCode }: { onCode: (code: string) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  return (
    <form
      className={invitationStyles.panel}
      aria-labelledby="invitation-code-heading"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const code = normalizeJoinCode(value);
        if (!code) {
          setError('Mã mời gồm 8 ký tự chữ và số, ví dụ ABCD-1234.');
          return;
        }
        onCode(code);
      }}
    >
      <h2 id="invitation-code-heading">Nhập mã mời</h2>
      <Input
        label="Mã mời"
        hint="Mã 8 ký tự, ví dụ ABCD-1234."
        value={value}
        error={error}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={32}
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit">Xem lời mời</Button>
    </form>
  );
}

function PendingInvitationsPanel({ children }: { children: ReactNode }) {
  return (
    <section className={invitationStyles.panel} aria-labelledby="pending-invitations-heading">
      <h2 id="pending-invitations-heading">Lời mời đang chờ bạn</h2>
      {children}
    </section>
  );
}

const noSubscription = () => () => undefined;
const authenticated = () => 'authenticated';
export function InvitationPage() {
  const manager = useOptionalSessionManager();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const session = useSyncExternalStore(
    manager?.subscribe ?? noSubscription,
    manager?.status ?? authenticated,
  );
  const revision = useSyncExternalStore(invitationToken.subscribe, invitationToken.revision);
  const [declined, setDeclined] = useState(false);
  const token = invitationToken.read();
  const enterCode =
    searchParams.get('mode') === 'code' && (!token || !invitationResponseAttempt.read(token));
  useEffect(() => {
    if (session === 'anonymous' || session === 'expired') invitationResponseAttempt.clear();
  }, [session]);
  // Remount the request owner across session/token changes to discard stale results.
  if (declined && !token && !enterCode)
    return (
      <ResponseCard title="Đã từ chối lời mời">
        <Link to={paths.trips}>Đến danh sách chuyến đi</Link>
      </ResponseCard>
    );
  if (enterCode || !token)
    return (
      <ResponseCard landing>
        <div className={styles.landingPanels}>
          <CodeEntry
            onCode={(code) => {
              invitationToken.open(code);
              if (enterCode) void navigate(paths.invitations, { replace: true });
            }}
          />
          {session === 'authenticated' ? (
            <MyInvitations />
          ) : (
            <PendingInvitationsPanel>
              {session === 'unknown' ? (
                <p role="status">Đang tải lời mời…</p>
              ) : (
                <p>
                  <Link
                    to={`${paths.login}?returnTo=${encodeURIComponent(enterCode ? paths.invitationCode : paths.invitations)}`}
                  >
                    Đăng nhập
                  </Link>{' '}
                  bằng email được mời để xem lời mời.
                </p>
              )}
            </PendingInvitationsPanel>
          )}
        </div>
      </ResponseCard>
    );
  if (session === 'unknown')
    return (
      <ResponseCard>
        <ContentState state="loading" headingLevel={2} />
      </ResponseCard>
    );
  if (session !== 'authenticated')
    return (
      <ResponseCard>
        <p>Đăng nhập bằng tài khoản nhận lời mời để tiếp tục.</p>
        <p>
          Lời mời được giữ trong tab này khoảng 30 phút, kể cả khi bạn đăng ký và xác minh email.
        </p>
        <p className={styles.authLinks}>
          <Link to="/login?returnTo=%2Finvitations">Đăng nhập</Link> ·{' '}
          <Link to="/register?returnTo=%2Finvitations">Đăng ký</Link>
        </p>
        <Button variant="plain" onClick={() => invitationToken.clear()}>
          Dùng lời mời khác
        </Button>
      </ResponseCard>
    );
  return (
    <InvitationResponse
      key={`${revision}:${session}`}
      token={token}
      tokenRevision={revision}
      onDeclined={() => {
        setDeclined(true);
        invitationToken.clear();
      }}
    />
  );
}

function InvitationResponse({
  token,
  tokenRevision,
  onDeclined,
}: {
  token: string;
  tokenRevision: number;
  onDeclined: () => void;
}) {
  const { invitation } = useMembersRepositories();
  const manager = useOptionalSessionManager();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const byCode = isJoinCode(token);
  const [attempt, setAttempt] = useState(() => invitationResponseAttempt.read(token));
  const [error, setError] = useState<DomainError | null>(() =>
    attempt ? { code: 'SERVICE_UNAVAILABLE', correlationId: null, retryable: true } : null,
  );
  const [pending, setPending] = useState(false);
  const [authorityStale, setAuthorityStale] = useState(false);
  const active = useRef<AbortController | null>(null);
  const previewQuery = useQuery({
    // This revision is non-secret; the token is read only inside the request function.
    queryKey: ['invitation', 'preview', tokenRevision],
    queryFn: () => {
      if (!invitation.previewInvitation) throw new Error('Invitation unavailable');
      // Do not consume React Query's StrictMode mount signal: the in-flight read is
      // shared across the development remount. Token/session revisions use a new
      // key and ignore the old result, so it can never update the new flow.
      return invitation.previewInvitation({ token, signal: new AbortController().signal });
    },
    enabled: !attempt,
    retry: false,
  });
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (
      previewQuery.data?.status === 'error' &&
      previewQuery.data.error.code === 'UNAUTHENTICATED'
    ) {
      invitationResponseAttempt.clear(token);
      manager?.clear?.();
    }
  }, [manager, previewQuery.data, token]);

  async function refreshPreview() {
    const refreshed = await previewQuery.refetch();
    if (refreshed.data?.status === 'success') {
      setAuthorityStale(false);
      setError(null);
      return true;
    }
    setAuthorityStale(true);
    return false;
  }

  async function respond(action: 'accept' | 'decline') {
    if (active.current || authorityStale || (attempt && attempt.action !== action)) return;
    const requested = attempt ?? ({ token, action, idempotencyKey: crypto.randomUUID() } as const);
    const intent = invitationResponseAttempt.acquire(requested);
    if (!intent || intent.action !== action) return;
    setAttempt(intent);
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError(null);
    try {
      const request = { token, idempotencyKey: intent.idempotencyKey, signal: controller.signal };
      const result =
        action === 'accept'
          ? await invitation.acceptInvitation!(request)
          : await invitation.declineInvitation!(request);
      if (controller.signal.aborted) return;
      if (result.status === 'error') {
        if (result.error.code === 'SERVICE_UNAVAILABLE') {
          if (invitationResponseAttempt.isCurrent(token, intent.idempotencyKey))
            setError(result.error);
        } else if (invitationResponseAttempt.settle(token, intent.idempotencyKey)) {
          setError(result.error);
          setAttempt(null);
          setAuthorityStale(true);
          if (result.error.code === 'UNAUTHENTICATED') {
            queryClient.removeQueries({ queryKey: ['invitation', 'preview', tokenRevision] });
            manager?.clear?.();
            return;
          }
          await refreshPreview();
        }
        return;
      }
      if (!invitationResponseAttempt.settle(token, intent.idempotencyKey)) return;
      const tripId = 'membership' in result.data ? result.data.membership.tripId : undefined;
      // The receipt is authoritative; preview would reject a consumed token.
      void refreshInvitationProjections(queryClient, tripId);
      setAttempt(null);
      if (tripId) {
        invitationToken.clear();
        navigate(paths.trip(tripId), { replace: true });
      } else onDeclined();
    } catch {
      if (
        !controller.signal.aborted &&
        invitationResponseAttempt.isCurrent(token, intent.idempotencyKey)
      )
        setError({ code: 'SERVICE_UNAVAILABLE', correlationId: null, retryable: true });
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setPending(false);
      }
    }
  }
  if (
    !invitation.previewInvitation ||
    !invitation.acceptInvitation ||
    !invitation.declineInvitation
  )
    return (
      <ResponseCard>
        <ContentState state="unavailable" headingLevel={2} />
      </ResponseCard>
    );
  const preview =
    !authorityStale && previewQuery.data?.status === 'success' ? previewQuery.data.data : null;
  const previewError =
    previewQuery.data?.status === 'error'
      ? previewQuery.data.error
      : previewQuery.isError
        ? ({
            code: 'SERVICE_UNAVAILABLE',
            correlationId: null,
            retryable: true,
          } satisfies DomainError)
        : null;
  const visibleError = error ?? previewError;
  const dates = preview ? tripDates(preview) : null;
  return (
    <ResponseCard
      {...(preview ? { tripName: preview.tripName } : {})}
      subtitle={
        preview && (
          <p className={styles.inviter}>
            <span className={styles.inviterIcon} aria-hidden="true">
              <WolfariIcon name="mail" size={16} />
            </span>
            <span>
              {preview.inviterDisplayName || 'Một thành viên'} mời bạn tham gia{' '}
              <strong>{preview.tripName}</strong>.
            </span>
          </p>
        )
      }
    >
      {((!attempt && previewQuery.isPending) || (authorityStale && previewQuery.isFetching)) && (
        <ContentState state="loading" headingLevel={2} />
      )}
      {visibleError && (
        <Alert tone="warning" live>
          {recipientInvitationErrorMessage(visibleError, byCode)}
          {visibleError.correlationId && (
            <details>
              <summary>Chi tiết hỗ trợ</summary>
              <small>Mã tra cứu: {visibleError.correlationId}</small>
            </details>
          )}
        </Alert>
      )}
      {preview && (
        <dl className={styles.responseMetadata}>
          {dates && (
            <div>
              <dt>Thời gian chuyến đi</dt>
              <dd>{dates}</dd>
            </div>
          )}
          <div data-tone="sky">
            <dt>
              <span className={styles.tileIcon} aria-hidden="true">
                <WolfariIcon name="calendar" size={16} />
              </span>
              Hết hạn
            </dt>
            <dd>{new Date(preview.expiresAt).toLocaleString('vi-VN')}</dd>
          </div>
          <div data-tone="butter">
            <dt>
              <span className={styles.tileIcon} aria-hidden="true">
                <WolfariIcon name="clock" size={16} />
              </span>
              Trạng thái lời mời
            </dt>
            <dd>{invitationStatus[preview.status]}</dd>
          </div>
          <div data-tone="lilac">
            <dt>
              <span className={styles.tileIcon} aria-hidden="true">
                <WolfariIcon name="compass" size={16} />
              </span>
              Vai trò khi tham gia
            </dt>
            <dd>Thành viên</dd>
          </div>
          {byCode && (
            <div>
              <dt>Mã mời</dt>
              <dd>{formatJoinCode(token)}</dd>
            </div>
          )}
        </dl>
      )}
      {((!authorityStale && preview?.status === 'PENDING') || attempt) && (
        <div className={styles.responseActions}>
          <Button
            variant="outline"
            icon={<WolfariIcon name="close" size={18} />}
            disabled={pending || (attempt !== null && attempt.action !== 'decline')}
            onClick={() => void respond('decline')}
          >
            {attempt?.action === 'decline' ? 'Thử lại từ chối' : 'Từ chối'}
          </Button>
          <Button
            icon={<WolfariIcon name="check" size={18} />}
            disabled={pending || (attempt !== null && attempt.action !== 'accept')}
            onClick={() => void respond('accept')}
          >
            {attempt?.action === 'accept' ? 'Thử lại chấp nhận' : 'Chấp nhận'}
          </Button>
        </div>
      )}
      {!attempt && preview && preview.status !== 'PENDING' && (
        <Alert>Lời mời này không còn chờ phản hồi.</Alert>
      )}
      {!previewQuery.isPending && !attempt && (
        <Button
          variant="outline"
          className={styles.recheck}
          disabled={pending}
          onClick={() => void refreshPreview()}
        >
          Kiểm tra lại lời mời
        </Button>
      )}
      <p className={styles.note}>
        Lời mời qua email yêu cầu tài khoản đúng email và đã xác minh. Bạn có thể kiểm tra email tại{' '}
        <Link to={paths.profile}>Hồ sơ</Link>, rồi quay lại đây.
      </p>
      <div className={invitationStyles.actions}>
        <Button
          variant="plain"
          className={styles.switchAccount}
          disabled={pending}
          onClick={() => {
            active.current?.abort();
            invitationResponseAttempt.clear(token);
            queryClient.removeQueries({ queryKey: ['invitation', 'preview', tokenRevision] });
            manager?.clear?.();
            navigate('/login?returnTo=%2Finvitations');
          }}
        >
          Đổi tài khoản
        </Button>
        {!attempt && (
          <Button variant="plain" disabled={pending} onClick={() => invitationToken.clear()}>
            Dùng lời mời khác
          </Button>
        )}
      </div>
    </ResponseCard>
  );
}

/**
 * EMAIL invitations waiting for this account's verified email (`GET /me/invitations`). Each answer
 * is one intent with its own Idempotency-Key; an unknown result is retried with the same key.
 */
function MyInvitations() {
  const { invitation } = useMembersRepositories();
  const manager = useOptionalSessionManager();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; error: DomainError } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, rerender] = useState(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const query = useQuery({
    queryKey: ['invitations', 'mine'],
    queryFn: async ({ signal }) => {
      const result = await invitation.listMyInvitations!({ signal });
      if (result.status === 'error') throw result.error;
      return result.status === 'ready' ? result.data : [];
    },
    enabled: !!invitation.listMyInvitations,
    retry: false,
  });
  if (
    !invitation.listMyInvitations ||
    !invitation.acceptInvitation ||
    !invitation.declineInvitation
  )
    return null;
  async function respond(item: InvitationPreview, action: 'accept' | 'decline') {
    const key = 'id:' + item.id;
    const previous = invitationResponseAttempt.read(key);
    if (active.current || (previous && previous.action !== action)) return;
    const intent = invitationResponseAttempt.acquire(
      previous ?? { token: key, action, idempotencyKey: crypto.randomUUID() },
    );
    if (!intent || intent.action !== action) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(item.id);
    setFailure(null);
    setNotice(null);
    try {
      const request = {
        invitationId: item.id,
        idempotencyKey: intent.idempotencyKey,
        signal: controller.signal,
      };
      const result =
        action === 'accept'
          ? await invitation.acceptInvitation!(request)
          : await invitation.declineInvitation!(request);
      if (controller.signal.aborted) return;
      if (result.status === 'error') {
        // 5xx/timeout may have committed: keep the intent so the retry reuses its key.
        if (result.error.code !== 'SERVICE_UNAVAILABLE')
          invitationResponseAttempt.settle(key, intent.idempotencyKey);
        setFailure({ id: item.id, error: result.error });
        if (result.error.code === 'UNAUTHENTICATED') manager?.clear?.();
        else if (result.error.code !== 'SERVICE_UNAVAILABLE') void query.refetch();
        return;
      }
      if (!invitationResponseAttempt.settle(key, intent.idempotencyKey)) return;
      const tripId = 'membership' in result.data ? result.data.membership.tripId : undefined;
      await refreshInvitationProjections(queryClient, tripId);
      if (tripId) navigate(paths.trip(tripId), { replace: true });
      else setNotice(`Đã từ chối lời mời tham gia “${item.tripName}”.`);
    } catch {
      if (!controller.signal.aborted)
        setFailure({
          id: item.id,
          error: { code: 'SERVICE_UNAVAILABLE', correlationId: null, retryable: true },
        });
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setBusy(null);
        rerender((value) => value + 1);
      }
    }
  }
  // An older Gateway has no GET /me/invitations (404): the section is simply not offered.
  if ((query.error as DomainError | null)?.code === 'RESOURCE_NOT_FOUND') return null;
  const items = query.data ?? [];
  // One unresolved answer at a time: it must be retried (same key) before answering another.
  const unresolvedId =
    items.find((item) => invitationResponseAttempt.read('id:' + item.id))?.id ?? null;
  return (
    <PendingInvitationsPanel>
      {query.isPending && <p role="status">Đang tải lời mời của bạn…</p>}
      {query.isError && (
        <Alert tone="warning" live>
          Chưa tải được lời mời của bạn.{' '}
          <Button variant="outline" onClick={() => void query.refetch()}>
            Thử tải lại
          </Button>
        </Alert>
      )}
      {notice && <Alert live>{notice}</Alert>}
      {query.isSuccess && items.length === 0 && <p>Bạn chưa có lời mời nào đang chờ.</p>}
      <ul className={invitationStyles.list}>
        {items.map((item) => {
          const attempt = invitationResponseAttempt.read('id:' + item.id);
          const dates = tripDates(item);
          return (
            <li className={styles.pendingItem} key={item.id}>
              <h3>{item.tripName}</h3>
              <dl className={styles.pendingMetadata}>
                <dt>Người mời</dt>
                <dd>{item.inviterDisplayName || 'Một thành viên'}</dd>
                {dates && (
                  <>
                    <dt>Thời gian</dt>
                    <dd>{dates}</dd>
                  </>
                )}
                <dt>Hết hạn</dt>
                <dd>
                  <time dateTime={item.expiresAt}>
                    {new Date(item.expiresAt).toLocaleString('vi-VN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>
                </dd>
              </dl>
              {failure?.id === item.id && (
                <Alert tone="warning" live>
                  {failure.error.code === 'SERVICE_UNAVAILABLE'
                    ? invitationErrorMessage(failure.error)
                    : recipientInvitationErrorMessage(failure.error, false)}
                </Alert>
              )}
              <div className={`${invitationStyles.actions} ${styles.pendingActions}`}>
                <Button
                  variant="outline"
                  disabled={
                    busy !== null ||
                    (unresolvedId !== null && unresolvedId !== item.id) ||
                    (attempt !== null && attempt.action !== 'decline')
                  }
                  onClick={() => void respond(item, 'decline')}
                >
                  {attempt?.action === 'decline' ? 'Thử lại từ chối' : 'Từ chối'}
                </Button>
                <Button
                  icon={<WolfariIcon name="check" size={18} />}
                  loading={busy === item.id && attempt?.action === 'accept'}
                  disabled={
                    busy !== null ||
                    (unresolvedId !== null && unresolvedId !== item.id) ||
                    (attempt !== null && attempt.action !== 'accept')
                  }
                  onClick={() => void respond(item, 'accept')}
                >
                  {attempt?.action === 'accept' ? 'Thử lại tham gia' : 'Tham gia'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </PendingInvitationsPanel>
  );
}
