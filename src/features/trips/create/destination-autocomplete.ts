export interface DestinationSuggestion {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
}

export const DESTINATION_MIN_QUERY_LENGTH = 2;
const RESULT_LIMIT = 5;

function browserKey() {
  return (import.meta.env.VITE_GEOAPIFY_BROWSER_KEY as string | undefined)?.trim();
}

export function destinationSuggestionsAvailable(): boolean {
  return Boolean(browserKey());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readSuggestion(row: unknown): DestinationSuggestion | null {
  if (!isRecord(row)) return null;
  const id = text(row.place_id);
  const name = text(row.name) || text(row.address_line1) || text(row.formatted);
  const address = text(row.address_line2) || text(row.formatted);
  const { lat: latitude, lon: longitude } = row;
  if (
    !id ||
    !name ||
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  return { id, name, address: address && address !== name ? address : null, latitude, longitude };
}

export async function searchDestinationSuggestions(
  query: string,
  signal: AbortSignal,
): Promise<DestinationSuggestion[]> {
  const key = browserKey();
  const term = query.trim();
  if (!key || [...term].length < DESTINATION_MIN_QUERY_LENGTH) return [];
  signal.throwIfAborted();

  const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
  url.search = new URLSearchParams({
    text: term,
    lang: 'vi',
    bias: 'countrycode:vn',
    format: 'json',
    limit: String(RESULT_LIMIT),
    apiKey: key,
  }).toString();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Không thể tìm gợi ý điểm đến.');
  const data: unknown = await response.json();
  signal.throwIfAborted();
  if (!isRecord(data) || !Array.isArray(data.results)) {
    throw new Error('Phản hồi gợi ý điểm đến không hợp lệ.');
  }

  const suggestions = new Map<string, DestinationSuggestion>();
  for (const row of data.results) {
    const suggestion = readSuggestion(row);
    if (suggestion && !suggestions.has(suggestion.id)) {
      suggestions.set(suggestion.id, suggestion);
      if (suggestions.size === RESULT_LIMIT) break;
    }
  }
  if (data.results.length && !suggestions.size) {
    throw new Error('Phản hồi gợi ý điểm đến không hợp lệ.');
  }
  return [...suggestions.values()];
}
