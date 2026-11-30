import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { DragDropManager, DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/react';
import type { PlanDraftActivity, PlanDraftMove } from '../model/plan-draft';
import {
  isPreviewDropNoop,
  previewDropIntent,
  previewDropIntentFromBoundary,
  previewContainerItems,
  type PreviewContainer,
  type PreviewDropIntent,
} from '../model/plan-drop-intent';
import { dayHeading } from '../model/plan-presentation';

interface DayDropIntent extends PreviewDropIntent {
  readonly day: string | null;
}

export interface PreviewDndControls {
  readonly draggingId: string | null;
  readonly intent: DayDropIntent | null;
  registerList: (day: string | null, element: HTMLElement | null) => void;
  registerDay: (day: string, element: HTMLElement | null) => void;
  onHandleKeyDown: (activityId: string, event: KeyboardEvent<HTMLButtonElement>) => void;
}

function focusHandle(id: string) {
  const handle = [...document.querySelectorAll<HTMLButtonElement>('[data-draft-handle]')].find(
    (element) => element.dataset.draftHandle === id,
  );
  handle?.focus({ preventScroll: true });
  handle?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

/** Preview interaction state only; a drag never opens an editor or calls Gateway commands. */
export function usePreviewDnd({
  activities,
  days,
  canEdit,
  plannerOpen,
  openPlanner,
  onMove,
  revealPoolItem,
}: {
  activities: readonly PlanDraftActivity[];
  days: readonly string[];
  canEdit: boolean;
  plannerOpen: boolean;
  openPlanner: () => void;
  onMove: (move: PlanDraftMove) => void;
  revealPoolItem: () => void;
}) {
  const lists = useRef(new Map<string | null, HTMLElement>());
  const dayTargets = useRef(new Map<string, HTMLElement>());
  const managerRef = useRef<DragDropManager | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    mode: 'pointer' | 'keyboard';
    intent: DayDropIntent | null;
  } | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useLayoutEffect(() => {
    if (pendingFocus.current) {
      focusHandle(pendingFocus.current);
      pendingFocus.current = null;
    }
  }, [activities, plannerOpen]);

  const finish = (id: string, intent: DayDropIntent | null, canceled = false) => {
    const changed =
      canEdit && !canceled && intent && !isPreviewDropNoop(activities, intent.day ?? '', intent);
    if (changed) {
      if (intent.day === null) revealPoolItem();
      pendingFocus.current = id;
      onMove({
        activityId: id,
        target:
          intent.day !== null
            ? { type: 'DAY', day: intent.day, index: intent.index }
            : { type: 'POOL', index: intent.index },
      });
    }
    setDrag(null);
    setAnnouncement(
      changed ? 'Đã sắp xếp. Chỉ lưu trên thiết bị này.' : 'Không thay đổi lịch trình.',
    );
    window.requestAnimationFrame(() => focusHandle(id));
  };

  // Radix Drawer listens at document capture. Cancel the drag before Escape can close it.
  useEffect(() => {
    if (!drag) return;
    const cancel = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (drag.mode === 'pointer') void managerRef.current?.actions.stop({ canceled: true, event });
      setDrag(null);
      setAnnouncement('Đã hủy kéo thả. Không thay đổi lịch trình.');
      window.requestAnimationFrame(() => focusHandle(drag.id));
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [drag]);

  const intentAt = (id: string, day: string | null, index: number): DayDropIntent | null => {
    const intent = previewDropIntent(
      activities,
      day ?? '',
      id,
      day === null ? 'POOL' : 'DAY',
      index,
    );
    return intent ? { ...intent, day } : null;
  };

  const pointerIntent = (id: string, point: { x: number; y: number }): DayDropIntent | null => {
    const hit = document.elementsFromPoint(point.x, point.y);
    for (const [day, target] of dayTargets.current) {
      if (hit.includes(target)) return intentAt(id, day, activities.length);
    }
    for (const [day, list] of lists.current) {
      if (!hit.includes(list)) continue;
      const container: PreviewContainer = day === null ? 'POOL' : 'DAY';
      const items = previewContainerItems(activities, day ?? '', container);
      const sourceIndex = items.findIndex((item) => item.id === id);
      // Geometry stays fixed while dragging. Ignore the lifted row and its placeholder.
      const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-draft-activity]')].filter(
        (row) => row.dataset.draftActivity !== id,
      );
      // A filtered list may contain only the dragged row. There is no visible
      // boundary to choose in that state, so retain its original slot instead
      // of unexpectedly appending it after hidden rows.
      if (!rows.length && sourceIndex >= 0) return intentAt(id, day, sourceIndex);
      const beforeIndex = rows.findIndex((row) => {
        const card = row.querySelector<HTMLElement>('[data-timeline-card]') ?? row;
        const rect = card.getBoundingClientRect();
        return point.y < rect.top + rect.height / 2;
      });
      const intent = previewDropIntentFromBoundary(activities, day ?? '', id, container, {
        beforeId: rows[beforeIndex]?.dataset.draftActivity ?? null,
        afterId:
          (beforeIndex < 0 ? rows.at(-1) : rows[beforeIndex - 1])?.dataset.draftActivity ?? null,
      });
      return intent ? { ...intent, day } : null;
    }
    return null;
  };

  const onDragStart = (event: DragStartEvent, manager: DragDropManager) => {
    const id = event.operation.source?.id;
    if (!canEdit || id == null) return;
    managerRef.current = manager;
    setDrag({ id: String(id), mode: 'pointer', intent: null });
  };
  const onDragMove = (event: DragMoveEvent) => {
    const id = event.operation.source?.id;
    if (id == null || !canEdit) return;
    const point = event.to ?? event.operation.position.current;
    setDrag({ id: String(id), mode: 'pointer', intent: pointerIntent(String(id), point) });
  };
  const onDragEnd = (event: DragEndEvent) => {
    const id = event.operation.source?.id;
    if (id == null) return;
    const point =
      event.nativeEvent instanceof PointerEvent
        ? { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
        : event.operation.position.current;
    finish(String(id), pointerIntent(String(id), point), event.canceled);
  };
  const onHandleKeyDown: PreviewDndControls['onHandleKeyDown'] = (id, event) => {
    if (
      !canEdit ||
      !['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape'].includes(
        event.key,
      )
    )
      return;
    const active = drag?.mode === 'keyboard' && drag.id === id ? drag : null;
    if (!active && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    const activity = activities.find((item) => item.id === id);
    if (!activity) return;
    if (!active) {
      const day = activity.scheduledDate;
      const index = previewContainerItems(
        activities,
        day ?? '',
        day === null ? 'POOL' : 'DAY',
      ).findIndex((item) => item.id === id);
      setDrag({
        id,
        mode: 'keyboard',
        intent: intentAt(id, day, index),
      });
      setAnnouncement(
        `Đang kéo ${activity.title}. Dùng mũi tên để chọn vị trí, Enter để thả, Escape để hủy.`,
      );
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      finish(id, active.intent);
      return;
    }
    if (event.key === 'Escape') {
      finish(id, null, true);
      return;
    }
    if (!active.intent) return;
    const currentDay = active.intent.day;
    const dayIndex = currentDay === null ? -1 : days.indexOf(currentDay);
    let day = currentDay;
    if (event.key === 'ArrowLeft') day = days[dayIndex - 1] ?? null;
    if (event.key === 'ArrowRight') day = days[dayIndex + 1] ?? currentDay;
    if (day === null && !plannerOpen) {
      pendingFocus.current = id;
      openPlanner();
    }
    const index =
      day !== currentDay
        ? 0
        : active.intent.index + (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0);
    const intent = intentAt(id, day, index);
    setDrag({ id, mode: 'keyboard', intent });
    setAnnouncement(
      `Vị trí ${(intent?.index ?? 0) + 1} trong ${day === null ? 'giỏ chưa xếp lịch' : dayHeading(day)}. Chưa lưu; Enter để thả.`,
    );
    if (intent) {
      const list = lists.current.get(day);
      const anchor = [...(list?.querySelectorAll<HTMLElement>('[data-draft-activity]') ?? [])].find(
        (row) => row.dataset.draftActivity === (intent.beforeId ?? intent.afterId),
      );
      (anchor ?? list)?.scrollIntoView?.({ block: 'nearest' });
    }
  };

  return {
    draggingId: drag?.id ?? null,
    intent: drag?.intent ?? null,
    announcement,
    registerList: (day: string | null, element: HTMLElement | null) => {
      if (element) lists.current.set(day, element);
      else lists.current.delete(day);
    },
    registerDay: (day: string, element: HTMLElement | null) => {
      if (element) dayTargets.current.set(day, element);
      else dayTargets.current.delete(day);
    },
    onHandleKeyDown,
    onDragStart,
    onDragMove,
    onDragEnd,
  };
}
