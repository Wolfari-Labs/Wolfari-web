import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Drawer } from '../../../shared/components/Drawer';
import { Icon, type IconName } from '../../../shared/components/Icon';
import type { FundViewerRole } from '../model/fund';
import { FinanceListHeaderContext } from './FinanceList';
import styles from './FinanceSettings.module.css';

export type FinanceSection =
  | 'audit'
  | 'notes'
  | 'general'
  | 'contributions'
  | 'expenses'
  | 'refunds'
  | 'receiving'
  | 'handover'
  | 'closure';

// Handover nominees are still Members until both holders confirm the transfer.
const managerSections = new Set<FinanceSection>(['receiving', 'closure']);

export function canViewFinanceSection(section: FinanceSection, role: FundViewerRole) {
  return role !== 'MEMBER' || !managerSections.has(section);
}

const sections: readonly { id: FinanceSection; label: string; icon: IconName }[] = [
  { id: 'general', label: 'Thông tin chung', icon: 'settings' },
  { id: 'contributions', label: 'Đợt đóng góp', icon: 'fund' },
  { id: 'expenses', label: 'Khoản chi', icon: 'down' },
  { id: 'notes', label: 'Ngoài quỹ', icon: 'fund' },
  { id: 'refunds', label: 'Hoàn tiền', icon: 'refresh' },
  { id: 'receiving', label: 'Thông tin nhận tiền', icon: 'fund' },
  { id: 'handover', label: 'Bàn giao Fund Holder', icon: 'members' },
  { id: 'closure', label: 'Đóng quỹ', icon: 'close' },
  { id: 'audit', label: 'Lịch sử thao tác', icon: 'refresh' },
];

const sectionMeta: Record<
  FinanceSection,
  { eyebrow: string; heading: string; description: string }
> = {
  audit: {
    eyebrow: 'QUỸ NHÓM / LỊCH SỬ THAO TÁC',
    heading: 'Lịch sử thao tác',
    description: 'Nhật ký nghiệp vụ, tách biệt với sổ giao dịch.',
  },
  notes: {
    eyebrow: 'QUỸ NHÓM / NGOÀI QUỸ',
    heading: 'Chi ngoài quỹ',
    description: 'Ghi chú riêng, không giảm số dư hoặc tạo công nợ.',
  },
  general: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / THÔNG TIN CHUNG',
    heading: 'Thông tin chung',
    description: 'Xem trạng thái và cập nhật ngân sách quỹ của chuyến đi.',
  },
  contributions: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / ĐỢT ĐÓNG GÓP',
    heading: 'Đợt đóng góp',
    description: 'Theo dõi các khoản đóng góp và trạng thái đối soát.',
  },
  expenses: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / KHOẢN CHI',
    heading: 'Khoản chi',
    description: 'Theo dõi đề nghị chi và xác nhận của người giữ quỹ.',
  },
  refunds: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / HOÀN TIỀN',
    heading: 'Hoàn tiền',
    description: 'Theo dõi các khoản hoàn tiền và xác nhận của người nhận.',
  },
  receiving: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / THÔNG TIN NHẬN TIỀN',
    heading: 'Thông tin nhận tiền',
    description: 'Quản lý các tài khoản nhận tiền của quỹ nhóm.',
  },
  handover: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / BÀN GIAO FUND HOLDER',
    heading: 'Bàn giao Fund Holder',
    description: 'Đề cử người giữ quỹ mới, chốt số dư và xác nhận bàn giao hai chiều.',
  },
  closure: {
    eyebrow: 'QUỸ NHÓM / CÀI ĐẶT / ĐÓNG QUỸ',
    heading: 'Đóng quỹ',
    description: 'Hoàn tất các điều kiện dưới đây trước khi bắt đầu chốt quỹ.',
  },
};

const fundStatusLabel: Record<string, string> = {
  OPEN: 'đang mở',
  CLOSING: 'đang đóng',
  CLOSED: 'đã đóng',
  NOT_ENABLED: 'chưa bật',
};

const roleLabels: Record<FundViewerRole, string> = {
  OWNER: 'Chủ chuyến',
  HOLDER: 'Người giữ quỹ',
  MEMBER: 'Thành viên',
};

export function FinanceSettings({
  open,
  onDismiss,
  section,
  onSectionChange,
  tripName,
  status,
  role,
  children,
  returnFocusRef,
  toolbar,
  count,
}: {
  open: boolean;
  onDismiss: () => void;
  section: FinanceSection;
  onSectionChange: (section: FinanceSection) => void;
  tripName: string;
  status: string;
  role: FundViewerRole;
  children: ReactNode;
  returnFocusRef: RefObject<HTMLElement | null>;
  toolbar?: ReactNode;
  count?: number | undefined;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [listTools, setListTools] = useState<HTMLDivElement | null>(null);
  const [listCreate, setListCreate] = useState<HTMLDivElement | null>(null);
  const meta = sectionMeta[section];
  const listSection =
    section === 'contributions' ||
    section === 'receiving' ||
    section === 'expenses' ||
    section === 'notes' ||
    section === 'refunds' ||
    section === 'handover' ||
    section === 'closure';
  const closureStatus =
    status === 'OPEN' ? 'Đang mở' : status === 'CLOSING' ? 'Đang chốt' : 'Đã đóng';
  const description =
    section === 'closure' && status === 'CLOSING'
      ? 'Theo dõi và xác nhận bản chốt trước khi hoàn tất đóng quỹ.'
      : section === 'closure' && status === 'CLOSED'
        ? 'Quỹ đã đóng. Bạn vẫn có thể xem lại các đợt chốt và lịch sử giao dịch.'
        : meta.description;

  useEffect(() => {
    if (open) headingRef.current?.focus({ preventScroll: true });
  }, [open, section]);

  return (
    <Drawer
      open={open}
      label="Cài đặt quỹ nhóm"
      onDismiss={onDismiss}
      side="center"
      className={styles.financeDrawer ?? ''}
      overlayClassName={styles.financeBackdrop ?? ''}
      showHeader={false}
      initialFocusRef={headingRef}
      returnFocusRef={returnFocusRef}
      onEscapeKeyDown={(event) => {
        const menu =
          event.target instanceof Element
            ? event.target.closest('[data-finance-action-menu]')
            : null;
        const toggle = menu?.querySelector<HTMLButtonElement>(
          '[data-finance-action-toggle][aria-expanded="true"]:enabled',
        );
        if (!toggle) return;
        event.preventDefault();
        toggle.click();
        toggle.focus();
      }}
    >
      <div
        className={styles.frame}
        id="fund-settings"
        data-finance-settings
        data-finance-overlay="true"
      >
        <header className={styles.header}>
          <div className={styles.headerIcon} aria-hidden="true">
            <Icon name="settings" size={30} />
          </div>
          <div className={styles.headerCopy}>
            <strong>Cài đặt quỹ nhóm</strong>
            <span>Quản lý trách nhiệm quỹ · {tripName}</span>
          </div>
          <button
            className={styles.close}
            type="button"
            onClick={onDismiss}
            aria-label="Đóng cài đặt quỹ"
          >
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className={styles.body}>
          <aside className={styles.sidebar} aria-label="Các phần cài đặt quỹ">
            <div className={styles.tripSummary}>
              <Icon name="plan" size={22} />
              <div>
                <strong>{tripName}</strong>
                <span>Quỹ {fundStatusLabel[status] ?? status} · VND</span>
              </div>
            </div>
            <nav className={styles.nav} aria-label="Các phần cài đặt quỹ">
              {sections
                .filter((item) => canViewFinanceSection(item.id, role))
                .map((item) => (
                  <button
                    key={item.id}
                    id={`fund-settings-${item.id}-toggle`}
                    aria-controls="fund-settings-panel"
                    type="button"
                    aria-current={section === item.id ? 'page' : undefined}
                    data-active={section === item.id ? 'true' : 'false'}
                    onClick={() => onSectionChange(item.id)}
                  >
                    <Icon name={item.icon} size={19} />
                    <span>{item.label}</span>
                  </button>
                ))}
            </nav>
            <p className={styles.permissionNote}>
              Quyền thao tác theo vai trò: chủ chuyến, thành viên và người giữ quỹ.
            </p>
          </aside>
          <section
            className={styles.main}
            id="fund-settings-panel"
            aria-labelledby="fund-settings-heading"
            data-list-section={listSection || undefined}
            data-closure-section={section === 'closure' || undefined}
          >
            <div className={styles.mainIntro}>
              {!listSection && <span>{meta.eyebrow}</span>}
              <div className={styles.introLayout}>
                <div className={styles.titleLine}>
                  <h2 id="fund-settings-heading" ref={headingRef} tabIndex={-1}>
                    {meta.heading}
                  </h2>
                  {count !== undefined && <span className={styles.count}>{count}</span>}
                  {section === 'closure' && (
                    <span className={styles.fundStatus} data-status={status}>
                      {closureStatus}
                    </span>
                  )}
                </div>
                <p className={styles.introDescription}>{description}</p>
                <div className={styles.introActions}>
                  {toolbar}
                  {listSection && <div ref={setListTools} className={styles.listHeaderSlot} />}
                  <span className={styles.role}>{roleLabels[role]}</span>
                  {listSection && <div ref={setListCreate} className={styles.listHeaderSlot} />}
                </div>
              </div>
            </div>
            <div className={styles.content}>
              <FinanceListHeaderContext.Provider value={{ tools: listTools, create: listCreate }}>
                {children}
              </FinanceListHeaderContext.Provider>
            </div>
          </section>
        </div>
        <footer className={styles.footer}>
          <span aria-hidden="true">ⓘ</span>
          Wolfari quản lý sổ quỹ nhóm, không trực tiếp nhận hoặc chuyển tiền.
        </footer>
      </div>
    </Drawer>
  );
}
