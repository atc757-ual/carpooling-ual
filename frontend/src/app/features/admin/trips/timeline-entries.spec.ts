import { positionsSummary, TimelineEvent, toTimelineEntries } from './timeline-entries';

function event(id: string, type: string, occurredAt: string): TimelineEvent {
  return { id, type, label: type, time: occurredAt.slice(11, 16), occurredAt };
}

function position(id: string, occurredAt: string): TimelineEvent {
  return event(id, 'trip.position_updated', occurredAt);
}

describe('toTimelineEntries', () => {
  it('collapses consecutive driver positions into one row, keeping the order', () => {
    const entries = toTimelineEntries([
      event('e1', 'trip.started', '2026-11-27T18:34:00.000Z'),
      position('p1', '2026-11-27T18:34:10.000Z'),
      position('p2', '2026-11-27T18:35:00.000Z'),
      event('e2', 'request.boarded', '2026-11-27T18:35:30.000Z'),
      position('p3', '2026-11-27T18:36:00.000Z'),
      position('p4', '2026-11-27T19:43:00.000Z'),
      position('p5', '2026-11-27T19:43:30.000Z'),
      event('e3', 'trip.finished', '2026-11-27T19:44:00.000Z'),
    ]);

    expect(entries.map((entry) => entry.kind)).toEqual([
      'event',
      'positions',
      'event',
      'positions',
      'event',
    ]);
    const [, firstRun, , secondRun] = entries;
    expect(firstRun).toMatchObject({ kind: 'positions', id: 'p1', time: '18:34' });
    expect(secondRun.kind === 'positions' && secondRun.events.map((p) => p.id)).toEqual([
      'p3',
      'p4',
      'p5',
    ]);
  });

  it('leaves a lone position as a normal event', () => {
    const entries = toTimelineEntries([
      event('e1', 'trip.started', '2026-11-27T18:34:00.000Z'),
      position('p1', '2026-11-27T18:34:10.000Z'),
      event('e2', 'trip.finished', '2026-11-27T18:40:00.000Z'),
    ]);

    expect(entries).toEqual([
      { kind: 'event', event: expect.objectContaining({ id: 'e1' }) },
      { kind: 'event', event: expect.objectContaining({ id: 'p1' }) },
      { kind: 'event', event: expect.objectContaining({ id: 'e2' }) },
    ]);
  });

  it('returns an empty timeline for no events', () => {
    expect(toTimelineEntries([])).toEqual([]);
  });
});

describe('positionsSummary', () => {
  it('counts the positions and gives the time range', () => {
    const summary = positionsSummary([
      position('p1', '2026-11-27T18:36:00.000Z'),
      position('p2', '2026-11-27T19:43:00.000Z'),
    ]);

    expect(summary).toMatch(/^Posiciones del conductor · 2 \(\d{2}:\d{2}–\d{2}:\d{2}\)$/);
  });

  it('shows a single time when they all fall in the same minute', () => {
    const summary = positionsSummary([
      position('p1', '2026-11-27T18:36:00.000Z'),
      position('p2', '2026-11-27T18:36:30.000Z'),
    ]);

    expect(summary).toMatch(/^Posiciones del conductor · 2 \(\d{2}:\d{2}\)$/);
  });
});
