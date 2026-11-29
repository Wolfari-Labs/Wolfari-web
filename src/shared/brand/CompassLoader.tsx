import { CompassFace, CompassNeedle } from './BrandMarks';
import styles from './CompassLoader.module.css';

/** Loading mark (identity board "Hiệu ứng trong app"): the compass face stays still while the star
 * needle overshoots north, settles back, overshoots again and rests. Decorative; the surrounding
 * status text says what is loading. */
export function CompassLoader({
  size = 48,
  className,
}: {
  size?: number;
  className?: string | undefined;
}) {
  return (
    <span
      className={[styles.loader, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
      aria-hidden="true"
      data-wolfari-loader=""
    >
      <CompassFace />
      <CompassNeedle className={styles.needle} />
    </span>
  );
}
