import { describe, expect, it } from 'vitest';
import { suggestRuns, type Ride, type RunWithRides } from './run-suggestions.js';

const at = (time: string) => new Date(`2026-12-15T${time}:00Z`);
const HOME = '1 Main St, Glendale, CA 91204';
const CLINIC = '2 Oak Ave, Burbank, CA 91502';

const ride = (id: string, change: Partial<Ride> = {}): Ride => ({
  id,
  memberId: id,
  from: HOME,
  to: CLINIC,
  serviceDate: '2026-12-15',
  pickupAt: at('09:00'),
  appointmentAt: at('10:00'),
  stopMinutes: 0,
  positionType: 'AMBULATORY',
  capacityUnits: 1,
  requiresLift: false,
  escorts: 0,
  careAttendants: 0,
  ...change,
});
const run = (
  id: string,
  rides: readonly Ride[] = [],
  facts: Partial<RunWithRides['facts']> = {},
): RunWithRides => ({
  id,
  rides,
  facts: {
    serviceDate: '2026-12-15',
    status: 'PLANNED',
    attendants: 0,
    startsAt: at('08:00'),
    endsAt: at('16:00'),
    breaks: [],
    driver: { status: 'ACTIVE', licenseExpiresOn: null },
    vehicle: {
      status: 'ACTIVE',
      ambulatorySeats: 2,
      wheelchairPositions: 1,
      stretcherPositions: 0,
      hasLift: true,
      documentDates: [],
    },
    ...facts,
  },
});
const suggest = (rides: readonly Ride[], runs: readonly RunWithRides[]) =>
  Object.fromEntries(
    [...suggestRuns(rides, runs)].map(([id, { runId, reason }]) => [id, `${runId} ${reason}`]),
  );

describe('suggested runs', () => {
  it('spreads trips at the same time over the free runs and leaves the rest', () => {
    const others = { from: '7 Pine Rd, Pasadena, CA 91101', to: '9 Elm St, Pasadena, CA 91105' };
    expect(
      suggest(
        [ride('a'), ride('b', others), ride('c', { from: '5 Low St, Long Beach, CA 90802' })],
        [run('1'), run('2')],
      ),
    ).toEqual({ a: '1 free', b: '2 free' });
  });

  it('puts passengers between the same places together while there are seats', () => {
    const places = { to: '2 Oak Ave, Burbank CA 91502', pickupAt: at('09:20') };
    expect(
      suggest([ride('a'), ride('b', places), ride('c', places)], [run('1'), run('2')]),
    ).toEqual({ a: '1 free', b: '1 shared', c: '2 free' });
  });

  it('prefers the run on which the passenger already rides', () => {
    const back = ride('back', {
      memberId: 'mary',
      from: CLINIC,
      to: HOME,
      pickupAt: at('11:00'),
      appointmentAt: null,
    });
    const there = ride('there', { memberId: 'mary' });
    expect(suggest([back], [run('1'), run('2', [there])])).toEqual({ back: '2 same_passenger' });
  });

  it('prefers a run that is close before or after, and leaves time to drive between', () => {
    const next = (time: string) =>
      ride('next', {
        from: '40 Magnolia Blvd, Burbank, CA 91502-1234',
        to: '12345 Far Rd, Sylmar',
        pickupAt: at(time),
        appointmentAt: at('12:00'),
      });
    const runs = [
      run('1', [ride('far', { to: '3 Bay St, Malibu, CA 90265' })]),
      run('2', [ride('a')]),
    ];
    expect(suggest([next('10:10')], runs)).toEqual({ next: '2 near' });
    expect(suggest([next('10:05')], runs)).toEqual({});
    expect(suggest([next('10:45')], [runs[0] ?? run('1')])).toEqual({ next: '1 free' });
    expect(suggest([next('10:44')], [runs[0] ?? run('1')])).toEqual({});
  });

  it('never suggests a run that would get a warning or ends too early', () => {
    const { vehicle } = run('1').facts;
    const bad = [
      run('closed', [], { status: 'FINISHED' }),
      run('tomorrow', [], { serviceDate: '2026-12-16' }),
      run('nobody', [], { driver: null }),
      run('no car', [], { vehicle: null }),
      run('no lift', [], { vehicle: vehicle && { ...vehicle, hasLift: false } }),
      run('late', [], { startsAt: at('09:30') }),
      run('early', [], { endsAt: at('09:45') }),
      run('break', [], { breaks: [{ startsAt: at('09:40'), endsAt: at('10:00') }] }),
    ];
    const chair = ride('a', { positionType: 'WHEELCHAIR', requiresLift: true });
    expect(suggest([chair], bad)).toEqual({});
    expect(suggest([chair], [...bad, run('good')])).toEqual({ a: 'good free' });
  });

  it('gives equal runs the same number of trips', () => {
    const times = ['08:00', '10:00', '12:00', '14:00'];
    const rides = times.map((time, index) =>
      ride(String(index), {
        from: `${index} A St, Reno, NV 8950${index}`,
        to: `${index} B St, Yuma, AZ 8536${index}`,
        pickupAt: at(time),
        appointmentAt: null,
      }),
    );
    const suggested = [...suggestRuns(rides, [run('1'), run('2')]).values()];
    expect(suggested.filter(({ runId }) => runId === '1')).toHaveLength(2);
    expect(suggested).toHaveLength(4);
  });
});
