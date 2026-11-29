import { wolfariIconArt, type WolfariIconName } from './wolfari-icon-art';
import styles from './WolfariIcon.module.css';

export type { WolfariIconName } from './wolfari-icon-art';

/**
 * Wolfari icon set (identity board "Bộ icon trong app"). `tint` follows currentColor like any
 * line icon; `color` uses the board's own pastel fills. The yellow compass star is its own layer,
 * so a tab can pop it on selection (`starPop`) or rest it in the muted colour (`starMuted`).
 */
export function WolfariIcon({
  name,
  size = 20,
  tone = 'tint',
  className,
  starPop = false,
  starMuted = false,
  rotate,
}: {
  name: WolfariIconName;
  size?: number;
  tone?: 'tint' | 'color';
  className?: string | undefined;
  starPop?: boolean;
  starMuted?: boolean;
  rotate?: 90 | 180 | 270 | undefined;
}) {
  const classes = [
    styles.icon,
    starPop && styles.starPop,
    starMuted && styles.starMuted,
    rotate && styles[`rotate${rotate}`],
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={tone === 'color' ? 'var(--wolfari-icon-ink, #1F2A44)' : 'currentColor'}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={classes}
      data-wolfari-icon={name}
    >
      {wolfariIconArt[name][tone]}
    </svg>
  );
}
