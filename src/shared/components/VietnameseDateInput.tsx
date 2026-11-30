import { useRef, useState, type ChangeEvent } from 'react';
import { CalendarDays } from 'lucide-react';
import { Popover } from 'radix-ui';
import { Field, useField, type FieldProps } from './Field';
import { VietnameseDateCalendar } from './VietnameseDateCalendar';
import { validCalendarDate } from '../lib/calendar';
import fieldStyles from './Field.module.css';
import styles from './VietnameseDateInput.module.css';

function displayDate(value: string): string {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');
}

function formatDateText(value: string): string {
  const digits = displayDate(value.trim()).replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

/** Display calendar dates independently of the browser locale; keep ISO model values. */
export function VietnameseDateInput({
  id,
  label,
  pickerLabel,
  value,
  onValueChange,
  today,
  min,
  max,
  required,
  disabled,
  error,
}: FieldProps & {
  id: string;
  pickerLabel: string;
  value: string;
  onValueChange: (value: string) => void;
  today?: string | undefined;
  /** Bounds for calendar selection. Related fields own their date-range validation. */
  min?: string | undefined;
  max?: string | undefined;
  required?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [leftIncomplete, setLeftIncomplete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const focusDayOnOpen = useRef(false);
  const display = displayDate(value);
  const feedback =
    error ??
    (value && !validCalendarDate(value) && (display.length >= 10 || leftIncomplete)
      ? 'Ngày không hợp lệ.'
      : undefined);
  const hint = feedback ? undefined : 'Định dạng: dd/mm/yyyy';
  const field = useField({ id, hint, error: feedback });

  function editDate(event: ChangeEvent<HTMLInputElement>) {
    const target = event.currentTarget;
    const text = target.value;
    const formatted = formatDateText(text);
    const cursor = target.selectionStart;
    if (text !== formatted && cursor !== null) {
      const digitsBeforeCursor = text.slice(0, cursor).replace(/\D/g, '').length;
      const position = Math.min(
        formatted.length,
        digitsBeforeCursor + Number(digitsBeforeCursor > 2) + Number(digitsBeforeCursor > 4),
      );
      target.value = formatted;
      target.setSelectionRange(position, position);
    }
    setLeftIncomplete(false);
    onValueChange(formatted.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1'));
  }

  function focusCalendarDay() {
    content.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  }

  function openCalendar(focusDay: boolean) {
    focusDayOnOpen.current = focusDay;
    if (open && focusDay) focusCalendarDay();
    setOpen(true);
  }

  return (
    <Field {...field} label={label} hint={hint} error={feedback}>
      <Popover.Root
        open={open && !disabled}
        onOpenChange={(next) => {
          focusDayOnOpen.current = next;
          setOpen(next);
        }}
      >
        <Popover.Anchor asChild>
          <div
            ref={anchor}
            className={`${fieldStyles.inputRow} ${feedback ? fieldStyles.invalid : ''}`}
          >
            <input
              ref={input}
              id={id}
              className={fieldStyles.input}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="dd/mm/yyyy"
              value={display}
              required={required}
              disabled={disabled}
              aria-describedby={field.describedBy}
              aria-invalid={Boolean(feedback)}
              onClick={() => openCalendar(false)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown') return;
                event.preventDefault();
                openCalendar(true);
              }}
              onBlur={() => setLeftIncomplete(true)}
              onChange={editDate}
            />
            <Popover.Trigger className={styles.picker} aria-label={pickerLabel} disabled={disabled}>
              <CalendarDays size={20} aria-hidden="true" />
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            ref={content}
            className={styles.calendar}
            aria-label={pickerLabel}
            align="start"
            sideOffset={6}
            collisionPadding={10}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              if (focusDayOnOpen.current) focusCalendarDay();
            }}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeyDown={() => input.current?.focus()}
            onInteractOutside={(event) => {
              const target = event.target;
              if (target instanceof Node && anchor.current?.contains(target))
                event.preventDefault();
            }}
          >
            <VietnameseDateCalendar
              value={value}
              today={today}
              min={min}
              max={max}
              onSelect={(date) => {
                setLeftIncomplete(false);
                onValueChange(date);
                setOpen(false);
                input.current?.focus();
              }}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
