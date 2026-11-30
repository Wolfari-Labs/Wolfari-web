import wordmark from '../assets/wolfi/wolfari-wordmark.webp';
import { Spark } from '../brand/BrandMarks';
import styles from './BrandWordmark.module.css';

/**
 * Wolfari wordmark from the Wolfi identity (fox ears on the "W", star on the "i"), exposed as one
 * image named "Wolfari" so the link that wraps it gets no stray visible text.
 */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={`${styles.wordmark} ${className ?? ''}`} role="img" aria-label="Wolfari">
      <img className={styles.word} src={wordmark} alt="" aria-hidden="true" />
      <Spark className={styles.star} />
    </span>
  );
}
