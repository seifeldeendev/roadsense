import { renderHook } from '@testing-library/react-native';
import { describe, expect, it } from '@jest/globals';
import { useMarkerList } from '@/views/components/mapkit/markerList';

const point = (id: string) => ({ id, lat: 30, lng: 31 });

describe('useMarkerList', () => {
  it('caps the list and keeps the nearest items in a stable id order', async () => {
    const nearestFirst = [point('c'), point('a'), point('d'), point('b')];
    const { result } = await renderHook(() => useMarkerList(nearestFirst, 3));
    expect(result.current.map((p) => p.id)).toEqual(['a', 'c', 'd']);
  });

  it('gives the same order when a GPS tick re-sorts the same points', async () => {
    const first = [point('b'), point('a')];
    const { result, rerender } = await renderHook(({ items }: { items: ReturnType<typeof point>[] }) => useMarkerList(items, 10), {
      initialProps: { items: first },
    });
    const before = result.current.map((p) => p.id);
    await rerender({ items: [first[1], first[0]] });
    expect(result.current.map((p) => p.id)).toEqual(before);
  });

  it('returns the same array while the input is unchanged', async () => {
    const items = [point('a')];
    const { result, rerender } = await renderHook(() => useMarkerList(items, 10));
    const before = result.current;
    await rerender({});
    expect(result.current).toBe(before);
  });
});
