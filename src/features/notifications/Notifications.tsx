import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useRuntimeServices } from '../../app/gateway-context';
import { paths } from '../../app/route-paths';
import { WolfariIcon } from '../../shared/brand/WolfariIcon';
import styles from './Notifications.module.css';
export function Notifications({ actor }: { actor: string }) {
  const repository = useRuntimeServices()?.notifications;
  const dot = useQuery({
    queryKey: ['notifications', actor, 'unread-indicator'],
    queryFn: ({ signal }) => repository!.list(true, null, signal),
    enabled: !!repository,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  return (
    <Link
      to={paths.notifications}
      className={styles.bell}
      aria-label={dot.data?.items.length ? 'Thông báo · Có tin chưa đọc' : 'Thông báo'}
    >
      <WolfariIcon name="bell" size={20} tone="color" />
      {/* New unread items stamp the dot once with a single ripple; it never blinks. */}
      {!!dot.data?.items.length && (
        <>
          <span className={styles.ripple} aria-hidden="true" />
          <span className={styles.dot} />
        </>
      )}
    </Link>
  );
}
