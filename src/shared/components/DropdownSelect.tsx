import { useRef } from 'react';
import { Select as RadixSelect } from 'radix-ui';
import { Field, useField, type FieldProps } from './Field';
import { Icon } from './Icon';
import fieldStyles from './Field.module.css';
import styles from './DropdownSelect.module.css';

export function DropdownSelect<Value extends string>({
  id,
  label,
  hint,
  error,
  labelHidden = false,
  menuLabel = label,
  options,
  placeholder,
  value,
  onValueChange,
  required = false,
  disabled = false,
  compact = false,
}: FieldProps & {
  id?: string;
  labelHidden?: boolean;
  menuLabel?: string;
  options: readonly { value: Value; label: string; disabled?: boolean }[];
  placeholder?: string;
  value: Value;
  onValueChange: (value: Value) => void;
  required?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  const field = useField({ id, hint, error });
  const trigger = useRef<HTMLButtonElement>(null);
  const emptyOptionValue = `${field.id}-empty`;
  const selectedValue =
    value === '' && !required && options.some((option) => option.value === '')
      ? emptyOptionValue
      : value;

  return (
    <Field {...field} label={label} hint={hint} error={error} labelHidden={labelHidden}>
      <RadixSelect.Root
        value={selectedValue}
        disabled={disabled}
        required={required}
        onOpenChange={(open) => {
          if (open) trigger.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }}
        onValueChange={(next) => {
          const nextValue = next === emptyOptionValue ? '' : next;
          const option = options.find((option) => option.value === nextValue && !option.disabled);
          if (option) onValueChange(option.value);
        }}
      >
        <RadixSelect.Trigger
          ref={trigger}
          id={field.id}
          className={`${styles.trigger} ${compact ? styles.compact : fieldStyles.select} ${error ? fieldStyles.invalid : ''}`}
          aria-label={label}
          aria-describedby={field.describedBy}
          aria-invalid={error ? true : undefined}
        >
          <RadixSelect.Value placeholder={placeholder} />
          <Icon name="chevron" size={18} className={styles.chevron ?? ''} />
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            className={`${styles.menu} ${compact ? styles.compactMenu : ''}`}
            position="popper"
            align="end"
            sideOffset={6}
            collisionPadding={12}
            aria-label={menuLabel}
          >
            <RadixSelect.Viewport className={styles.viewport}>
              {options.map(({ value, label, disabled }) => (
                <RadixSelect.Item
                  className={styles.option}
                  key={value}
                  value={value || emptyOptionValue}
                  disabled={disabled ?? false}
                >
                  <RadixSelect.ItemText>{label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator>
                    <Icon name="check" size={16} />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </Field>
  );
}
