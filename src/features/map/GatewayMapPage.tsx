import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useRuntimeServices } from '../../app/gateway-context';
import { Button } from '../../shared/components/Button';
import { CapabilityNote } from '../../shared/components/CapabilityNote';
import { DropdownSelect } from '../../shared/components/DropdownSelect';
import { Input } from '../../shared/components/Input';
import { Select } from '../../shared/components/Select';
import { Drawer } from '../../shared/components/Drawer';
import { ActionMenu } from '../../shared/components/Ui';
import searchIcon from '../../shared/assets/figma/ce7fc.svg';
import pinIcon from '../../shared/assets/figma/8efc8.svg';
import chevronIcon from '../../shared/assets/figma/ad884.svg';
import { MapViewport } from './MapViewport';
import { ExpandableMapPanel } from './ExpandableMapPanel';
import { PlaceDetail } from './PlaceDetail';
import { PlacePhoto } from './PlacePhoto';
import { useWriteScope } from '../../shared/lib/use-write-scope';
import { commandFailure } from '../../shared/lib/command-failure';
import { TripPlanBoundary } from '../plan/components/TripPlanBoundary';
import { useTripPlanSnapshot } from '../plan/hooks/use-trip-plan-snapshot';
import { activityPlanDay, planDays } from '../plan/model/plan-presentation';
import { globalPositionFor } from '../plan/model/plan-placement';
import { TripHero } from '../trips/components/TripHero';
import { GeoapifyMap, type MapCenter, type MapViewportChange } from './GeoapifyMap';
import {
  mapLocationPresentations,
  normalizedPlaceText,
  validCoordinates,
  placeStatus,
  type LocationScheduleFilter,
} from './trip-map';
import {
  PreparationActions,
  PreparationStatus,
  usePreparationCommands,
} from '../plan/components/PreparationActions';
import { RecommendationPanel } from '../plan/components/RecommendationPanel';
import { dayMapLocations, routeSummary } from '../plan/components/PlanDayMap';
import { usePlaceRoute } from './use-place-route';
import { RouteAttribution, routeModeLabels } from './RouteAttribution';
import {
  activityTypeLabel,
  centerProvinceCode,
  EXPLORE_LIMIT,
  otherProvinceName,
  EXPLORE_MIN_ZOOM,
  exploreCacheKey,
  LruCache,
  placeDataCredit,
  placeDataset,
  placeActivityType,
  placeSearchParams,
  placeImage,
  resultProvenance,
  savedPlaceActivityType,
  savedProvenance,
  validPlaceIntent,
  type DiscoveredPlace,
  type PlaceIntent,
  type PlacesFound,
  type RouteMode,
  type PlaceImage,
} from './places';
import { PlaceSourceBadges } from './PlaceSourceBadges';
import type { MapLocationPresentation } from './trip-map';
import styles from './TripMapPage.module.css';

const zoomInNotice = 'Phóng to để xem địa điểm';
const MIN_LIVE_SEARCH_LENGTH = 2;
const LIVE_SEARCH_DELAY_MS = 350;
const unresolvedWriteNotice =
  'Chưa xác định kết quả. Bấm thử lại cùng thao tác để tránh gửi trùng.';
// The backend permits one Geoapify request every 500 ms across Places and Geocoding.
const GEOCODE_FALLBACK_DELAY_MS = 500;

const providerSearchNotices = new Map([
  ['PROVIDER_NOT_CONFIGURED', 'Nguồn địa điểm chưa khả dụng vì máy chủ chưa cấu hình Geoapify.'],
  ['PROVIDER_AUTH_FAILED', 'Geoapify từ chối yêu cầu tìm kiếm. Hãy thử lại sau.'],
  ['PROVIDER_RATE_LIMITED', 'Nguồn địa điểm đang giới hạn lượt tìm kiếm. Hãy thử lại sau.'],
]);

/** Explore (bbox) state shown under the group chips. */
type ExploreStatus = 'idle' | 'zoom' | 'ready' | 'truncated' | 'error' | 'unsupported';

export function GatewayMapPage() {
  const { tripId = '' } = useParams();
  const snapshot = useTripPlanSnapshot(tripId, 'success');
  if (snapshot.state.status !== 'ready')
    return (
      <section className={styles.page} data-flow="gateway-map-read">
        <TripPlanBoundary state={snapshot.state} onRetry={snapshot.retry}>
          {null}
        </TripPlanBoundary>
      </section>
    );
  return (
    <TripPlanBoundary state={snapshot.state} onRetry={snapshot.retry}>
      {snapshot.state.status === 'ready' && (
        <MapWorkspace
          key={`${tripId}:${snapshot.state.trip.currentMembership.userId}`}
          snapshot={snapshot}
          data={snapshot.state}
        />
      )}
    </TripPlanBoundary>
  );
}
function MapWorkspace({
  snapshot,
  data,
}: {
  snapshot: ReturnType<typeof useTripPlanSnapshot>;
  data: Extract<ReturnType<typeof useTripPlanSnapshot>['state'], { status: 'ready' }>;
}) {
  const preparation = usePreparationCommands({ ...data, refresh: snapshot.retry });
  const repo = useRuntimeServices()?.places;
  const tripId = data?.trip.id ?? '';
  const actor = data?.trip.currentMembership.userId ?? '';
  const signal = useWriteScope(`${tripId}:${actor}`);
  const [query, setQuery] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [placeCardOpen, setPlaceCardOpen] = useState(true);
  const [selectedMapPosition, setSelectedMapPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [manualOpen, setManualOpen] = useState(false);
  const [draftPin, setDraftPin] = useState<MapCenter | null>(null);
  // W14: start from the Trip's first saved place (in itinerary order); Đà Nẵng otherwise.
  const [center, setCenter] = useState<MapCenter>(() => {
    const plan = data?.plan;
    if (!plan) return { latitude: 16.0544, longitude: 108.2022 };
    const order = [...plan.activities]
      .sort((a, b) => a.position - b.position)
      .map((activity) => activity.selectedLocationId);
    const first = [...plan.selectedLocations]
      .map((location) => ({ location, index: order.indexOf(location.id) }))
      .sort(
        (a, b) =>
          (a.index < 0 ? Number.MAX_SAFE_INTEGER : a.index) -
          (b.index < 0 ? Number.MAX_SAFE_INTEGER : b.index),
      )
      .map(({ location }) => validCoordinates(location))
      .find(Boolean);
    return first ?? { latitude: 16.0544, longitude: 108.2022 };
  });
  const [initialView] = useState(center);
  /** W14: last known province of the map centre (sticky across keyword searches). */
  const [centerProvince, setCenterProvince] = useState<string | null>(null);
  const [focus, setFocus] = useState<MapCenter>();
  const [results, setResults] = useState<DiscoveredPlace[]>([]),
    [selected, setSelected] = useState<string | null>(data?.plan.selectedLocations[0]?.id ?? null);
  const [filter, setFilter] = useState<LocationScheduleFilter>('ALL'),
    [busy, setBusy] = useState(false),
    [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState({
    name: '',
    address: '',
    latitude: '16.0544',
    longitude: '108.2022',
  });
  const [day, setDay] = useState<string | null>(null);
  const [routeMode, setRouteMode] = useState<RouteMode>('DRIVING');
  const [savedImages, setSavedImages] = useState<Record<string, PlaceImage | null>>({});
  const journalKey = `wolfari:map-command:${actor}:${tripId}`;
  const [journal] = useState(() => {
    try {
      const parsed: unknown = JSON.parse(window.sessionStorage.getItem(journalKey) ?? 'null');
      return {
        pending: validPlaceIntent(parsed, tripId) ? parsed : null,
        blocked: parsed !== null && !validPlaceIntent(parsed, tripId),
      };
    } catch {
      return { pending: null, blocked: true };
    }
  });
  const [pending, setPending] = useState<PlaceIntent | null>(journal.pending);
  const [storageBlocked, setStorageBlocked] = useState(journal.blocked);
  // POI-OVERTURE W12: explore the visible frame when there is no keyword.
  const [viewport, setViewport] = useState<MapViewportChange | null>(null);
  /** Tracks whether results came from frame exploration or the search form. */
  const [resultMode, setResultMode] = useState<'none' | 'query' | 'bbox'>('none');
  const [exploreStatus, setExploreStatus] = useState<ExploreStatus>('idle');
  const [dataRelease, setDataRelease] = useState<string | null>(null);
  const exploreCache = useRef(new LruCache<PlacesFound>(30));
  const exploreController = useRef<AbortController | null>(null);
  const exploreUnsupported = useRef(false);
  // `signal` is a new function each render; the effect reads it through a ref.
  const scopeSignal = useRef(signal);
  scopeSignal.current = signal;
  const exploring = !query.trim();
  useEffect(() => {
    if (!repo || !viewport || !exploring || exploreUnsupported.current) return;
    const showFound = (found: PlacesFound) => {
      const middle = {
        latitude: (viewport.bounds.south + viewport.bounds.north) / 2,
        longitude: (viewport.bounds.west + viewport.bounds.east) / 2,
      };
      const province = centerProvinceCode(found.items, middle);
      if (province) setCenterProvince(province);
      setResults(found.items);
      setResultMode('bbox');
      setDataRelease(found.source.dataRelease ?? null);
      setExploreStatus(found.source.bboxTruncated ? 'truncated' : 'ready');
    };
    const clear = (status: ExploreStatus) => {
      setResults([]);
      setResultMode('bbox');
      setExploreStatus(status);
    };
    const timer = window.setTimeout(() => {
      exploreController.current?.abort();
      if (viewport.zoom < EXPLORE_MIN_ZOOM) return clear('zoom');
      const key = exploreCacheKey(viewport.bounds, null);
      const cached = exploreCache.current.get(key);
      if (cached) return showFound(cached);
      const controller = new AbortController();
      exploreController.current = controller;
      // A newer frame aborts this request; logout/account change aborts the whole scope.
      const current = AbortSignal.any([scopeSignal.current(), controller.signal]);
      repo
        .explore(
          tripId,
          placeSearchParams({
            mode: 'bbox',
            bounds: viewport.bounds,
            group: null,
            limit: EXPLORE_LIMIT,
          }),
          current,
        )
        .then((outcome) => {
          if (current.aborted) return;
          if (outcome.kind === 'too-large') return clear('zoom');
          if (outcome.kind === 'unsupported') {
            // A backend without bbox support: keep the previous keyword-only behaviour.
            exploreUnsupported.current = true;
            return setExploreStatus('unsupported');
          }
          const found = { items: outcome.items, source: outcome.source };
          exploreCache.current.set(key, found);
          showFound(found);
        })
        .catch(() => {
          if (!current.aborted) setExploreStatus('error');
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [repo, viewport, exploring, tripId]);
  useEffect(() => () => exploreController.current?.abort(), []);
  const writing = useRef(false);
  const searchTimer = useRef<number | undefined>(undefined);
  const searchController = useRef<AbortController | null>(null);
  const cancelKeywordSearch = useCallback(() => {
    window.clearTimeout(searchTimer.current);
    searchTimer.current = undefined;
    searchController.current?.abort();
    searchController.current = null;
  }, []);
  useEffect(() => cancelKeywordSearch, [cancelKeywordSearch]);
  const currentPlan = data?.plan;
  const all = useMemo(() => {
    if (!currentPlan) return [];
    const activities = [...currentPlan.activities].sort((a, b) => a.position - b.position);
    const ordered = [
      ...new Set(activities.map((a) => a.selectedLocationId).filter((id): id is string => !!id)),
    ];
    const locations = [...currentPlan.selectedLocations].sort((a, b) => {
      const ai = ordered.indexOf(a.id),
        bi = ordered.indexOf(b.id);
      return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
    });
    return mapLocationPresentations(locations, activities);
  }, [currentPlan]);
  const candidates = results.filter(
    (p) =>
      !all.some(
        (item) =>
          item.location.providerPlaceId === p.id &&
          item.location.provider?.toUpperCase() === p.provider,
      ),
  );
  const resultFor = (item: MapLocationPresentation) =>
    item.selected ? null : (results.find((p) => `result:${p.id}` === item.location.id) ?? null);
  /** Current search result for a row, saved or not (same provider + provider id). */
  const resultOf = (item: MapLocationPresentation) =>
    item.location.source === 'MANUAL'
      ? null
      : (results.find(
          (p) =>
            p.id === item.location.providerPlaceId &&
            p.provider === item.location.provider?.toUpperCase(),
        ) ?? null);
  const provenanceOf = (item: MapLocationPresentation) => {
    const result = resultOf(item);
    return result ? resultProvenance(result) : savedProvenance(item.location);
  };
  const imageOf = (item: MapLocationPresentation) => {
    const result = resultOf(item);
    if (result) return result.heroImage ?? null;
    if (Object.hasOwn(savedImages, item.location.id)) return savedImages[item.location.id] ?? null;
    return placeImage(item.location.metadata.hero_image);
  };
  const allItems = [
    ...all,
    ...candidates.map((p, index) => ({
      ...mapLocationPresentations(
        [
          {
            id: `result:${p.id}`,
            tripId,
            name: p.name,
            address: p.address,
            latitude: String(p.latitude),
            longitude: String(p.longitude),
            provider: p.provider,
            providerPlaceId: p.id,
            source: 'PROVIDER' as const,
            openingHours: null,
            fetchedAt: null,
            metadata: {},
            planVersion: currentPlan?.planVersion ?? 0,
          },
        ],
        [],
        false,
      )[0]!,
      markerNumber: all.length + index + 1,
    })),
  ];
  const filteredItems = allItems.filter((item) => {
    if (filter === 'SELECTED' && !item.selected) return false;
    if (filter === 'SCHEDULED' && !item.scheduled) return false;
    if (filter === 'UNSCHEDULED' && (!item.selected || item.scheduled)) return false;
    if (
      day &&
      item.scheduled &&
      !item.activities.some(
        (a) =>
          a.scheduledDate === day ||
          (a.startsAt &&
            new Date(a.startsAt).toLocaleDateString('en-CA', {
              timeZone: data?.trip.timezone ?? 'UTC',
            }) === day),
      )
    )
      return false;
    return true;
  });
  const normalizedQuery = normalizedPlaceText(query);
  const visibleItems = filteredItems.filter(
    (item) =>
      !item.selected ||
      normalizedPlaceText(`${item.location.name} ${item.location.address ?? ''}`).includes(
        normalizedQuery,
      ) ||
      Boolean(resultOf(item)),
  );
  // Keyword results stay in the list until the user picks one. Keep existing trip pins in view.
  const mapItems = exploring
    ? visibleItems
    : filteredItems.filter((item) => item.selected || item.location.id === selected);
  const autoPickOff = !exploring || resultMode === 'bbox';
  const effectiveSelectedId = mapItems.some((item) => item.location.id === selected)
    ? selected
    : autoPickOff
      ? null
      : (mapItems[0]?.location.id ?? null);
  const selectedItem = mapItems.find((item) => item.location.id === effectiveSelectedId) ?? null;
  const savedDescription = selectedItem?.location.metadata.description;
  const selectedDescription = selectedItem
    ? (resultOf(selectedItem)?.description ??
      (typeof savedDescription === 'string' ? savedDescription.trim() : null))
    : null;
  const imageLocation = selectedItem?.selected ? selectedItem.location : null;
  const imageLocationId = imageLocation?.id;
  const imageLocationName = imageLocation?.name;
  const imageProviderId =
    imageLocation?.provider?.toUpperCase() === 'WOLFARI' ? imageLocation.providerPlaceId : null;
  const imageCenter = imageLocation ? validCoordinates(imageLocation) : null;
  const imageLatitude = imageCenter?.latitude;
  const imageLongitude = imageCenter?.longitude;
  const imageResolved =
    !!selectedItem &&
    (resultOf(selectedItem) !== null ||
      Object.hasOwn(savedImages, selectedItem.location.id) ||
      !!imageOf(selectedItem));
  const photoVisible = detailOpen || (placeCardOpen && !draftPin);
  useEffect(() => {
    if (
      !repo ||
      !photoVisible ||
      !imageLocationId ||
      !imageLocationName ||
      imageResolved ||
      !imageProviderId ||
      imageLatitude === undefined ||
      imageLongitude === undefined
    )
      return;
    const controller = new AbortController();
    const current = AbortSignal.any([scopeSignal.current(), controller.signal]);
    // Saved locations retain the signed identity, while photos are refreshed from the catalogue.
    repo
      .search(
        tripId,
        placeSearchParams({
          mode: 'query',
          query: imageLocationName,
          center: { latitude: imageLatitude, longitude: imageLongitude },
          group: null,
          geocode: false,
        }),
        current,
      )
      .then((found) => {
        if (current.aborted) return;
        const matching = found.items.find(
          (place) => place.provider === 'WOLFARI' && place.id === imageProviderId,
        );
        if (!matching) return;
        setSavedImages((images) => ({
          ...images,
          [imageLocationId]: matching.heroImage ?? null,
        }));
      })
      .catch(() => {
        // Leave failed lookups uncached so returning to this place can retry the API.
      });
    return () => controller.abort();
  }, [
    repo,
    photoVisible,
    imageLocationId,
    imageLocationName,
    imageResolved,
    imageProviderId,
    imageLatitude,
    imageLongitude,
    tripId,
  ]);
  /** The saved Plan location behind the selected row (search results have none). */
  const savedLocation = selectedItem?.selected
    ? (currentPlan?.selectedLocations.find((v) => v.id === selectedItem.location.id) ?? null)
    : null;
  const selectedCount = all.length;
  const scheduledCount = all.filter((item) => item.scheduled).length;
  const unscheduledCount = selectedCount - scheduledCount;
  const points = mapItems.flatMap((item) => {
    const c = validCoordinates(item.location);
    const result = resultFor(item);
    return c
      ? [
          {
            ...c,
            id: item.location.id,
            name: item.location.name,
            ...(item.selected ? { number: item.markerNumber } : {}),
            selected: item.selected,
            scheduled: item.scheduled,
            // Curated Wolfari pins, saved places and the place the user picked stay single (W12).
            clusterable:
              !!result && placeDataset(result) !== 'golden' && item.location.id !== selected,
            overture: provenanceOf(item).dataset === 'overture',
          },
        ]
      : [];
  });
  const routeStops =
    data && day
      ? dayMapLocations(data.plan, day, data.trip.timezone).flatMap((location) => {
          const point = validCoordinates(location);
          return point ? [point] : [];
        })
      : [];
  const dayRoute = usePlaceRoute(routeStops, routeMode);
  const mapRoute =
    routeStops.length < 2
      ? null
      : dayRoute.data
        ? { coordinates: dayRoute.data.geometry, estimated: false }
        : { coordinates: routeStops, estimated: true };
  const dataCredit = placeDataCredit(results, dataRelease);
  const discardDraftPin = () => {
    setDraftPin(null);
    setManual((fields) => ({ ...fields, name: '', address: '' }));
  };
  const chooseLocation = (id: string, open = false) => {
    if (draftPin) discardDraftPin();
    setSelected(id);
    setPlaceCardOpen(true);
    if (open) setDetailOpen(true);
  };
  const canEdit =
    data.plan.permissions.canEdit &&
    !preparation.locked &&
    !busy &&
    !pending &&
    !storageBlocked &&
    !snapshot.refreshing &&
    !snapshot.refreshFailed;
  const canAddLocation = canEdit && selectedCount < 50;
  const previewPin = (point: MapCenter) => {
    setDraftPin(point);
    setManual((fields) => ({
      ...fields,
      latitude: point.latitude.toFixed(6),
      longitude: point.longitude.toFixed(6),
    }));
  };
  const closeSavedPin = () => {
    setManualOpen(false);
    discardDraftPin();
    setNotice('');
  };
  const days = planDays(data.trip.startAt, data.trip.endAt, data.trip.timezone);
  const search = async (term: string) => {
    window.clearTimeout(searchTimer.current);
    searchTimer.current = undefined;
    if (!repo || searchController.current) return;
    exploreController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    const current = AbortSignal.any([signal(), controller.signal]);
    setSearching(true);
    setNotice('');
    try {
      const params = (geocode: boolean) =>
        placeSearchParams({ mode: 'query', query: term, center, group: null, geocode });
      // Place mode serves the Wolfari catalogue first (geocode mode bypasses it); fall back to
      // Geoapify geocoding only when nothing matched, so address lookups keep working.
      let found = await repo.search(tripId, params(false), current);
      if (
        term.length >= MIN_LIVE_SEARCH_LENGTH &&
        !found.items.length &&
        found.source.status !== 'ERROR' &&
        !current.aborted
      ) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, GEOCODE_FALLBACK_DELAY_MS));
        if (current.aborted) return;
        found = await repo.search(tripId, params(true), current);
      }
      if (current.aborted) return;
      const province = centerProvinceCode(found.items, center);
      if (province) setCenterProvince(province);
      setResults(found.items);
      setResultMode('query');
      setDataRelease(found.source.dataRelease ?? null);
      setNotice(
        found.source.status === 'ERROR'
          ? (found.source.warnings
              .map((warning) => providerSearchNotices.get(warning))
              .find(Boolean) ?? 'Nguồn địa điểm chưa khả dụng. Hãy thử lại hoặc đặt pin thủ công.')
          : found.items.length
            ? ''
            : 'Không có địa điểm phù hợp. Thử từ khóa khác hoặc đặt pin bằng biểu tượng ghim.',
      );
      if (!term) {
        const first = found.items[0];
        setSelected(first ? `result:${first.id}` : null);
        if (first) setFocus({ latitude: first.latitude, longitude: first.longitude });
      }
    } catch {
      if (!current.aborted) setNotice('Không tải được địa điểm. Danh sách đã lưu vẫn được giữ.');
    } finally {
      if (searchController.current === controller) {
        searchController.current = null;
        if (!current.aborted) setSearching(false);
      }
    }
  };
  const changeQuery = (value: string) => {
    setQuery(value);
    const term = value.trim();
    if (term === query.trim()) return;
    cancelKeywordSearch();
    exploreController.current?.abort();
    setResults([]);
    setSelected(null);
    setDetailOpen(false);
    setNotice('');
    setFocus(undefined);
    setDataRelease(null);
    setResultMode(viewport ? 'bbox' : 'none');
    setExploreStatus('idle');
    const shouldSearch = Boolean(repo) && term.length >= MIN_LIVE_SEARCH_LENGTH;
    setSearching(shouldSearch);
    if (shouldSearch) {
      if (draftPin) discardDraftPin();
      searchTimer.current = window.setTimeout(() => void search(term), LIVE_SEARCH_DELAY_MS);
    }
  };
  /** Returns the confirmed receipt, or null when nothing was confirmed. */
  const execute = async (intent: PlaceIntent): Promise<Record<string, unknown> | null> => {
    if (!repo || writing.current || storageBlocked || !data.plan.permissions.canEdit) return null;
    const current = signal();
    writing.current = true;
    setBusy(true);
    setNotice('');
    try {
      try {
        window.sessionStorage.setItem(journalKey, JSON.stringify(intent));
      } catch {
        setStorageBlocked(true);
        return null;
      }
      setPending(intent);
      const result = await repo.command(intent, current);
      if (current.aborted) return null;
      try {
        window.sessionStorage.removeItem(journalKey);
        setPending(null);
      } catch {
        setStorageBlocked(true);
        return null;
      }
      if (intent.method === 'DELETE') {
        const removed = all.find(
          (item) =>
            intent.path === `/api/v1/trips/${tripId}/selected-locations/${item.location.id}`,
        );
        if (removed) {
          const candidate = resultOf(removed);
          setSelected((id) =>
            id === removed.location.id ? (candidate ? `result:${candidate.id}` : null) : id,
          );
        }
      } else if (typeof result.location_id === 'string') {
        setSelected(result.location_id);
      }
      setManualOpen(false);
      await snapshot.retry();
      return result;
    } catch (error) {
      if (current.aborted) return null;
      const failure = commandFailure(error);
      if (!failure.uncertain) {
        try {
          window.sessionStorage.removeItem(journalKey);
          setPending(null);
        } catch {
          setStorageBlocked(true);
        }
      }
      setNotice(
        failure.uncertain
          ? unresolvedWriteNotice
          : failure.conflict
            ? 'Dữ liệu đã thay đổi hoặc địa điểm đang được sử dụng. Tải lại, bỏ liên kết trước khi xóa.'
            : 'Không lưu được. Kiểm tra quyền, dữ liệu và cấu hình provider.',
      );
      return null;
    } finally {
      writing.current = false;
      if (!current.aborted) setBusy(false);
    }
  };
  const command = (method: PlaceIntent['method'], suffix: string, body: Record<string, unknown>) =>
    void execute({
      method,
      path: `/api/v1/trips/${tripId}/${suffix}`,
      body: { ...body, expected_plan_version: data.plan.planVersion },
      key: crypto.randomUUID(),
    });
  const togglePlace = (item: (typeof allItems)[number]) => {
    if (!canEdit || item.activities.length || (!item.selected && !canAddLocation)) return;
    if (item.selected) command('DELETE', `selected-locations/${item.location.id}`, {});
    else {
      const place = results.find((p) => p.id === item.location.providerPlaceId);
      if (place) command('POST', 'selected-locations', { selection_token: place.token });
    }
  };
  const dayLabel = (value: string) =>
    `Ngày ${days.indexOf(value) + 1} · ${value.slice(8)}/${value.slice(5, 7)}`;
  /**
   * Contract 4.3: save the signed place (skipped when already saved), then create the
   * activity at the end of that day. Each step is one journaled, idempotent command.
   */
  const addToDay = async (item: MapLocationPresentation, target: string) => {
    if (!canEdit || (!item.selected && !canAddLocation) || !days.includes(target)) return;
    const place = resultFor(item);
    let locationId = item.selected ? item.location.id : null;
    let version = data.plan.planVersion;
    if (!locationId) {
      if (!place) return;
      const saved = await execute({
        method: 'POST',
        path: `/api/v1/trips/${tripId}/selected-locations`,
        body: { selection_token: place.token, expected_plan_version: version },
        key: crypto.randomUUID(),
      });
      if (!saved) return;
      const receipt = saved.version as { plan_version?: unknown } | undefined;
      const savedVersion = saved.plan_version ?? receipt?.plan_version;
      if (
        typeof saved.location_id !== 'string' ||
        !Number.isInteger(savedVersion) ||
        Number(savedVersion) < 1
      ) {
        setNotice(
          `Chưa xác nhận được phiên bản lịch trình. Chọn “${place.name}” trong danh sách đã lưu rồi thêm vào ngày lần nữa.`,
        );
        return;
      }
      locationId = saved.location_id;
      version = Number(savedVersion);
    }
    const ordered = [...data.plan.activities].sort(
      (a, b) => a.position - b.position || a.id.localeCompare(b.id),
    );
    const dayOf = (activity: (typeof ordered)[number]) => {
      const value = activityPlanDay(activity, data.trip.timezone);
      return value === 'POOL' ? null : value;
    };
    const position = globalPositionFor({
      orderedActivities: ordered,
      dayOf,
      targetDay: target,
      targetIndex: ordered.filter((activity) => dayOf(activity) === target).length,
    });
    await execute({
      method: 'POST',
      path: `/api/v1/trips/${tripId}/activities`,
      body: {
        expected_plan_version: version,
        title: item.location.name.slice(0, 255),
        activity_type: place
          ? placeActivityType(place)
          : savedPlaceActivityType(resultOf(item), item.location.metadata),
        selected_location_id: locationId,
        scheduled_date: target,
        position,
      },
      key: crypto.randomUUID(),
    });
  };
  const addToDayMenu = (item: MapLocationPresentation | null) =>
    item && data.plan.permissions.canEdit && (item.selected || resultFor(item)) ? (
      <ActionMenu
        triggerText="Thêm vào ngày…"
        label="Thêm vào ngày…"
        disabled={!canEdit || (!item.selected && !canAddLocation)}
        items={days.map((value) => ({
          label: dayLabel(value),
          action: () => void addToDay(item, value),
          disabled: !canEdit || (!item.selected && !canAddLocation),
        }))}
      />
    ) : null;
  const recoverableIntent = busy || storageBlocked ? null : pending;
  const localMessage = storageBlocked
    ? 'Không thể xác minh nhật ký thao tác. Đã khóa ghi để tránh gửi trùng.'
    : snapshot.refreshFailed
      ? 'Chưa tải được bản mới.'
      : recoverableIntent
        ? unresolvedWriteNotice
        : notice;
  return (
    <section
      className={styles.page}
      data-flow="gateway-map-read"
      data-detail-open={detailOpen || undefined}
      data-node-id="20:386"
    >
      <TripPlanBoundary state={snapshot.state} onRetry={snapshot.retry}>
        {data && (
          <>
            <div className={styles.mapContent}>
              <div className={styles.hero}>
                <TripHero trip={data.trip} compact variant="landscape" />
              </div>
              <div className={styles.workspace} data-region="map-workspace">
                <section
                  className={styles.placePanel}
                  aria-label="Địa điểm đã lưu"
                  aria-busy={busy || preparation.pending || undefined}
                  data-region="place-panel"
                >
                  <header className={styles.panelHeader}>
                    <h2>Tìm kiếm &amp; chọn địa điểm</h2>
                  </header>
                  {localMessage && (
                    <div className={styles.localNotice} role="status">
                      {localMessage}
                      {snapshot.refreshFailed && (
                        <Button onClick={() => void snapshot.retry()}>Tải lại</Button>
                      )}
                      {recoverableIntent && (
                        <Button onClick={() => void execute(recoverableIntent)}>
                          Thử lại cùng thao tác
                        </Button>
                      )}
                    </div>
                  )}
                  <PreparationStatus
                    trip={data.trip}
                    plan={data.plan}
                    refresh={snapshot.retry}
                    hideSuccess
                    hidePending
                  />
                  <form
                    className={styles.searchBox}
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (draftPin) discardDraftPin();
                      void search(query.trim());
                    }}
                  >
                    <span className={styles.visuallyHidden}>Tìm địa điểm</span>
                    <button
                      type="submit"
                      aria-label="Tìm kiếm"
                      disabled={!repo}
                      style={{ border: 0, background: 'none', padding: 0, display: 'flex' }}
                    >
                      <img src={searchIcon} width="18" height="18" alt="" />
                    </button>
                    <input
                      type="search"
                      aria-label="Tìm địa điểm"
                      maxLength={200}
                      value={query}
                      onChange={(event) => changeQuery(event.target.value)}
                      placeholder="Tìm địa điểm, quán ăn…"
                    />
                    <button
                      type="button"
                      aria-label="Đặt pin thủ công"
                      disabled={!canAddLocation}
                      onClick={() => setManualOpen(true)}
                      style={{ border: 0, background: 'none', padding: 0, display: 'flex' }}
                    >
                      <img src={pinIcon} width="16" height="16" alt="" />
                    </button>
                  </form>
                  <div className={styles.desktopFilters} role="group" aria-label="Lọc địa điểm">
                    <button
                      className={styles.filterAll}
                      type="button"
                      aria-pressed={filter === 'ALL'}
                      onClick={() => setFilter('ALL')}
                    >
                      Tất cả
                    </button>
                    <button
                      className={styles.filterSelected}
                      type="button"
                      aria-pressed={filter === 'SELECTED'}
                      onClick={() => setFilter('SELECTED')}
                    >
                      Đã chọn ({selectedCount})
                    </button>
                    <button
                      className={styles.filterScheduled}
                      type="button"
                      aria-pressed={filter === 'SCHEDULED'}
                      onClick={() => setFilter('SCHEDULED')}
                    >
                      Trong lịch ({scheduledCount})
                    </button>
                    <button
                      className={styles.filterUnscheduled}
                      type="button"
                      aria-pressed={filter === 'UNSCHEDULED'}
                      onClick={() => setFilter('UNSCHEDULED')}
                    >
                      Chưa xếp ({unscheduledCount})
                    </button>
                  </div>
                  <div className={styles.mobileFilters}>
                    <button
                      className={styles.filterSelected}
                      type="button"
                      aria-pressed={filter === 'SELECTED'}
                      onClick={() => setFilter(filter === 'SELECTED' ? 'ALL' : 'SELECTED')}
                    >
                      Đã chọn · {selectedCount}
                    </button>
                    <button
                      className={styles.filterScheduled}
                      type="button"
                      aria-pressed={filter === 'SCHEDULED'}
                      onClick={() => setFilter(filter === 'SCHEDULED' ? 'ALL' : 'SCHEDULED')}
                    >
                      Trong lịch · {scheduledCount}
                    </button>
                    <div className={styles.filterSelect} data-filter={filter}>
                      <Select
                        label="Sắp xếp lịch"
                        labelHidden
                        value={filter}
                        onChange={(event) =>
                          setFilter(event.target.value as LocationScheduleFilter)
                        }
                      >
                        <option value="ALL">Bộ lọc</option>
                        <option value="SELECTED">Đã chọn</option>
                        <option value="SCHEDULED">Trong lịch trình</option>
                        <option value="UNSCHEDULED">Chưa xếp lịch</option>
                      </Select>
                    </div>
                  </div>
                  {exploring &&
                    (exploreStatus === 'zoom' ||
                      exploreStatus === 'truncated' ||
                      exploreStatus === 'error') && (
                      <div
                        className={styles.searchState}
                        role="status"
                        data-explore={exploreStatus}
                      >
                        {exploreStatus === 'zoom'
                          ? zoomInNotice
                          : exploreStatus === 'truncated'
                            ? `Đang hiển thị ${EXPLORE_LIMIT} điểm nổi bật, phóng to để xem thêm`
                            : 'Không tải được địa điểm trong khung bản đồ. Danh sách đã lưu vẫn được giữ.'}
                      </div>
                    )}
                  {searching && (
                    <div className={styles.searchState} role="status">
                      Đang tìm địa điểm...
                    </div>
                  )}
                  {visibleItems.length ? (
                    <ul className={styles.placeList} data-region="place-list">
                      {visibleItems.map((item) => {
                        const focused = item.location.id === effectiveSelectedId;
                        const status = placeStatus(item);
                        const locked =
                          item.activities.length > 0 ||
                          !canEdit ||
                          (!item.selected && !canAddLocation);
                        const provenance = provenanceOf(item);
                        const rowResult = resultOf(item);
                        const otherProvince = rowResult
                          ? otherProvinceName(rowResult, centerProvince)
                          : null;
                        return (
                          <li key={item.location.id}>
                            <div
                              className={`${styles.placeRow} ${focused ? styles.placeRowActive : ''}`}
                            >
                              <button
                                type="button"
                                className={styles.placeMainButton}
                                aria-pressed={focused}
                                onClick={() => chooseLocation(item.location.id, true)}
                              >
                                {item.selected ? (
                                  <span
                                    className={`${styles.pinBadge} ${status === 'IN_SCHEDULE' ? styles.pinScheduled : styles.pinUnscheduled}`}
                                  >
                                    {item.markerNumber}
                                  </span>
                                ) : (
                                  <span className={styles.unselectedDot} aria-hidden="true" />
                                )}
                                <PlacePhoto
                                  image={imageOf(item)}
                                  name={item.location.name}
                                  compact
                                />
                                <span className={styles.placeCopy}>
                                  <strong>{item.location.name}</strong>
                                  <span className={styles.placeMetaLine}>
                                    <span
                                      className={`${styles.statusChip} ${status === 'IN_SCHEDULE' ? styles.statusScheduled : status === 'SELECTED_UNSCHEDULED' ? styles.statusUnscheduled : styles.statusUnselected}`}
                                    >
                                      {status === 'IN_SCHEDULE'
                                        ? 'Trong lịch'
                                        : status === 'SELECTED_UNSCHEDULED'
                                          ? 'Đã chọn · Chưa xếp'
                                          : 'Chưa chọn'}
                                    </span>
                                    <small>
                                      {item.activities[0]
                                        ? activityTypeLabel(item.activities[0].activityType)
                                        : (provenance.categoryLabel ?? 'Tham quan')}{' '}
                                      · {item.location.address?.trim() || 'Chưa có địa chỉ'}
                                      {otherProvince && (
                                        <span data-province="other"> · {otherProvince}</span>
                                      )}
                                    </small>
                                  </span>
                                  {/* Only curated Wolfari pins carry the per-row review flag (W10). */}
                                  <PlaceSourceBadges
                                    dataset={provenance.dataset}
                                    coordVerified={provenance.coordVerified}
                                    showSource={provenance.dataset !== 'golden'}
                                  />
                                </span>
                                <img
                                  className={styles.rowChevron}
                                  src={chevronIcon}
                                  width="22"
                                  height="22"
                                  alt=""
                                />
                              </button>
                              <label className={styles.checkboxTarget}>
                                <input
                                  className={`${styles.placeCheckbox} ${status === 'SELECTED_UNSCHEDULED' ? styles.placeCheckboxUnscheduled : ''}`}
                                  type="checkbox"
                                  checked={item.selected}
                                  disabled={locked}
                                  onChange={() => togglePlace(item)}
                                  aria-label={`${item.selected ? 'Bỏ chọn' : 'Chọn'} ${item.location.name}`}
                                />
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : exploring && exploreStatus === 'zoom' ? null : (
                    // The "zoom in" status line already explains the empty list.
                    <div className={styles.empty} role="status">
                      <strong>Không có địa điểm phù hợp</strong>
                      <p>Thử từ khóa, ngày hoặc bộ lọc khác.</p>
                    </div>
                  )}
                  {dataCredit && <p className={styles.dataCredit}>{dataCredit}</p>}
                </section>
                <ExpandableMapPanel>
                  <div className={styles.mapToolbar}>
                    <div className={styles.routeSelector}>
                      <span id="map-panel-title" className={styles.visuallyHidden}>
                        Bản đồ hành trình
                      </span>
                      <DropdownSelect
                        label="Ngày"
                        labelHidden
                        compact
                        value={day ?? 'ALL'}
                        onValueChange={(value) => setDay(value === 'ALL' ? null : value)}
                        options={[
                          { value: 'ALL', label: 'Hiển thị lịch trình' },
                          ...days.map((value, index) => ({ value, label: `Ngày ${index + 1}` })),
                        ]}
                      />
                    </div>
                    {routeStops.length >= 2 && (
                      <div className={styles.routeModeSelector}>
                        <Select
                          label="Cách di chuyển"
                          labelHidden
                          value={routeMode}
                          onChange={(event) => setRouteMode(event.target.value as RouteMode)}
                        >
                          {Object.entries(routeModeLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>
                  {routeStops.length >= 2 && (
                    <div className={styles.routeDetails}>
                      <p>
                        {dayRoute.data
                          ? routeSummary(dayRoute.data, routeMode)
                          : dayRoute.loading
                            ? 'Đang tính đường đi… (tạm nối thẳng)'
                            : 'Đường chim bay — chưa kiểm tra di chuyển'}
                      </p>
                      <RouteAttribution route={dayRoute.data} />
                    </div>
                  )}
                  <MapViewport
                    items={mapItems}
                    selectedLocationId={effectiveSelectedId}
                    selectedScreenPosition={selectedMapPosition}
                    timezone={data.trip.timezone}
                    previewEnabled={false}
                    runtimeMap={
                      <GeoapifyMap
                        embedded
                        scrollWheelZoom
                        zoomPosition="topright"
                        points={points}
                        selectedId={effectiveSelectedId}
                        onSelectedScreenPosition={setSelectedMapPosition}
                        onSelect={(id) => chooseLocation(id, true)}
                        onCenter={setCenter}
                        onViewport={setViewport}
                        initialView={initialView}
                        autoFit={exploring && resultMode !== 'bbox'}
                        focus={focus}
                        route={mapRoute}
                        draftPin={draftPin}
                        onPin={repo && canAddLocation ? previewPin : undefined}
                      />
                    }
                    pinNotice={
                      draftPin && (
                        <div className={styles.manualPinCard}>
                          <p role="status">Chưa có địa điểm được đánh dấu tại vị trí này.</p>
                          <div className={styles.manualPinActions}>
                            <Button
                              size="compact"
                              disabled={!repo || !canAddLocation}
                              onClick={() => setManualOpen(true)}
                            >
                              Lưu pin thủ công
                            </Button>
                            <Button size="compact" variant="plain" onClick={discardDraftPin}>
                              Bỏ pin
                            </Button>
                          </div>
                        </div>
                      )
                    }
                    selectedImage={selectedItem ? imageOf(selectedItem) : null}
                    selectedDescription={selectedDescription}
                    placeCardOpen={placeCardOpen}
                    onDismissPlaceCard={() => setPlaceCardOpen(false)}
                    selectionControl={
                      selectedItem &&
                      data.plan.permissions.canEdit &&
                      (selectedItem.selected || resultFor(selectedItem))
                        ? {
                            onToggle: () => togglePlace(selectedItem),
                            blockedReason: selectedItem.activities.length
                              ? 'Gỡ địa điểm khỏi lịch trình trước khi bỏ chọn.'
                              : !canEdit || !repo
                                ? 'Chưa thể thay đổi địa điểm lúc này.'
                                : !selectedItem.selected && !canAddLocation
                                  ? 'Chuyến đi đã đạt giới hạn 50 địa điểm.'
                                  : null,
                          }
                        : undefined
                    }
                    autoSelectFirst={!autoPickOff}
                    onSelect={(locationId) => chooseLocation(locationId)}
                    onOpenDetail={() => setDetailOpen(true)}
                  />
                </ExpandableMapPanel>
              </div>
            </div>
            <RecommendationPanel
              type="ROUTE_ORDER"
              trip={data.trip}
              plan={data.plan}
              refresh={snapshot.retry}
            />
            {!data.plan.permissions.canEdit && (
              <CapabilityNote>
                Bạn chỉ có quyền xem địa điểm. Tìm kiếm vẫn dùng được; thêm, bỏ chọn hoặc lưu địa
                điểm chưa khả dụng với tài khoản này.
              </CapabilityNote>
            )}
            <PlaceDetail
              item={selectedItem}
              tripId={tripId}
              timezone={data.trip.timezone}
              open={detailOpen}
              onClose={() => setDetailOpen(false)}
              runtime
              onToggleSelection={() => selectedItem && togglePlace(selectedItem)}
              selectionDisabled={
                !canEdit ||
                !!selectedItem?.activities.length ||
                (!selectedItem?.selected && !canAddLocation)
              }
              actions={
                <>
                  {addToDayMenu(selectedItem)}
                  {savedLocation && (
                    <PreparationActions
                      module="location"
                      item={savedLocation}
                      trip={data.trip}
                      plan={data.plan}
                      refresh={snapshot.retry}
                    />
                  )}
                </>
              }
              provenance={selectedItem ? provenanceOf(selectedItem) : null}
              image={selectedItem ? imageOf(selectedItem) : null}
            />
          </>
        )}
      </TripPlanBoundary>
      <Drawer
        open={manualOpen}
        onDismiss={() => setManualOpen(false)}
        label="Thêm pin thủ công"
        side="right"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!canAddLocation) return;
            const saved = await preparation.submit({
              operation: 'location-create',
              fields: {
                name: manual.name.trim(),
                address: manual.address.trim() || null,
                latitude: Number(manual.latitude).toFixed(6),
                longitude: Number(manual.longitude).toFixed(6),
              },
            });
            if (saved) closeSavedPin();
          }}
        >
          <h3>Thêm pin thủ công</h3>
          <p>
            {draftPin
              ? 'Đặt tên cho pin để lưu vị trí đã chọn vào chuyến đi.'
              : 'Nhập tên và tọa độ để lưu một vị trí vào chuyến đi.'}
          </p>
          {notice && <p role="status">{notice}</p>}
          <PreparationStatus
            trip={data.trip}
            plan={data.plan}
            refresh={snapshot.retry}
            hideSuccess
            onRecovered={closeSavedPin}
          />
          {storageBlocked && (
            <p role="alert">Không thể xác minh nhật ký thao tác. Đã khóa ghi để tránh gửi trùng.</p>
          )}
          {pending && (
            <Button disabled={busy || storageBlocked} onClick={() => void execute(pending)}>
              Thử lại cùng thao tác
            </Button>
          )}
          <Input
            label="Tên pin"
            required
            pattern={'.*\\S.*'}
            title="Nhập tên địa điểm."
            maxLength={200}
            value={manual.name}
            onChange={(e) => setManual({ ...manual, name: e.target.value })}
          />
          <Input
            label="Địa chỉ pin"
            maxLength={1000}
            value={manual.address}
            onChange={(e) => setManual({ ...manual, address: e.target.value })}
          />
          <Input
            label="Vĩ độ"
            type="number"
            required
            min={-90}
            max={90}
            step="any"
            value={manual.latitude}
            onChange={(e) => setManual({ ...manual, latitude: e.target.value })}
          />
          <Input
            label="Kinh độ"
            type="number"
            required
            min={-180}
            max={180}
            step="any"
            value={manual.longitude}
            onChange={(e) => setManual({ ...manual, longitude: e.target.value })}
          />
          <Button type="submit" disabled={!repo || !canAddLocation}>
            Lưu pin thủ công
          </Button>
        </form>
      </Drawer>
    </section>
  );
}
