import { createdInvitationSchema, sessionSchema } from '@armoosa/contracts';
import { toLocal } from '@armoosa/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

describe('feed of changes', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;
  const addGroup = (name: string) =>
    owner.post(path('records/vehicleGroups')).send({ name, color: '#336699' });

  beforeAll(async () => {
    api = await startTestApi();
    const company = await api.createCompany('changes');
    companyId = company.companyId;
    owner = await api.join(company.token);
  });

  afterAll(async () => {
    await api.close();
  });

  it('tells every open page of the company about a saved change', async () => {
    const other = await api.createCompany('others');
    const stranger = await api.join(other.token);
    const pages = await Promise.all([api.listen(owner, companyId), api.listen(owner, companyId)]);
    const strange = await api.listen(stranger, other.companyId);

    await addGroup('North').expect(201);
    await vi.waitFor(() => {
      expect(pages.map((page) => page.changes())).toEqual([1, 1]);
    });

    // Reading and a refused change are not news.
    await owner.get(path('records/vehicleGroups')).expect(200);
    await addGroup('').expect(400);
    await addGroup('South').expect(201);
    await vi.waitFor(() => {
      expect(pages.map((page) => page.changes())).toEqual([2, 2]);
    });
    expect(strange.changes()).toBe(0);
  });

  async function joinDriver(boss: Browser, company: string, email: string): Promise<Browser> {
    const driver = await boss
      .post(path('records/drivers', company))
      .send({ firstName: 'Dan', lastName: 'Reed', urgentButton: false, status: 'ACTIVE' })
      .expect(201);
    const invited = await boss
      .post(path('team/invitations', company))
      .send({
        email,
        firstName: 'Dan',
        lastName: 'Reed',
        role: 'DRIVER',
        permissions: [],
        driverId: (driver.body as { id: string }).id,
      })
      .expect(201);
    return api.join(createdInvitationSchema.parse(invited.body).token);
  }

  it('is closed to strangers, other companies and drivers', async () => {
    const { token, companyId: otherId } = await api.createCompany('closed');
    const stranger = await api.join(token);
    for (const feed of ['changes', 'driver/changes']) {
      await api.browser().get(path(feed)).expect(401);
      await stranger.get(path(feed)).expect(404);
    }
    const dan = await joinDriver(stranger, otherId, 'dan@example.com');
    await dan.get(path('changes', otherId)).expect(403);
    await stranger.get(path('driver/changes', otherId)).expect(403);
  });

  it('tells drivers about changes of the office, and not of other drivers', async () => {
    const company = await api.createCompany('road');
    const boss = await api.join(company.token);
    const dan = await joinDriver(boss, company.companyId, 'dan@road.example.com');
    const eva = await joinDriver(boss, company.companyId, 'eva@road.example.com');
    const me = sessionSchema.parse((await dan.get('/api/v1/auth/session').expect(200)).body).user;
    const { driverId } = await api.client.membership.findFirstOrThrow({ where: { userId: me.id } });
    const add = async (kind: string, record: object) => {
      const saved = await boss
        .post(path(`records/${kind}`, company.companyId))
        .send(record)
        .expect(201);
      return (saved.body as { id: string }).id;
    };
    const vehicleId = await add('vehicles', {
      fleetNumber: 'Van 1',
      ambulatorySeats: 4,
      wheelchairPositions: 0,
      stretcherPositions: 0,
      hasLift: false,
      fuelType: 'GASOLINE',
      plate: '8ABC123',
      status: 'ACTIVE',
    });
    const feed = await api.listen(eva, company.companyId, 'driver/changes');
    const office = await api.listen(boss, company.companyId);
    const runId = await add('runs', {
      name: 'North',
      serviceDate: toLocal(new Date(), 'America/Los_Angeles').day,
      startTime: '06:00',
      endTime: '15:00',
      driverId,
      vehicleId,
      unitId: null,
      attendants: 0,
      notes: '',
      status: 'PLANNED',
    });
    await vi.waitFor(() => {
      expect([feed.changes(), office.changes()]).toEqual([1, 1]);
    });

    await dan
      .post(path(`driver/runs/${runId}/start`, company.companyId))
      .send({ secondsAgo: 0, odometer: 1000 })
      .expect(204);
    await vi.waitFor(() => {
      expect(office.changes()).toBe(2);
    });
    expect(feed.changes()).toBe(1);
  });

  it('ends all feeds when the server stops', async () => {
    const stopping = await startTestApi();
    const company = await stopping.createCompany('stopping');
    const page = await stopping.listen(await stopping.join(company.token), company.companyId);
    await stopping.close();
    await page.ended;
  });
});
