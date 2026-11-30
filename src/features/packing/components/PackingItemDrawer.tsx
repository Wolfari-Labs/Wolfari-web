import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ConfirmDialog } from '../../../shared/components/Ui';
import { Button } from '../../../shared/components/Button';
import { Drawer } from '../../../shared/components/Drawer';
import { Input } from '../../../shared/components/Input';
import { DropdownSelect } from '../../../shared/components/DropdownSelect';
import { Textarea } from '../../../shared/components/Textarea';
import { VietnameseDateInput } from '../../../shared/components/VietnameseDateInput';
import { validCalendarDate } from '../../../shared/lib/calendar';
import { PackingCombobox } from './PackingCombobox';
import {
  getPackingCategorySuggestions,
  getPackingItemSuggestions,
  packingDueDateBounds,
  packingDueDateError,
  validatePackingForm,
  type PackingFormErrors,
  type PackingFormValues,
  type PackingSuggestion,
  type PackingSuggestionCatalog,
} from '../packing';
import styles from './PackingItemDrawer.module.css';

const unassignedMember = 'unassigned';

export function PackingItemDrawer({
  open,
  mode,
  initial,
  catalog,
  members,
  trip,
  onDismiss,
  onSubmit,
  busy = false,
  disabled = false,
  showReminder = true,
  feedback,
  returnFocusRef,
}: {
  open: boolean;
  mode: 'add' | 'edit';
  initial: PackingFormValues;
  catalog: PackingSuggestionCatalog;
  members: readonly { id: string; label: string }[];
  trip?: { endAt: string; timezone: string } | undefined;
  onDismiss: () => void;
  onSubmit: (values: PackingFormValues) => void;
  busy?: boolean;
  disabled?: boolean;
  showReminder?: boolean;
  feedback?: ReactNode;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const dueDateId = useId();
  const [values, setValues] = useState<PackingFormValues>(initial);
  const [errors, setErrors] = useState<PackingFormErrors>({});
  const wasOpen = useRef(false);
  const baseline = useRef(initial);
  const [discard, setDiscard] = useState(false);
  const dismiss = () => {
    if (busy) return;
    if (JSON.stringify(values) !== JSON.stringify(baseline.current)) setDiscard(true);
    else onDismiss();
  };
  useEffect(() => {
    if (open && !wasOpen.current) {
      setValues(initial);
      setErrors({});
      baseline.current = initial;
      setDiscard(false);
    }
    wasOpen.current = open;
  }, [open, initial]);
  const update = (key: keyof PackingFormValues, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  const dateBounds = open && trip ? packingDueDateBounds(trip) : undefined;
  const dueDateChanged = values.dueDate !== baseline.current.dueDate;
  const dueDateError =
    errors.dueDate ??
    (dueDateChanged && validCalendarDate(values.dueDate)
      ? packingDueDateError(values.dueDate, dateBounds)
      : undefined);
  const memberOptions = members.map(({ id, label }) => ({ value: id, label }));
  if (values.assignedMemberId && !members.some(({ id }) => id === values.assignedMemberId)) {
    memberOptions.unshift({
      value: values.assignedMemberId,
      label: 'Thành viên chưa khả dụng — chọn lại',
    });
  }
  memberOptions.unshift({ value: unassignedMember, label: 'Chưa phân công' });

  function changeDueDate(value: string) {
    update('dueDate', value);
    setErrors((current) => {
      if (!current.dueDate) return current;
      const next = { ...current };
      delete next.dueDate;
      return next;
    });
  }

  const selectSuggestion = (key: 'name' | 'category') => (suggestion: PackingSuggestion) => {
    update(key, suggestion.label);
    if (key === 'name' && suggestion.kind === 'item' && suggestion.secondary)
      update('category', suggestion.secondary);
  };
  return (
    <>
      <Drawer
        open={open}
        side="right"
        label={mode === 'add' ? 'Thêm vật dụng' : 'Chỉnh sửa vật dụng'}
        onDismiss={dismiss}
        {...(returnFocusRef ? { returnFocusRef } : {})}
        {...(styles.drawer ? { className: styles.drawer } : {})}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || disabled) return;
            // Existing deadlines can outlive their selectable range. Preserve them on other edits.
            const next = validatePackingForm(
              values,
              dueDateChanged && trip ? packingDueDateBounds(trip) : undefined,
            );
            setErrors(next);
            if (!Object.keys(next).length) onSubmit(values);
          }}
        >
          {feedback}
          <fieldset
            disabled={busy}
            style={{ border: 0, padding: 0, margin: 0, display: 'contents' }}
          >
            <PackingCombobox
              label="Tên vật dụng"
              value={values.name}
              suggestions={getPackingItemSuggestions(catalog, values.name)}
              onChange={(value) => update('name', value)}
              onSelect={selectSuggestion('name')}
              {...(errors.name ? { error: errors.name } : {})}
              placeholder="Ví dụ: Áo mưa"
            />
            <div className={styles.two}>
              <Input
                label="Số lượng"
                inputMode="decimal"
                value={values.quantity}
                onChange={(e) => update('quantity', e.target.value)}
                error={errors.quantity}
              />
              <Input
                label="Đơn vị"
                value={values.unit}
                onChange={(e) => update('unit', e.target.value)}
                error={errors.unit}
                placeholder="cái, bộ..."
              />
            </div>
            <PackingCombobox
              label="Danh mục"
              value={values.category}
              suggestions={getPackingCategorySuggestions(catalog, values.category)}
              onChange={(value) => update('category', value)}
              onSelect={selectSuggestion('category')}
              {...(errors.category ? { error: errors.category } : {})}
              placeholder="Ví dụ: Quần áo"
            />
            <DropdownSelect
              label="Người chuẩn bị"
              value={values.assignedMemberId || unassignedMember}
              options={memberOptions}
              disabled={busy}
              onValueChange={(value) =>
                update('assignedMemberId', value === unassignedMember ? '' : value)
              }
            />
            <VietnameseDateInput
              id={dueDateId}
              label="Hạn chuẩn bị"
              pickerLabel="Lịch chọn hạn chuẩn bị"
              value={values.dueDate}
              onValueChange={changeDueDate}
              {...dateBounds}
              disabled={busy}
              error={dueDateError}
            />
            {showReminder && (
              <Input
                label="Nhắc nhở"
                value={values.reminder}
                onChange={(e) => update('reminder', e.target.value)}
                placeholder="Ví dụ: mua trước ngày khởi hành"
                error={errors.reminder}
              />
            )}
            <Textarea
              label="Ghi chú"
              value={values.note}
              onChange={(e) => update('note', e.target.value)}
              error={errors.note}
            />
          </fieldset>
          <div className={styles.actions}>
            <Button variant="outline" disabled={busy} onClick={dismiss}>
              Hủy
            </Button>
            <Button type="submit" disabled={disabled || busy}>
              {busy ? 'Đang lưu…' : mode === 'add' ? 'Thêm vào danh sách' : 'Lưu thay đổi'}
            </Button>
          </div>
        </form>
      </Drawer>
      <ConfirmDialog
        open={discard}
        title="Bỏ thay đổi chưa lưu?"
        description="Nội dung đang nhập sẽ không được lưu."
        confirmLabel="Bỏ thay đổi"
        onCancel={() => setDiscard(false)}
        onConfirm={() => {
          setDiscard(false);
          onDismiss();
        }}
      />
    </>
  );
}
