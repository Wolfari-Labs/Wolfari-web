import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  destinationSuggestionsAvailable,
  searchDestinationSuggestions,
} from '../src/features/trips/create/destination-autocomplete';

const fakeKey = 'browser-key-for-tests';
const keyName = 'VITE_GEOAPIFY_BROWSER_KEY';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('destination autocomplete', () => {
  it('does not request suggestions without a key or for a one-character query', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { signal } = new AbortController();

    vi.stubEnv(keyName, ' ');
    expect(destinationSuggestionsAvailable()).toBe(false);
    await expect(searchDestinationSuggestions('Đà Nẵng', signal)).resolves.toEqual([]);
    vi.stubEnv(keyName, fakeKey);
    expect(destinationSuggestionsAvailable()).toBe(true);
    await expect(searchDestinationSuggestions(' Đ ', signal)).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requests Vietnamese predictions and keeps at most five unique valid results in provider order', async () => {
    vi.stubEnv(keyName, fakeKey);
    const rows = Array.from({ length: 6 }, (_, index) => ({
      place_id: `place-${index}`,
      address_line1: `Địa điểm ${index + 1}`,
      address_line2: 'Việt Nam',
      lat: 16,
      lon: 108,
    }));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        results: [{ place_id: 'invalid', lat: 120, lon: 108 }, rows[0], ...rows],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { signal } = new AbortController();

    const suggestions = await searchDestinationSuggestions('  Đà Nẵng & Hội An ', signal);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [input, options] = fetchMock.mock.calls[0]!;
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/autocomplete');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      text: 'Đà Nẵng & Hội An',
      format: 'json',
      lang: 'vi',
      limit: '5',
      bias: 'countrycode:vn',
      apiKey: fakeKey,
    });
    expect(options?.signal).toBe(signal);
    expect(suggestions.map(({ id }) => id)).toEqual(
      rows.slice(0, 5).map(({ place_id }) => place_id),
    );
    expect(suggestions[0]).toEqual({
      id: 'place-0',
      name: 'Địa điểm 1',
      address: 'Việt Nam',
      latitude: 16,
      longitude: 108,
    });
  });

  it('distinguishes empty results from failed or malformed responses', async () => {
    vi.stubEnv(keyName, fakeKey);
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json({ results: [] }))
        .mockResolvedValueOnce(new Response(null, { status: 429 }))
        .mockResolvedValueOnce(Response.json({ results: {} }))
        .mockResolvedValueOnce(Response.json({ results: [{ name: 'Incomplete' }] })),
    );
    const { signal } = new AbortController();

    await expect(searchDestinationSuggestions('Đà', signal)).resolves.toEqual([]);
    await expect(searchDestinationSuggestions('Đà', signal)).rejects.toThrow('Không thể tìm');
    await expect(searchDestinationSuggestions('Đà', signal)).rejects.toThrow('không hợp lệ');
    await expect(searchDestinationSuggestions('Đà', signal)).rejects.toThrow('không hợp lệ');
  });

  it('rejects an aborted query even when the fetch ignores the cancellation', async () => {
    vi.stubEnv(keyName, fakeKey);
    const controller = new AbortController();
    vi.stubGlobal('fetch', () => {
      controller.abort();
      return Promise.resolve(Response.json({ results: [] }));
    });

    await expect(searchDestinationSuggestions('Huế', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
