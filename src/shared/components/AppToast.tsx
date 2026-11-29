import { Toast } from 'radix-ui';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { WolfariIcon } from '../brand/WolfariIcon';
import wave from '../assets/wolfi/wolfi-wave.webp';
import { Spark } from '../brand/BrandMarks';
import { Icon } from './Icon';
import styles from './Ui.module.css';
import toastStyles from './AppToast.module.css';

/** The six in-app toasts of the identity board "Thông báo". Each badge has its own motion:
 * success stamps with a star burst, error shakes, warning pulses, info spins the compass,
 * notice rings the bell and celebrate makes Wolfi hop. The bar counts down the time left and
 * stops while the pointer or focus rests on the toast. */
export type ToastKind = 'success' | 'error' | 'warning' | 'info' | 'notice' | 'celebrate';

const kinds: Record<ToastKind, { ms: number; burst?: boolean; label: string }> = {
  success: { ms: 4200, burst: true, label: 'Thành công' },
  error: { ms: 6500, label: 'Lỗi' },
  warning: { ms: 4200, label: 'Cần chú ý' },
  info: { ms: 4200, label: 'Thông tin' },
  notice: { ms: 7000, label: 'Thông báo' },
  celebrate: { ms: 5200, burst: true, label: 'Chúc mừng' },
};

function Badge({ kind }: { kind: ToastKind }) {
  switch (kind) {
    case 'success':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case 'error':
    case 'warning':
      return <span className={toastStyles.bang}>!</span>;
    case 'info':
      return <WolfariIcon name="compass" size={18} />;
    case 'notice':
      return <WolfariIcon name="bell" size={18} />;
    case 'celebrate':
      return <img className={toastStyles.wolfi} src={wave} alt="" />;
  }
}

const BURST = [-90, -30, 30, 90, 150, 210];

export function AppToast({
  kind = 'success',
  title,
  message,
  action,
  open,
  onDismiss,
  closeLabel = 'Đóng thông báo',
}: {
  kind?: ToastKind;
  title: string;
  message?: ReactNode;
  /** One follow-up; it also closes the toast. */
  action?: { label: string; altText: string; onSelect: () => void } | undefined;
  open: boolean;
  onDismiss: () => void;
  closeLabel?: string;
}) {
  const [paused, setPaused] = useState(false);
  const { ms, burst } = kinds[kind];
  return (
    <Toast.Root
      open={open}
      duration={ms}
      type={kind === 'error' ? 'foreground' : 'background'}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
      onPause={() => setPaused(true)}
      onResume={() => setPaused(false)}
      className={`${styles.toast} ${toastStyles.toast}`}
      data-kind={kind}
      data-paused={paused || undefined}
    >
      <span className={toastStyles.slot} aria-hidden="true">
        {burst && (
          <span className={toastStyles.burst}>
            {BURST.map((angle) => (
              <Spark
                key={angle}
                className={toastStyles.spark}
                style={{ '--a': `${angle}deg` } as CSSProperties}
              />
            ))}
          </span>
        )}
        <span className={toastStyles.badge}>
          <Badge kind={kind} />
        </span>
      </span>
      <span className={toastStyles.copy}>
        <Toast.Title className={toastStyles.title}>{title}</Toast.Title>
        {message && (
          <Toast.Description className={toastStyles.message}>{message}</Toast.Description>
        )}
      </span>
      {action && (
        <Toast.Action
          className={toastStyles.action}
          altText={action.altText}
          onClick={action.onSelect}
        >
          {action.label}
        </Toast.Action>
      )}
      <Toast.Close className={`${styles.toastClose} ${toastStyles.close}`} aria-label={closeLabel}>
        <Icon name="close" size={18} />
      </Toast.Close>
      <span
        className={toastStyles.bar}
        style={{ animationDuration: `${ms}ms` }}
        aria-hidden="true"
      />
    </Toast.Root>
  );
}

/** Provider + viewport for pages that show one toast at a time. */
export function ToastRegion({
  children,
  viewportLabel = 'Thông báo ({hotkey})',
}: {
  children: ReactNode;
  viewportLabel?: string;
}) {
  return (
    <Toast.Provider label="Thông báo" swipeDirection="right">
      {children}
      <Toast.Viewport className={styles.toastViewport} label={viewportLabel} />
    </Toast.Provider>
  );
}
