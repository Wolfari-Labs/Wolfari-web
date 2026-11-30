import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Popover } from 'radix-ui';
import { Icon } from '../../../shared/components/Icon';
import {
  DESTINATION_MIN_QUERY_LENGTH,
  destinationSuggestionsAvailable,
  searchDestinationSuggestions,
  type DestinationSuggestion,
} from './destination-autocomplete';
import formStyles from './CreateTripPage.module.css';
import styles from './TripDestinationField.module.css';

const SEARCH_DELAY_MS = 350;
const NO_SUGGESTIONS: readonly DestinationSuggestion[] = [];

type SearchResult =
  | { term: string; status: 'ready'; suggestions: readonly DestinationSuggestion[] }
  | { term: string; status: 'error' };

export function TripDestinationField({
  id,
  value,
  disabled,
  onChange,
  onSelect,
}: {
  id: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onSelect: (suggestion: DestinationSuggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [result, setResult] = useState<SearchResult | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const listId = useId();
  const term = value.trim();
  const hasTerm = [...term].length >= DESTINATION_MIN_QUERY_LENGTH;
  const available = destinationSuggestionsAvailable();
  const expanded = open && !disabled && !composing && hasTerm;
  const current = result?.term === term ? result : null;
  const needsSearch = expanded && available && current === null;
  const suggestions =
    expanded && current?.status === 'ready' ? current.suggestions : NO_SUGGESTIONS;
  const active = suggestions[activeIndex];

  useEffect(() => {
    if (!needsSearch) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchDestinationSuggestions(term, controller.signal).then(
        (suggestions) => {
          if (!controller.signal.aborted) setResult({ term, status: 'ready', suggestions });
        },
        () => {
          if (!controller.signal.aborted) setResult({ term, status: 'error' });
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [needsSearch, term]);

  function dismiss() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function choose(suggestion: DestinationSuggestion) {
    onSelect(suggestion);
    dismiss();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && active) {
      event.preventDefault();
      choose(active);
      return;
    }
    if (!hasTerm || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    setOpen(true);
    if (!expanded || !suggestions.length) return;
    const next =
      event.key === 'ArrowDown'
        ? (activeIndex + 1) % suggestions.length
        : (activeIndex <= 0 ? suggestions.length : activeIndex) - 1;
    setActiveIndex(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  }

  let status = '';
  if (!available || current?.status === 'error') {
    status = 'Chưa thể tải gợi ý. Bạn vẫn có thể nhập điểm đến.';
  } else if (needsSearch) {
    status = 'Đang tìm gợi ý…';
  } else if (!suggestions.length) {
    status = 'Không tìm thấy điểm đến phù hợp.';
  }

  return (
    <div className={formStyles.destinationField}>
      <label htmlFor={id}>Điểm đến chính</label>
      <Popover.Root open={expanded} onOpenChange={(next) => !next && dismiss()}>
        <Popover.Anchor asChild>
          <div ref={anchor} className={formStyles.destinationInput}>
            <span className={formStyles.fieldChip} aria-hidden="true">
              <Icon name="search" size={18} />
            </span>
            <input
              id={id}
              role="combobox"
              value={value}
              disabled={disabled}
              placeholder="Bạn muốn đi đâu?"
              maxLength={200}
              autoComplete="off"
              aria-autocomplete="list"
              aria-expanded={suggestions.length > 0}
              aria-controls={suggestions.length ? listId : undefined}
              aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
              aria-describedby={`${id}-hint`}
              onChange={(event) => {
                onChange(event.target.value);
                setActiveIndex(-1);
                setOpen(true);
                if (result?.status === 'error') setResult(null);
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={onKeyDown}
            />
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            role="presentation"
            className={styles.panel}
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              const target = event.target;
              if (target instanceof Node && anchor.current?.contains(target))
                event.preventDefault();
            }}
          >
            {status ? (
              <p role="status" className={styles.status}>
                {status}
              </p>
            ) : (
              <>
                <ul id={listId} role="listbox" aria-label="Gợi ý điểm đến" className={styles.list}>
                  {suggestions.map((suggestion, index) => (
                    <li
                      key={suggestion.id}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={index === activeIndex}
                      className={styles.option}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(suggestion)}
                    >
                      <Icon name="map" size={18} />
                      <span>
                        <strong>{suggestion.name}</strong>
                        {suggestion.address && <small>{suggestion.address}</small>}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className={styles.credit}>Geoapify · © OpenStreetMap contributors</p>
              </>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <small id={`${id}-hint`} className={formStyles.gatewayDestinationHint}>
        Điểm đến chỉ dùng để xem gợi ý.
      </small>
    </div>
  );
}
