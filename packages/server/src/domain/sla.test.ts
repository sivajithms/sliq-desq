import { describe, expect, it } from 'vitest';
import { computeInitialSlaDueAt, computeSlaOnPriorityChange } from './sla.js';

const config = { highMinutes: 2, urgentMinutes: 1 };
const t0 = new Date('2026-01-01T10:00:00.000Z');

describe('domain/sla', () => {
  it('computes initial SLA deadlines only for high and urgent tickets', () => {
    expect(computeInitialSlaDueAt('low', t0, config)).toBeNull();
    expect(computeInitialSlaDueAt('medium', t0, config)).toBeNull();
    expect(computeInitialSlaDueAt('high', t0, config)?.toISOString()).toBe(
      '2026-01-01T10:02:00.000Z',
    );
    expect(computeInitialSlaDueAt('urgent', t0, config)?.toISOString()).toBe(
      '2026-01-01T10:01:00.000Z',
    );
  });

  it('starts SLA when escalating from low/medium to high/urgent', () => {
    const result = computeSlaOnPriorityChange({
      currentPriority: 'medium',
      nextPriority: 'urgent',
      firstAgentResponseAt: null,
      slaDueAt: null,
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt?.toISOString()).toBe('2026-01-01T10:01:00.000Z');
    expect(result.slaOverdueAt).toBeNull();
  });

  it('clears pending SLA when downgrading below high', () => {
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'low',
      firstAgentResponseAt: null,
      slaDueAt: new Date('2026-01-01T10:02:00.000Z'),
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt).toBeNull();
    expect(result.slaOverdueAt).toBeNull();
  });

  it('never extends an earlier deadline when escalating high -> urgent', () => {
    const existingDue = new Date('2026-01-01T10:00:30.000Z');
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'urgent',
      firstAgentResponseAt: null,
      slaDueAt: existingDue,
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt?.toISOString()).toBe(existingDue.toISOString());
  });

  it('keeps SLA unchanged after first agent response', () => {
    const existingDue = new Date('2026-01-01T10:02:00.000Z');
    const result = computeSlaOnPriorityChange({
      currentPriority: 'high',
      nextPriority: 'urgent',
      firstAgentResponseAt: new Date('2026-01-01T10:00:20.000Z'),
      slaDueAt: existingDue,
      slaOverdueAt: null,
      now: t0,
      config,
    });
    expect(result.slaDueAt).toBe(existingDue);
  });
});
