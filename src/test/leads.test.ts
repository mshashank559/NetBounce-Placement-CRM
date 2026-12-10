import { describe, it, expect, beforeEach } from 'vitest';
import {
  getCachedGlobalLeadsPage,
  saveGlobalLeadsSnapshot,
  invalidateLeadsCache,
  clearGlobalLeadsSnapshots,
} from '@/lib/leads';

describe('Global View Snapshot Cache', () => {
  beforeEach(() => {
    localStorage.clear();
    clearGlobalLeadsSnapshots();
  });

  it('saves and retrieves an unfiltered page-1 snapshot (capped at 50 rows)', () => {
    const sample = Array.from({ length: 75 }, (_, i) => ({
      unique_id: `id-${i}`,
      name: `Candidate ${i}`,
    }));

    saveGlobalLeadsSnapshot('all', sample, 8732);

    const cached = getCachedGlobalLeadsPage('all');
    expect(cached).toBeDefined();
    expect(cached?.leads).toHaveLength(50);
    expect(cached?.totalCount).toBe(8732);
    expect(cached?.leads[0].unique_id).toBe('id-0');
  });

  it('clears snapshots on invalidateLeadsCache()', () => {
    saveGlobalLeadsSnapshot('all', [{ unique_id: '1', name: 'Test' }], 1);
    saveGlobalLeadsSnapshot('assigned', [{ unique_id: '2', name: 'Test 2' }], 1);

    expect(getCachedGlobalLeadsPage('all')).toBeDefined();
    expect(getCachedGlobalLeadsPage('assigned')).toBeDefined();

    invalidateLeadsCache();

    expect(getCachedGlobalLeadsPage('all')).toBeUndefined();
    expect(getCachedGlobalLeadsPage('assigned')).toBeUndefined();
  });

  it('ignores expired snapshots older than 15 minutes', () => {
    localStorage.setItem(
      'nb_global_page1_v2_all',
      JSON.stringify({
        leads: [{ unique_id: 'old', name: 'Stale' }],
        totalCount: 1,
        savedAt: Date.now() - 20 * 60 * 1000,
      })
    );

    expect(getCachedGlobalLeadsPage('all')).toBeUndefined();
  });
});
