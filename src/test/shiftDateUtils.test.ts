import { describe, it, expect } from 'vitest';
import { isInCurrentShift, getUSShiftRange } from '@/lib/dateUtils';

describe('US Shift Window (7:30 PM – 4:30 AM IST)', () => {
  it('excludes yesterday shift and daytime leads once 7:30 PM IST shift starts', () => {
    const nowShift = new Date('2026-12-02T20:35:00+05:30');

    // Yesterday shift lead (Dec 1, 9:00 PM IST)
    expect(isInCurrentShift('2026-12-01T21:00:00+05:30', nowShift)).toBe(false);
    // Yesterday post-midnight lead (Dec 2, 2:00 AM IST)
    expect(isInCurrentShift('2026-12-02T02:00:00+05:30', nowShift)).toBe(false);
    // Same-day non-shift daytime lead (Dec 2, 2:00 PM IST)
    expect(isInCurrentShift('2026-12-02T14:00:00+05:30', nowShift)).toBe(false);
    // Just before 7:30 PM IST (Dec 2, 7:29 PM IST)
    expect(isInCurrentShift('2026-12-02T19:29:00+05:30', nowShift)).toBe(false);

    // Current shift leads (>= 7:30 PM IST)
    expect(isInCurrentShift('2026-12-02T19:30:00+05:30', nowShift)).toBe(true);
    expect(isInCurrentShift('2026-12-02T20:34:00+05:30', nowShift)).toBe(true);
  });

  it('does not reset at midnight 12:00 AM IST and includes leads up to 4:30 AM (+ grace)', () => {
    const afterMidnight = new Date('2026-12-03T02:15:00+05:30');
    const range = getUSShiftRange(afterMidnight);

    expect(range.businessDate).toBe('2026-12-02');
    // Lead added before midnight in same shift
    expect(isInCurrentShift('2026-12-02T20:34:00+05:30', afterMidnight)).toBe(true);
    // Lead added after midnight in same shift
    expect(isInCurrentShift('2026-12-03T02:10:00+05:30', afterMidnight)).toBe(true);
    expect(isInCurrentShift('2026-12-03T04:30:00+05:30', afterMidnight)).toBe(true);
    // Previous night's shift is excluded
    expect(isInCurrentShift('2026-12-01T21:00:00+05:30', afterMidnight)).toBe(false);
  });

  it('retains the most recently concluded shift during daytime before 7:30 PM IST', () => {
    const daytime = new Date('2026-12-03T13:00:00+05:30');
    const range = getUSShiftRange(daytime);

    expect(range.businessDate).toBe('2026-12-02');
    expect(isInCurrentShift('2026-12-02T21:00:00+05:30', daytime)).toBe(true);
    expect(isInCurrentShift('2026-12-03T03:00:00+05:30', daytime)).toBe(true);
    expect(isInCurrentShift('2026-12-01T21:00:00+05:30', daytime)).toBe(false);
  });
});
