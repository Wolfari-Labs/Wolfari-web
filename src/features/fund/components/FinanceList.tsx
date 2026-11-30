import {
  Children,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonProps } from '../../../shared/components/Button';
import { Icon, type IconName } from '../../../shared/components/Icon';
import { FinanceDraftContext } from './FinanceDraftContext';
import styles from './FinanceRecords.module.css';

export const FinanceListHeaderContext = createContext<{
  tools: HTMLDivElement | null;
  create: HTMLDivElement | null;
} | null>(null);

export function FinanceListCreateButton({ className = '', ...props }: ButtonProps) {
  const target = useContext(FinanceListHeaderContext)?.create;
  const button = <Button {...props} className={`${styles.listCreateButton} ${className}`} />;
  return target ? createPortal(button, target) : button;
}

export function matchesFinanceSearch(value: string, search: string) {
  return value.toLocaleLowerCase('vi-VN').includes(search.trim().toLocaleLowerCase('vi-VN'));
}

export function FinanceList({
  children,
  tools,
  create,
  creating = false,
}: {
  children: ReactNode;
  tools?: ReactNode;
  create?: ReactNode;
  creating?: boolean;
}) {
  const toolsTarget = useContext(FinanceListHeaderContext)?.tools;
  return (
    <div className={styles.financeList}>
      {(tools || create) && (
        <div className={styles.listTools} data-creating={creating || undefined}>
          {!creating && (toolsTarget ? createPortal(tools, toolsTarget) : tools)}
          {create}
        </div>
      )}
      {!creating && children}
    </div>
  );
}

export function FinanceListFilters({
  label,
  search,
  onSearch,
  disabled = false,
  children,
}: {
  label: string;
  search: string;
  onSearch: (value: string) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={styles.listFilters}>
      <label className={styles.listSearch}>
        <Icon name="search" size={18} />
        <input
          type="search"
          aria-label={label}
          placeholder={label + '…'}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          disabled={disabled}
        />
      </label>
      {children}
    </div>
  );
}

export function FinanceRecordHeader({
  icon,
  title,
  subtitle,
  amount,
  status,
}: {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  amount: string;
  status?: ReactNode;
}) {
  return (
    <div className={styles.recordSummary}>
      <span className={styles.recordIcon}>
        <Icon name={icon} size={21} />
      </span>
      <div className={styles.recordHeading}>
        <h3>{title}</h3>
        {status}
        {subtitle && <p>{subtitle}</p>}
      </div>
      <strong className={styles.recordAmount}>{amount}</strong>
    </div>
  );
}

const FinanceRowDetailsContext = createContext<HTMLDivElement | null>(null);

export function FinanceRowActionDetails({ children }: { children: ReactNode }) {
  const target = useContext(FinanceRowDetailsContext);
  return target ? createPortal(children, target) : children;
}

export function FinanceRowActions({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const editing = !!useContext(FinanceDraftContext)?.activeId;

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const dismiss = () => setOpen(false);
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside);
    window.addEventListener('popstate', dismiss);
    window.addEventListener('pagehide', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
      window.removeEventListener('popstate', dismiss);
      window.removeEventListener('pagehide', dismiss);
    };
  }, [open]);

  if (!Children.toArray(children).length) return null;

  return (
    <div
      ref={menuRef}
      className={styles.rowActionMenu}
      data-finance-action-menu
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }}
    >
      <Button
        ref={triggerRef}
        variant="plain"
        size="icon"
        className={styles.rowActionButton}
        aria-label={label}
        aria-controls={id}
        aria-expanded={open}
        data-finance-action-toggle
        disabled={editing}
        icon={<Icon name="moreVertical" size={21} />}
        onClick={() => setOpen((current) => !current)}
      />
      <FinanceRowDetailsContext.Provider value={detailsTarget}>
        <div
          className={styles.rowActionItems}
          id={id}
          hidden={!open}
          onClick={(event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (!target?.closest('button:enabled, a[href]')) return;
            setOpen(false);
            const items = event.currentTarget;
            window.requestAnimationFrame(() => {
              if (items.contains(document.activeElement)) triggerRef.current?.focus();
            });
          }}
        >
          {children}
        </div>
        <div ref={setDetailsTarget} className={styles.rowActionDetails} />
      </FinanceRowDetailsContext.Provider>
    </div>
  );
}
