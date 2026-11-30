import type { ReactNode } from 'react';
import { Icon } from '../../../shared/components/Icon';
import { Badge } from '../../../shared/components/Ui';
import type { Contribution, ContributionRequest } from '../model/runtime-fund';
import { matchesFinanceSearch } from './FinanceList';
import styles from './FinanceRecords.module.css';

export const contributionRoundLabels = {
  OPEN: 'Đang thu',
  CLOSED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
} as const;

export function ContributionRoundList({
  rounds,
  contributions,
  search,
  status,
  timezone,
  editing,
  loaded,
  renderContribution,
  renderRoundActions,
}: {
  rounds: ContributionRequest[];
  contributions: Contribution[];
  search: string;
  status: ContributionRequest['status'] | '';
  timezone: string;
  editing: boolean;
  loaded: boolean;
  renderContribution: (row: Contribution) => ReactNode;
  renderRoundActions: (round: ContributionRequest) => ReactNode;
}) {
  const byRound = new Map(
    rounds.map((round) => [round.id, new Map(round.contributions.map((row) => [row.id, row]))]),
  );
  const ungrouped: Contribution[] = [];
  for (const row of contributions) {
    const group = byRound.get(row.request_id);
    if (!group) {
      ungrouped.push(row);
    } else if (row.version >= (group.get(row.id)?.version ?? 0)) {
      group.set(row.id, row);
    }
  }
  const visibleRounds = rounds
    .filter(
      (round) =>
        (!status || round.status === status) &&
        matchesFinanceSearch(`${round.title} ${round.note ?? ''}`, search),
    )
    .map((round) => {
      const rows = [...(byRound.get(round.id)?.values() ?? [])];
      return {
        round,
        rows,
        total: rows.length,
        confirmed: rows.filter((row) => row.status === 'CONFIRMED').length,
      };
    });
  const otherRows = search.trim() || status ? [] : ungrouped;
  const date = new Intl.DateTimeFormat('vi-VN', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const header = (
    <div className={styles.contributionColumns} aria-hidden="true">
      <span>Thành viên</span>
      <span>Số tiền</span>
      <span>Trạng thái</span>
      <span>Ghi chú</span>
    </div>
  );

  return (
    <section
      className={styles.financeList}
      id="finance-contributions"
      aria-label="Các khoản đóng góp"
    >
      {visibleRounds.map(({ round, rows, total, confirmed }, index) => (
        <article className={styles.listRecord} key={round.id}>
          <details className={styles.roundDetails} open={index === 0}>
            <summary
              className={styles.roundSummary}
              onClick={(event) => {
                if (editing) event.preventDefault();
              }}
            >
              <Icon name="chevronRight" size={18} className={styles.roundChevron ?? ''} />
              <span className={styles.recordIcon}>
                <Icon name="calendar" size={22} />
              </span>
              <span className={styles.recordHeading} data-round-status={round.status}>
                <strong>{round.title}</strong>
                <Badge tone={round.status === 'CLOSED' ? 'success' : 'neutral'}>
                  {contributionRoundLabels[round.status]}
                </Badge>
                <span>
                  {round.due_at
                    ? 'Hạn thu: ' + date.format(new Date(round.due_at))
                    : 'Chưa đặt hạn thu'}
                </span>
              </span>
              <strong className={styles.roundCount}>
                {confirmed}/{total} đã xác nhận
              </strong>
            </summary>
            {round.note && <p className={styles.roundNote}>{round.note}</p>}
            {rows.length > 0 ? (
              <>
                {header}
                <ul className={styles.contributionRows}>{rows.map(renderContribution)}</ul>
              </>
            ) : (
              <p className={styles.roundNote}>Chưa có khoản đóng góp trong đợt này.</p>
            )}
          </details>
          {renderRoundActions(round)}
        </article>
      ))}
      {otherRows.length > 0 && (
        <div className={styles.listRecord}>
          {header}
          <ul className={styles.contributionRows}>{otherRows.map(renderContribution)}</ul>
        </div>
      )}
      {loaded && !visibleRounds.length && !otherRows.length && (
        <p className={styles.listEmpty}>
          {search || status ? 'Không tìm thấy đợt đóng góp phù hợp.' : 'Chưa có khoản đóng góp.'}
        </p>
      )}
    </section>
  );
}
