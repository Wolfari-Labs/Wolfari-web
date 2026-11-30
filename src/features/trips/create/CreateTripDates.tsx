import { useState } from 'react';
import { VietnameseDateInput } from '../../../shared/components/VietnameseDateInput';
import {
  createTripDateBounds,
  validateCreateTripDates,
  type CreateTripDateField,
} from './create-trip';
import styles from './CreateTripPage.module.css';

export function CreateTripDates({
  idPrefix,
  dates,
  errors,
  disabled,
  onChange,
}: {
  idPrefix: string;
  dates: Record<CreateTripDateField | 'timezone', string>;
  errors: Partial<Record<CreateTripDateField, string>>;
  disabled?: boolean;
  onChange: (field: CreateTripDateField, value: string) => void;
}) {
  const [lastEdited, setLastEdited] = useState<CreateTripDateField>('endDate');
  const bounds = createTripDateBounds(dates);
  const dateErrors = disabled
    ? errors
    : {
        ...errors,
        ...validateCreateTripDates(dates, {
          required: false,
          rangeField: errors.endDate ? 'endDate' : lastEdited,
        }),
      };

  function update(field: CreateTripDateField, value: string) {
    setLastEdited(field);
    onChange(field, value);
  }

  return (
    <div className={styles.dates}>
      <VietnameseDateInput
        id={`${idPrefix}-startDate`}
        label="Ngày đi"
        pickerLabel="Lịch khởi hành"
        value={dates.startDate}
        today={bounds.today}
        {...bounds.start}
        required
        disabled={disabled ?? false}
        error={dateErrors.startDate}
        onValueChange={(value) => update('startDate', value)}
      />
      <VietnameseDateInput
        id={`${idPrefix}-endDate`}
        label="Ngày về"
        pickerLabel="Lịch kết thúc"
        value={dates.endDate}
        today={bounds.today}
        {...bounds.end}
        required
        disabled={disabled ?? false}
        error={dateErrors.endDate}
        onValueChange={(value) => update('endDate', value)}
      />
    </div>
  );
}
