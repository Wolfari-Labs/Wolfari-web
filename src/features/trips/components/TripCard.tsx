import { Link, useNavigate } from 'react-router';
import { paths } from '../../../app/route-paths';
import type { TripLifecycle, TripListItem } from '../model/trip-list';
import { tripDateLabel } from '../model/trip-list-query';
import { ActionMenu } from '../../../shared/components/Ui';
import { Icon } from '../../../shared/components/Icon';
import styles from './TripCard.module.css';
import { useTripCoverImage } from '../hooks/use-trip-cover-image';

const lifecycle: Record<TripLifecycle, string> = {
  UPCOMING: 'Sắp tới',
  ONGOING: 'Đang diễn ra',
  COMPLETED: 'Đã kết thúc',
  ARCHIVED: 'Đã lưu trữ',
};

/** Day N of M for an ongoing trip in the trip timezone; null when it cannot be derived. */
function tripDayProgress(trip: TripListItem, now = new Date()) {
  if (trip.lifecycle !== 'ONGOING') return null;
  const dayNumber = (value: Date) => {
    const iso = new Intl.DateTimeFormat('en-CA', { timeZone: trip.timezone }).format(value);
    return Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  };
  const start = dayNumber(new Date(trip.startAt));
  const end = dayNumber(new Date(Date.parse(trip.endAt) - 1));
  const total = end - start + 1;
  const current = dayNumber(now) - start + 1;
  if (!Number.isFinite(total) || total < 1 || current < 1 || current > total) return null;
  return { current, total };
}

export function TripCard({ trip }: { trip: TripListItem }) {
  const navigate = useNavigate();
  const cover = trip.presentation.cover;
  const coverImage = useTripCoverImage(trip.id, trip.presentation.coverAvailable);
  const owner = trip.currentMembership.role === 'OWNER';
  const members = trip.presentation.memberCount;
  const progress = tripDayProgress(trip);
  return (
    <article className={styles.card} data-trip-id={trip.id}>
      <Link
        to={paths.trip(trip.id)}
        className={styles.link}
        aria-label={`Mở chuyến đi ${trip.name}`}
      >
        <div className={styles.photo}>
          {coverImage.src ? (
            <img src={coverImage.src} alt={cover?.alt ?? ''} />
          ) : (
            <span className={styles.noCover} aria-label="Chưa có ảnh chuyến đi" />
          )}
          <span className={styles.status} data-lifecycle={trip.lifecycle}>
            {trip.lifecycle === 'ONGOING' && <i aria-hidden="true" />}
            {lifecycle[trip.lifecycle]}
          </span>
        </div>
        <div className={styles.body}>
          <div className={styles.details}>
            <h2>{trip.name}</h2>
            <div className={styles.metadata}>
              <span>
                <Icon name="calendar" size={15} strokeWidth={2} />
                {tripDateLabel(trip)}
              </span>
              {members !== null && (
                <span>
                  <Icon name="members" size={15} strokeWidth={2} />
                  {members} người
                </span>
              )}
              <span className={styles.role} data-owner={owner}>
                {owner ? 'Chủ chuyến' : 'Thành viên'}
              </span>
            </div>
            {progress && (
              <div className={styles.progress}>
                <span className={styles.track} aria-hidden="true">
                  <span style={{ width: `${(progress.current / progress.total) * 100}%` }} />
                </span>
                <span>
                  Ngày {progress.current}/{progress.total}
                </span>
              </div>
            )}
          </div>
          <span className={styles.go} aria-hidden="true">
            <Icon name="chevronRight" size={18} strokeWidth={2.2} />
          </span>
        </div>
      </Link>
      <div className={styles.more}>
        <ActionMenu
          label={`Thao tác ${trip.name}`}
          items={[
            { label: 'Xem chuyến đi', action: () => navigate(paths.trip(trip.id)) },
            { label: 'Cài đặt chuyến đi', action: () => navigate(paths.settings(trip.id)) },
          ]}
        />
      </div>
    </article>
  );
}
