import mark from '../assets/wolfi/wolfi-mark.webp';
import { Spark } from './BrandMarks';
import wordmark from '../assets/wolfi/wolfari-wordmark.webp';
import styles from './WolfariLogo.module.css';

/** Guest header logo (identity board "Hiệu ứng trong app"): on arrival the star stamps onto the
 * "i" once more and Wolfi nods. One image named "Wolfari" for assistive technology. */
export function WolfariLogo({ className }: { className?: string | undefined }) {
  return (
    <span
      className={[styles.logo, className].filter(Boolean).join(' ')}
      role="img"
      aria-label="Wolfari"
    >
      <img className={styles.mark} src={mark} alt="" aria-hidden="true" />
      <span className={styles.word} aria-hidden="true">
        <img src={wordmark} alt="" />
        <Spark className={styles.star} />
      </span>
    </span>
  );
}
