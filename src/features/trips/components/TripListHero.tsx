import { Link } from 'react-router';
import { paths } from '../../../app/route-paths';
import { Icon } from '../../../shared/components/Icon';
import mascot from '../../../shared/assets/wolfi/wolfi-wave.webp';
import styles from './TripListHero.module.css';

export function TripListHero({ viewerName }: { viewerName: string | null }) {
  const firstName = viewerName?.trim().split(/\s+/)[0];
  return (
    <header className={styles.hero} data-node-id="932:6959">
      <div className={styles.identity}>
        <img className={styles.mascot} src={mascot} alt="" width="64" height="54" />
        <div className={styles.copy}>
          <h1>Chuyến đi của tôi</h1>
          {firstName && <p className={styles.greeting}>Chào {firstName}</p>}
        </div>
      </div>
      <div className={styles.actions}>
        <Link className={styles.join} to={paths.invitationCode}>
          Tham gia bằng mã
        </Link>
        <Link className={styles.create} to={paths.newTrip}>
          <Icon name="plus" size={20} strokeWidth={2.4} />
          Tạo chuyến đi
        </Link>
      </div>
    </header>
  );
}
