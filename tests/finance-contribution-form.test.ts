import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateContributionRequestDraft } from '../src/features/fund/model/contribution-request-form';

const draft = {
  creating: true,
  recovery: false,
  title: 'Tiền xe',
  note: '',
  due: '2026-11-11T13:38',
  dueInvalid: false,
  timezone: 'Asia/Ho_Chi_Minh',
  destinationId: '',
  destinations: [],
  members: [],
  amounts: {},
};

afterEach(() => vi.useRealTimers());

describe('contribution round deadline validation', () => {
  it('rejects a past deadline only for a new round', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T13:51:00+07:00'));

    expect(validateContributionRequestDraft(draft).errors.due).toContain('Hạn thu đã qua');
    for (const override of [{ recovery: true }, { creating: false }]) {
      const result = validateContributionRequestDraft({ ...draft, ...override });
      expect(result.errors.due).toBeUndefined();
      expect(result.body.due_at).toBe('2026-11-11T06:38:00.000Z');
    }
  });

  it('distinguishes a blank optional deadline from incomplete date input', () => {
    const blank = validateContributionRequestDraft({ ...draft, due: '' });
    expect(blank.errors.due).toBeUndefined();
    expect(blank.body).not.toHaveProperty('due_at');

    const incomplete = validateContributionRequestDraft({ ...draft, due: '', dueInvalid: true });
    expect(incomplete.errors.due).toContain('Hạn thu không hợp lệ');
  });
});
