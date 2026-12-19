import { checkedTripSchema } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en.json';
import { headOf, matchColumns, missingFields } from './columns';
import { withMemory } from './list-memory';
import {
  countAppointmentOnly,
  earlier,
  guessService,
  LISTED_TRIPS,
  toListedTrip,
  wordOf,
} from './listed-trips';
import { rowsOf } from './values';

const label = (name: string) => (messages.fields as Record<string, string>)[name] ?? '';

function read(...rows: string[][]) {
  const table = { name: '', rows };
  const head = headOf(table, LISTED_TRIPS, label);
  const matches = matchColumns(head, LISTED_TRIPS, label);
  return { head, matches, rows: rowsOf(table, head, LISTED_TRIPS, matches, label) };
}
const ID = '01900000-0000-7000-8000-000000000001';
const RULES = { services: { wc: ID }, minutesBefore: 45 };

describe('a list of trips', () => {
  it('has a text for every field', () => {
    expect(LISTED_TRIPS.fields.filter(({ name }) => label(name) === '')).toEqual([]);
    const titles = LISTED_TRIPS.fields.map(({ name }) => label(name));
    const { matches } = read(titles);
    expect(Object.values(matches)).toEqual(LISTED_TRIPS.fields.map(({ name }) => name));
  });

  it('is understood with the titles of other systems', () => {
    const { matches, rows } = read(
      [
        'Trip ID',
        'Leg',
        'DOS',
        'P/U Time',
        'Appt Time',
        'Member Name',
        'Member ID',
        'Member DOB',
        'P/U Address',
        'PU City',
        'PU State',
        'PU Zip',
        'Destination Address',
        'Destination City',
        'Mobility',
        'Escort',
        'Trip Status',
        'Special Instructions',
      ],
      [
        '100',
        'A',
        '1/20/2035',
        '0900',
        '10:00 AM',
        'Stone, Mary A',
        'M-77',
        '2/3/1950',
        '1 Main St',
        'Glendale',
        'CA',
        '91203',
        '2 Oak Ave',
        'Burbank',
        'W/C',
        'Y',
        'Assigned',
        'Ring twice',
      ],
    );
    expect(missingFields(LISTED_TRIPS, matches)).toEqual([]);
    expect(Object.keys(matches)).toHaveLength(18);
    const [row] = rows;
    const trip = row && toListedTrip(row, RULES);
    expect(checkedTripSchema.parse(trip)).toEqual({
      payerTripNumber: '100-A',
      isCancelled: false,
      serviceDate: '2035-01-20',
      willCall: false,
      pickupTime: '09:00',
      appointmentTime: '10:00',
      firstName: 'Mary',
      middleName: 'A',
      lastName: 'Stone',
      memberNumber: 'M-77',
      birthDate: '1950-02-03',
      phone: null,
      payerMiles: null,
      pickupLabel: null,
      pickupAddress: '1 Main St, Glendale, CA 91203',
      dropoffLabel: null,
      dropoffAddress: '2 Oak Ave, Burbank',
      levelOfServiceId: ID,
      escorts: 1,
      careAttendants: 0,
      notes: 'Ring twice',
    });
  });

  it.each([
    ['09:30', '10:00', { willCall: false, pickupTime: '09:30', appointmentTime: '10:00' }],
    ['', '10:00', { willCall: false, pickupTime: '09:15', appointmentTime: '10:00' }],
    ['', '', { willCall: true, pickupTime: null, appointmentTime: null }],
    ['2359', '', { willCall: true, pickupTime: null }],
    ['Will-call', '', { willCall: true, pickupTime: null }],
    ['W/C', '00:00', { willCall: true, appointmentTime: null }],
    ['soon', '', { willCall: false, pickupTime: 'soon' }],
    ['', '00:30', { willCall: false, pickupTime: null, appointmentTime: '00:30' }],
  ])('with the times %j and %j', (pickup, appointment, expected) => {
    const { rows } = read(
      ['Date', 'Pickup time', 'Appointment time', 'Name'],
      ['1/20/2035', pickup, appointment, 'Mary Stone'],
    );
    const [row] = rows;
    expect(row && toListedTrip(row, RULES)).toMatchObject(expected);
    expect(countAppointmentOnly(rows)).toBe(
      pickup === '' && /^(10|00:3)/.test(appointment) ? 1 : 0,
    );
  });

  it.each([
    ['7.456', '7.46'],
    ['12', '12'],
    ['0', ''],
    ['', ''],
    ['far', 'far'],
  ])('with the miles %j', (miles, expected) => {
    const { rows } = read(['Date', 'Name', 'Mileage'], ['1/20/2035', 'Mary Stone', miles]);
    expect(rows[0] && toListedTrip(rows[0], RULES)).toMatchObject({ payerMiles: expected });
  });

  it('never invents an address or hides a cancelled trip', () => {
    const { rows } = read(
      ['Date', 'Pickup address', 'Pickup city', 'Status'],
      ['1/20/2035', '', 'Glendale', 'CANCELED'],
    );
    const [row] = rows;
    expect(row && toListedTrip(row, RULES)).toMatchObject({
      pickupAddress: '',
      dropoffAddress: '',
      isCancelled: true,
      levelOfServiceId: null,
    });
    expect(row && wordOf(row)).toBe('');
  });

  it('counts back only inside the day', () => {
    expect(earlier('10:00', 60)).toBe('09:00');
    expect(earlier('10:05', 10)).toBe('09:55');
    expect(earlier('00:30', 60)).toBeNull();
    expect(earlier('soon', 60)).toBeNull();
  });
});

describe('the word for a service', () => {
  const services = [
    { id: 'walk', name: 'Ambulatory' },
    { id: 'chair', name: 'Wheelchair' },
    { id: 'wide', name: 'Bariatric wheelchair' },
    { id: 'bed', name: 'Stretcher' },
    { id: 'bls', name: 'BLS ambulance' },
  ];
  it.each([
    ['ambulatory', 'walk'],
    ['amb', 'walk'],
    ['wc', 'chair'],
    ['wheelchairvan', 'chair'],
    ['bariatricwheelchair', 'wide'],
    ['gurney', 'bed'],
    ['bls', ''],
    ['ambulance', ''],
    ['x', ''],
    ['', ''],
  ])('%s', (word, expected) => {
    expect(guessService(word, services)).toBe(expected);
  });
});

describe('the memory of a payer', () => {
  it('wins over a guess, and every field stays single', () => {
    const { head, matches } = read(['Name', 'Date', 'Pickup', 'Place', 'Extra']);
    expect(matches).toEqual({ 0: 'fullName', 1: 'serviceDate', 2: 'pickupAddress' });
    const memory = {
      columns: { place: 'pickupAddress', pickup: '', extra: 'notes', gone: 'phone' },
      services: {},
      minutesBefore: null,
    };
    expect(withMemory(matches, head, memory)).toEqual({
      0: 'fullName',
      1: 'serviceDate',
      3: 'pickupAddress',
      4: 'notes',
    });
    expect(withMemory(matches, head, { ...memory, columns: { name: 'lastName' } })).toEqual({
      0: 'lastName',
      1: 'serviceDate',
      2: 'pickupAddress',
    });
  });
});
