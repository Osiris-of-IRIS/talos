/**
 * How large a group is, and its stars (ADR-0080): all controls at every depth, withdrawn ones apart; same distance between
 * stars whatever the size. Covers TEST-CATSTAR-02. Decision IDs: ADR-0080.
 */
import { describe, it, expect } from 'vitest';
import { groupStars } from '@/models/groupStars';
import { starPaths } from '@/shared/starCluster';
import type { CatalogGroup } from '@/models/catalog';

const withdrawn = [{ name: 'status', value: 'withdrawn' }];

describe('stars of a group (TEST-CATSTAR-02)', () => {
  it('counts enhancements and subgroups at every depth; false for a withdrawn control', () => {
    const group: CatalogGroup = {
      title: 'A',
      controls: [{ id: '1', title: '', controls: [{ id: '1.1', title: '', props: withdrawn }] }],
      groups: [{ title: 'B', groups: [{ title: 'C', controls: [{ id: '2', title: '' }] }] }, { title: 'Empty' }],
    };
    expect(groupStars(group)).toEqual([true, false, true]);
    expect(groupStars({ title: 'Empty' })).toEqual([]);
  });

  it('draws one circle per control, withdrawn ones in a path of their own, all inside the radius', () => {
    const { active, withdrawn: hollow, radius } = starPaths([true, false, true, true], 3);
    expect(active.match(/M/g)).toHaveLength(3);
    expect(hollow.match(/M/g)).toHaveLength(1);
    for (const [, x, y] of `${active}${hollow}`.matchAll(/M(-?[\d.]+) (-?[\d.]+)/g)) expect(Math.hypot(Number(x), Number(y))).toBeLessThanOrEqual(radius);
    expect(starPaths([], 3)).toMatchObject({ active: '', withdrawn: '' });
  });

  it('four times the controls are twice as wide', () => {
    const [a, b] = [starPaths(Array(100).fill(true), 3), starPaths(Array(400).fill(true), 3)];
    expect(b.radius / a.radius).toBeCloseTo(2, 0);
  });

  it('5,000 stars take less than 50 ms', () => {
    const start = performance.now();
    starPaths(Array(5000).fill(true), 2);
    expect(performance.now() - start).toBeLessThan(50);
  });
});
