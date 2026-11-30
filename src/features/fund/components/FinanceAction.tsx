import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { CommandDefinition, CommandSession } from '../../../shared/types/operations';
import { unresolved } from '../../../shared/types/operations';
import { Button } from '../../../shared/components/Button';
import { Input } from '../../../shared/components/Input';
import { Icon } from '../../../shared/components/Icon';
import { DropdownSelect } from '../../../shared/components/DropdownSelect';
import { Alert } from '../../../shared/components/Alert';
import { OperationStatus } from '../../../shared/components/OperationStatus';
import { ConfirmDialog } from '../../../shared/components/Ui';
import { FinanceDraftContext } from './FinanceDraftContext';
import { FinanceListCreateButton, FinanceRowActionDetails } from './FinanceList';
import styles from './FinanceRecords.module.css';

export interface FinanceField {
  options?: readonly { value: string; label: string }[];
  key: string;
  label: string;
  initial?: string;
  required?: boolean;
  readOnly?: boolean;
  maxLength?: number;
  type?: 'text' | 'datetime-local' | 'file' | 'checkbox';
  /** Leave the key out of the body when empty (e.g. keep an existing attachment on edit). */
  omitWhenEmpty?: boolean;
  /** For type "file": uploads the chosen file and returns the value sent in the body. */
  upload?: (file: File) => Promise<string>;
  accept?: string;
  hint?: string;
}
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
function FileField({
  field,
  disabled,
  onValue,
  onBusy,
}: {
  field: FinanceField;
  disabled: boolean;
  onValue: (value: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{field.label}</label>
      <input
        id={id}
        type="file"
        accept={field.accept}
        disabled={disabled}
        aria-describedby={id + '-hint'}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          onValue('');
          setError('');
          if (!file) return;
          if (file.size > MAX_UPLOAD_BYTES) return setError('Tệp vượt quá 10 MB.');
          if (!field.upload) return;
          onBusy(true);
          try {
            onValue(await field.upload(file));
          } catch {
            setError('Không tải được tệp. Chỉ nhận JPEG, PNG hoặc PDF tối đa 10 MB; thử lại.');
          } finally {
            onBusy(false);
          }
        }}
      />
      <p id={id + '-hint'}>{field.hint ?? 'JPEG, PNG hoặc PDF, tối đa 10 MB.'}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function FinanceAction({
  label,
  session,
  definition,
  fields = [],
  disabled = false,
  description,
  children,
  payment = false,
  variant = 'outline',
  createFormId,
}: {
  label: string;
  session: CommandSession;
  definition: CommandDefinition;
  fields?: FinanceField[];
  disabled?: boolean;
  description?: string;
  children?: ReactNode;
  /** true: MoMo Sandbox (test money); 'PAYOS': real money paid straight to the Holder. */
  payment?: boolean | 'PAYOS';
  variant?: 'outline' | 'primary';
  createFormId?: string;
}) {
  const [draft, setDraft] = useState<{
    definition: CommandDefinition;
    values: Record<string, string>;
  } | null>(null);
  const [discard, setDiscard] = useState(false),
    [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const actionRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const inlineFormId = useId();
  const formId = createFormId ?? inlineFormId;
  const scope = useContext(FinanceDraftContext);
  const setActiveId = scope?.setActiveId;
  const setUploadInProgress = scope?.setUploadInProgress;
  const formOpen = draft !== null && (!scope || scope.activeId === formId);
  const anotherDraftOpen = !!scope?.activeId && scope.activeId !== formId;
  useEffect(() => {
    if (!formOpen) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [formOpen]);
  useEffect(() => {
    if (!formOpen) return;
    return () => setActiveId?.(null);
  }, [formOpen, setActiveId]);
  useEffect(() => {
    if (!formOpen || !uploading) return;
    setUploadInProgress?.(true);
    return () => setUploadInProgress?.(false);
  }, [formOpen, uploading, setUploadInProgress]);
  useEffect(() => {
    if (!formOpen) return;
    headingRef.current?.focus();
    return () => {
      const rowTrigger = actionRef.current
        ?.closest('[data-finance-action-menu]')
        ?.querySelector<HTMLButtonElement>('[data-finance-action-toggle]');
      if (rowTrigger) {
        window.requestAnimationFrame(() => {
          if (rowTrigger.isConnected) rowTrigger.focus();
        });
        return;
      }
      const trigger = triggerRef.current;
      if (trigger?.disabled) actionRef.current?.focus();
      else trigger?.focus();
    };
  }, [formOpen]);
  const op = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const blocked = op.busy || unresolved(op);
  useEffect(() => {
    if (formOpen && submitted && op.state === 'SUCCEEDED' && !op.busy) {
      setDiscard(false);
      setDraft(null);
    }
  }, [formOpen, submitted, op.state, op.busy]);
  const close = () => {
    if (op.busy || uploading) return;
    if (
      createFormId &&
      !submitted &&
      fields.every((field) => (draft?.values[field.key] ?? '') === (field.initial ?? ''))
    ) {
      setDraft(null);
    } else {
      setDiscard(true);
    }
  };
  const Trigger = createFormId ? FinanceListCreateButton : Button;

  return (
    <div
      ref={actionRef}
      className={styles.action}
      data-expanded={formOpen}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !formOpen || discard) return;
        event.stopPropagation();
        close();
      }}
    >
      {(!createFormId || !formOpen) && (
        <Trigger
          ref={triggerRef}
          variant={createFormId ? 'primary' : variant}
          icon={createFormId && <Icon name="plus" size={18} />}
          disabled={formOpen ? op.busy || uploading : disabled || blocked || anotherDraftOpen}
          aria-expanded={formOpen}
          aria-controls={formOpen ? formId : undefined}
          onClick={() => {
            if (formOpen) {
              close();
              return;
            }
            setError('');
            setDiscard(false);
            setSubmitted(false);
            setActiveId?.(formId);
            setDraft({
              definition: structuredClone(definition),
              values: Object.fromEntries(fields.map((f) => [f.key, f.initial ?? ''])),
            });
          }}
        >
          {label}
        </Trigger>
      )}
      {formOpen && (
        <FinanceRowActionDetails>
          <section className={styles.inlineForm} id={formId} aria-labelledby={`${formId}-title`}>
            <h3 id={`${formId}-title`} ref={headingRef} tabIndex={-1}>
              {label}
            </h3>
            <form
              className={styles.form}
              aria-label={label}
              onSubmit={async (e) => {
                e.preventDefault();
                if (blocked || disabled || submitted) return;
                setError('');
                try {
                  const body = { ...draft.definition.body };
                  for (const field of fields) {
                    const value = field.readOnly
                      ? (draft.values[field.key] ?? '')
                      : (draft.values[field.key]?.trim() ?? '');
                    if (field.omitWhenEmpty && !value) continue;
                    if (field.type === 'checkbox') {
                      if (value === 'true') body[field.key] = true;
                      continue;
                    }
                    body[field.key] =
                      field.type === 'datetime-local' && value
                        ? new Date(value).toISOString()
                        : value || null;
                  }
                  setSubmitted(true);
                  await session.submit({ ...draft.definition, body });
                } catch (cause) {
                  setSubmitted(false);
                  setError(cause instanceof Error ? cause.message : 'Không thể gửi yêu cầu.');
                }
              }}
            >
              {payment === 'PAYOS' && (
                <p>payOS chuyển tiền thật vào thẳng tài khoản của người giữ quỹ.</p>
              )}
              {payment === true && <p>MoMo Sandbox dùng để thử nghiệm.</p>}
              {description && <p>{description}</p>}
              {submitted && (
                <OperationStatus session={session} issuesOnly showCheckResult={false} />
              )}
              {error && (
                <Alert tone="error" live>
                  {error}
                </Alert>
              )}
              {fields.map((field) =>
                field.type === 'checkbox' ? (
                  <label key={field.key}>
                    <input
                      type="checkbox"
                      checked={draft.values[field.key] === 'true'}
                      disabled={blocked || submitted}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          values: { ...draft.values, [field.key]: e.target.checked ? 'true' : '' },
                        })
                      }
                    />{' '}
                    {field.label}
                  </label>
                ) : field.type === 'file' ? (
                  <FileField
                    key={field.key}
                    field={field}
                    disabled={blocked || submitted || uploading}
                    onBusy={setUploading}
                    onValue={(value) =>
                      setDraft((current) =>
                        current
                          ? { ...current, values: { ...current.values, [field.key]: value } }
                          : current,
                      )
                    }
                  />
                ) : field.options ? (
                  <DropdownSelect
                    key={field.key}
                    label={field.label}
                    placeholder="Chưa chọn"
                    required={field.required ?? false}
                    value={draft.values[field.key] ?? ''}
                    disabled={blocked || submitted}
                    onValueChange={(value) =>
                      setDraft({
                        ...draft,
                        values: { ...draft.values, [field.key]: value },
                      })
                    }
                    options={[{ value: '', label: 'Chưa chọn' }, ...field.options]}
                  />
                ) : (
                  <Input
                    key={field.key}
                    label={field.label}
                    type={field.type ?? 'text'}
                    required={field.required ?? false}
                    maxLength={field.maxLength}
                    readOnly={field.readOnly ?? false}
                    value={draft.values[field.key] ?? ''}
                    disabled={blocked}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        values: { ...draft.values, [field.key]: e.target.value },
                      })
                    }
                  />
                ),
              )}
              {children}
              <div className={styles.actions}>
                <Button type="submit" disabled={disabled || blocked || submitted || uploading}>
                  Xác nhận · {label}
                </Button>
                <Button
                  ref={closeRef}
                  variant="plain"
                  disabled={op.busy || uploading}
                  onClick={close}
                >
                  {createFormId ? 'Quay lại' : 'Đóng biểu mẫu'}
                </Button>
              </div>
              {submitted && op.state === 'FAILED' && (
                <p>
                  Dữ liệu hoặc quyền có thể đã thay đổi. Đóng biểu mẫu, tải lại rồi mở lại để dùng
                  phiên bản mới.
                </p>
              )}
            </form>
            {discard && (
              <ConfirmDialog
                open
                returnFocusRef={closeRef}
                title="Đóng biểu mẫu?"
                description="Bỏ bản nháp đang nhập. Yêu cầu đã gửi vẫn được giữ để đối soát, không bị hủy."
                cancelLabel="Tiếp tục nhập"
                confirmLabel="Đóng biểu mẫu"
                disabled={op.busy || uploading}
                onCancel={() => setDiscard(false)}
                onConfirm={() => {
                  setDiscard(false);
                  setDraft(null);
                }}
              />
            )}
          </section>
        </FinanceRowActionDetails>
      )}
    </div>
  );
}
