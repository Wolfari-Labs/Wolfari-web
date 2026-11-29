import { AppToast, ToastRegion } from './AppToast';

/** Only confirmed, non-critical success belongs here. Recovery stays in the page. */
export function SuccessToast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <ToastRegion viewportLabel="Thông báo kết quả ({hotkey})">
      <AppToast
        kind="success"
        title={message}
        open={!!message}
        onDismiss={onDismiss}
        closeLabel="Đóng thông báo thành công"
      />
    </ToastRegion>
  );
}
