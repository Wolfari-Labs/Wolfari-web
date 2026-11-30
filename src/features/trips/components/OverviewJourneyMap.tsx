import { useState } from 'react';
import { GeoapifyMap } from '../../map/GeoapifyMap';
import { mapLocationPresentations, validCoordinates } from '../../map/trip-map';
import type { PlanViewModel } from '../../plan/model/plan';
import type { ReadResult } from '../../../shared/types/result';
import type { TripDetailViewModel } from '../model/trip-detail';
import styles from '../TripDashboard.module.css';

const overviewCenter = { latitude: 16, longitude: 108 };

export function OverviewJourneyMap({
  trip,
  plan,
}: {
  trip: TripDetailViewModel;
  plan: ReadResult<PlanViewModel> | { status: 'loading' };
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const current =
    plan.status === 'ready' &&
    plan.data.permissions.canRead &&
    plan.data.tripId === trip.id &&
    plan.data.planVersion === trip.planVersion &&
    plan.data.exportRevision === trip.exportRevision
      ? plan.data
      : null;
  const points = current
    ? mapLocationPresentations(current.selectedLocations, current.activities).flatMap(
        ({ location, markerNumber, scheduled }) => {
          const coordinates = validCoordinates(location);
          return coordinates
            ? [
                {
                  ...coordinates,
                  id: location.id,
                  name: location.name,
                  number: markerNumber,
                  selected: true,
                  scheduled,
                },
              ]
            : [];
        },
      )
    : [];
  const selected = points.find((point) => point.id === selectedId);
  let caption = selected?.name;
  if (plan.status === 'loading') caption = 'Đang tải địa điểm…';
  else if (plan.status !== 'empty' && !current) caption = 'Chưa tải được địa điểm của chuyến đi.';
  else if (!points.length) caption = 'Chưa có địa điểm được ghim.';

  return (
    <div className={styles.mapViewport}>
      {plan.status !== 'loading' && (
        <GeoapifyMap
          key={points.length ? 'places' : 'empty'}
          embedded
          scrollWheelZoom
          zoomPosition="topright"
          initialView={points[0] ?? overviewCenter}
          initialZoom={points.length ? 12 : 4}
          points={points}
          onSelect={setSelectedId}
        />
      )}
      {caption && (
        <p className={styles.mapCaption} role="status">
          {caption}
        </p>
      )}
    </div>
  );
}
