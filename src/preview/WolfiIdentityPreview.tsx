import { useState } from 'react';
import { CompassLoader } from '../shared/brand/CompassLoader';
import { WolfariIcon, type WolfariIconName } from '../shared/brand/WolfariIcon';
import { WOLFARI_ICON_NAMES } from '../shared/brand/wolfari-icon-art';
import { WolfariLogo } from '../shared/brand/WolfariLogo';
import { WolfiPose, WolfiScene, wolfiPoses, type WolfiSceneKind } from '../shared/brand/WolfiScene';
import { AppToast, ToastRegion, type ToastKind } from '../shared/components/AppToast';
import styles from './design-system.module.css';

const scenes: [WolfiSceneKind, string, string][] = [
  ['saved', 'Lưu thành công', 'Sau khi lưu hồ sơ, lịch trình.'],
  ['save-failed', 'Lưu thất bại', 'Luôn kèm nút Thử lại; không dùng cho lỗi thanh toán.'],
  ['syncing', 'Đang đồng bộ', 'Trong lúc gửi thay đổi lên nhóm.'],
  ['morning', 'Chào buổi sáng', 'Ngày đầu chuyến đi, kèm thời tiết thật.'],
  ['reminder', 'Đến giờ rồi', 'Nhắc hẹn sắp tới.'],
  ['not-found', 'Không tìm thấy', 'Gợi ý đổi từ khóa ngay bên dưới.'],
  ['no-photos', 'Chưa có ảnh kỷ niệm', 'Rủ chụp tấm đầu tiên.'],
  ['invite-sent', 'Đã gửi lời mời', 'Máy bay giấy bay ba lần rồi dừng.'],
  ['group-ready', 'Cả nhóm đã sẵn sàng', 'Thành viên bật vào khi xác nhận.'],
  ['group-waiting', 'Đang chờ cả nhóm', 'Chờ xác nhận hoặc bỏ phiếu.'],
  ['no-notifications', 'Chưa có thông báo', 'Mọi thứ yên ổn.'],
  ['trip-complete', 'Chuyến đi trọn vẹn', 'Mở màn tổng kết.'],
];
const toasts: [ToastKind, string, string][] = [
  ['success', 'Đã lưu địa điểm', 'Ví dụ minh họa: đã lưu cho cả nhóm.'],
  ['error', 'Lỗi', 'Ví dụ minh họa: chưa thể lưu, kiểm tra kết nối rồi thử lại.'],
  ['warning', 'Cần chú ý', 'Ví dụ minh họa: còn thành viên chưa góp quỹ.'],
  ['info', 'Đã tối ưu lộ trình', 'Ví dụ minh họa: lộ trình ngắn hơn.'],
  ['notice', 'Có địa điểm mới', 'Ví dụ minh họa: một thành viên vừa thêm địa điểm.'],
  ['celebrate', 'Chuyến đi đã sẵn sàng', 'Ví dụ minh họa: mời cả nhóm vào lên lịch trình.'],
];

/** Preview only: the Wolfi identity (icons, scenes, motion, toasts) with sample copy. */
export function WolfiIdentityPreview() {
  const [run, setRun] = useState(0);
  const [toast, setToast] = useState<ToastKind>();
  const [tab, setTab] = useState(0);
  const tabs: [WolfariIconName, string][] = [
    ['compass', 'Khám phá'],
    ['trip', 'Chuyến đi'],
    ['user', 'Tài khoản'],
  ];
  return (
    <section className={styles.panel} aria-labelledby="wolfi-title">
      <h2 id="wolfi-title">Bộ nhận diện Wolfi</h2>
      <h3>Bộ icon trong app</h3>
      {(['color', 'tint'] as const).map((tone) => (
        <div
          key={tone}
          className={styles.iconGrid}
          aria-label={tone === 'color' ? 'Màu gốc' : 'Tô màu'}
        >
          {WOLFARI_ICON_NAMES.map((name) => (
            <span key={name} className={styles.iconCell}>
              <WolfariIcon name={name} tone={tone} size={28} />
              <small>{name}</small>
            </span>
          ))}
        </div>
      ))}
      <h3>Hiệu ứng trong app</h3>
      <div className={styles.row}>
        <div className={styles.tabBar} role="tablist" aria-label="Sao bật khi chọn tab">
          {tabs.map(([icon, label], index) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={tab === index}
              className={styles.tab}
              onClick={() => setTab(index)}
            >
              <WolfariIcon
                key={`${index}-${tab === index}`}
                name={icon}
                size={24}
                tone={tab === index ? 'color' : 'tint'}
                starPop={tab === index}
                starMuted={tab !== index}
              />
              {label}
            </button>
          ))}
        </div>
        <CompassLoader />
        <WolfariLogo key={`logo-${run}`} />
        <WolfiPose pose="wave" className={styles.pose} />
      </div>
      <h3>Wolfi theo tình huống</h3>
      <button type="button" className={styles.replay} onClick={() => setRun((value) => value + 1)}>
        Phát lại
      </button>
      <div className={styles.sceneGrid} key={run}>
        {scenes.map(([kind, title, note]) => (
          <figure key={kind}>
            <WolfiScene
              kind={kind}
              size="sm"
              label={
                kind === 'morning'
                  ? '24° nắng nhẹ'
                  : kind === 'reminder'
                    ? '7:00 · Chợ Đà Lạt'
                    : undefined
              }
              initials={kind === 'group-ready' ? ['M', 'A', 'T', 'H'] : []}
            />
            <figcaption>
              <strong>{title}</strong>
              <span>{note}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className={styles.row}>
        {Object.keys(wolfiPoses).map((pose) => (
          <WolfiPose
            key={pose}
            pose={pose as keyof typeof wolfiPoses}
            className={styles.pose}
            alt={pose}
          />
        ))}
      </div>
      <h3>Thông báo</h3>
      <div className={styles.row}>
        {toasts.map(([kind, title]) => (
          <button key={kind} type="button" className={styles.replay} onClick={() => setToast(kind)}>
            {title}
          </button>
        ))}
      </div>
      <ToastRegion viewportLabel="Thông báo mẫu Wolfi ({hotkey})">
        {toasts.map(([kind, title, message]) => (
          <AppToast
            key={kind}
            kind={kind}
            title={title}
            message={message}
            open={toast === kind}
            onDismiss={() => setToast(undefined)}
            action={
              kind === 'notice'
                ? { label: 'Xem', altText: 'Xem địa điểm mới', onSelect: () => undefined }
                : undefined
            }
          />
        ))}
      </ToastRegion>
    </section>
  );
}
