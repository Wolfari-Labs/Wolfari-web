import { useState } from 'react';
import type { Bank } from '../model/runtime-fund';
import { Input } from '../../../shared/components/Input';
import { DropdownSelect } from '../../../shared/components/DropdownSelect';
import { Button } from '../../../shared/components/Button';

export function BankPicker({
  banks,
  loading,
  failed,
  retry,
  value,
  onChange,
  searchable = true,
}: {
  banks: readonly Bank[] | null;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  value: string;
  onChange: (value: string) => void;
  searchable?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [manual, setManual] = useState(false);
  const query = search.trim().toLocaleLowerCase('vi');
  const matches =
    searchable && query
      ? banks?.filter(
          (bank) =>
            bank.code === value ||
            `${bank.code} ${bank.bin} ${bank.short_name} ${bank.name}`
              .toLocaleLowerCase('vi')
              .includes(query),
        )
      : banks;
  return (
    <div>
      {loading && <p role="status">Đang tải danh mục ngân hàng…</p>}
      {failed && (
        <p role="alert">Không tải được danh mục. Bạn có thể thử lại hoặc nhập mã thủ công.</p>
      )}
      {(!banks || failed) && (
        <Button variant="plain" disabled={loading} onClick={retry}>
          Tải lại ngân hàng
        </Button>
      )}
      {banks && !manual ? (
        <>
          {searchable && (
            <Input
              label="Tìm ngân hàng"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              hint="Tìm theo tên, mã ngân hàng hoặc BIN."
            />
          )}
          <DropdownSelect
            label="Ngân hàng"
            placeholder="Chọn ngân hàng"
            options={[
              ...(value && !banks.some((bank) => bank.code === value)
                ? [{ value, label: `${value} (mã đang lưu)` }]
                : []),
              ...(matches ?? []).map((bank) => ({
                value: bank.code,
                label: `${bank.short_name} — ${bank.name}`,
              })),
            ]}
            value={value}
            onValueChange={onChange}
            required
          />
          {matches?.length === 0 && (
            <p role="status">
              {query && searchable
                ? 'Không tìm thấy ngân hàng phù hợp.'
                : 'Danh mục ngân hàng đang trống.'}
            </p>
          )}
        </>
      ) : (
        <Input
          label="Mã ngân hàng VietQR"
          value={value}
          maxLength={30}
          onChange={(e) => onChange(e.target.value)}
          required
          hint="Nhập mã VietQR (ví dụ VCB, TCB, MB) hoặc BIN 6 số."
        />
      )}
      {banks && (
        <Button variant="plain" onClick={() => setManual(!manual)}>
          {manual ? 'Chọn từ danh mục' : 'Nhập mã thủ công'}
        </Button>
      )}
    </div>
  );
}
