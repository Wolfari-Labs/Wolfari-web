import { money } from '../../../shared/lib/runtime-validation';
import type { MembershipViewModel } from '../../members/model/members';
import { localTimeToIso } from '../../plan/model/plan-draft';
import type { Destination } from './runtime-fund';

const pastContributionDeadline = 'Hạn thu đã qua. Chọn thời điểm trong tương lai hoặc để trống.';

// Finance allows five minutes of clock skew on new contribution requests.
const deadlineClockSkewMs = 5 * 60_000;

export type ContributionRequestField =
  'title' | 'note' | 'due' | 'destination' | 'contributions' | `amount:${string}`;
export type ContributionRequestErrors = Partial<Record<ContributionRequestField, string>>;

export function validateContributionRequestDraft(draft: {
  creating: boolean;
  recovery: boolean;
  title: string;
  note: string;
  due: string;
  dueInvalid: boolean;
  timezone: string;
  destinationId: string;
  destinations: readonly Destination[];
  members: readonly MembershipViewModel[];
  amounts: Readonly<Record<string, string>>;
}) {
  const errors: ContributionRequestErrors = {};
  const title = draft.title.trim();
  const body: Record<string, unknown> = { title, note: draft.note };

  if (!title) errors.title = 'Nhập tên đợt thu.';
  else if ([...title].length > 200) errors.title = 'Tên đợt thu tối đa 200 ký tự.';
  else if (title.includes('\u0000')) errors.title = 'Tên đợt thu chứa ký tự không hợp lệ.';

  if ([...draft.note].length > 2000) errors.note = 'Ghi chú tối đa 2.000 ký tự.';
  else if (draft.note.includes('\u0000')) errors.note = 'Ghi chú chứa ký tự không hợp lệ.';

  const invalidDeadline = 'Hạn thu không hợp lệ. Kiểm tra ngày và giờ trong múi giờ chuyến đi.';
  if (draft.dueInvalid) errors.due = invalidDeadline;
  else if (draft.due) {
    try {
      const instant = localTimeToIso(draft.due.slice(0, 10), draft.due.slice(11), draft.timezone);
      if (
        draft.creating &&
        !draft.recovery &&
        Date.parse(instant) < Date.now() - deadlineClockSkewMs
      )
        errors.due = pastContributionDeadline;
      else body.due_at = instant;
    } catch {
      errors.due = invalidDeadline;
    }
  }

  if (draft.creating) {
    const eligibleDestinations = draft.destinations.filter(
      (d) => d.active && d.confirmed_by_holder_at,
    );
    if (!eligibleDestinations.some((d) => d.id === draft.destinationId)) {
      errors.destination = eligibleDestinations.length
        ? 'Chọn đích nhận đã được người giữ quỹ xác nhận.'
        : 'Chưa có đích nhận hợp lệ. Hãy yêu cầu người giữ quỹ xác nhận đích nhận đang hoạt động.';
    }

    const entries = draft.members
      .filter((m) => m.leftAt === null)
      .map((m) => ({ userId: m.userId, value: draft.amounts[m.userId]?.trim() ?? '' }))
      .filter(({ value }) => value !== '');
    if (!entries.length) errors.contributions = 'Nhập số tiền cho ít nhất một thành viên.';

    const contributions = [];
    for (const { userId, value } of entries) {
      try {
        contributions.push({
          member_user_id: userId,
          amount: money(value, true),
          destination_id: draft.destinationId,
        });
      } catch {
        errors[`amount:${userId}`] = /^[1-9]\d+$/.test(value)
          ? 'Số tiền vượt giới hạn cho phép.'
          : 'Nhập số tiền nguyên VND lớn hơn 0. Bỏ dấu phân cách và số 0 ở đầu.';
      }
    }
    body.contributions = contributions;
  }

  return { body, errors };
}
