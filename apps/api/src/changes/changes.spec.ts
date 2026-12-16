import { createdInvitationSchema } from '@armoosa/contracts';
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

  it('is closed to strangers, other companies and drivers', async () => {
    const { token, companyId: otherId } = await api.createCompany('closed');
    const stranger = await api.join(token);
    await api.browser().get(path('changes')).expect(401);
    await stranger.get(path('changes')).expect(404);

    const driver = await stranger
      .post(path('records/drivers', otherId))
      .send({ firstName: 'Dan', lastName: 'Reed', urgentButton: false, status: 'ACTIVE' })
      .expect(201);
    const invited = await stranger
      .post(path('team/invitations', otherId))
      .send({
        email: 'dan@example.com',
        firstName: 'Dan',
        lastName: 'Reed',
        role: 'DRIVER',
        permissions: [],
        driverId: (driver.body as { id: string }).id,
      })
      .expect(201);
    const dan = await api.join(createdInvitationSchema.parse(invited.body).token);
    await dan.get(path('changes', otherId)).expect(403);
  });

  it('ends all feeds when the server stops', async () => {
    const stopping = await startTestApi();
    const company = await stopping.createCompany('stopping');
    const page = await stopping.listen(await stopping.join(company.token), company.companyId);
    await stopping.close();
    await page.ended;
  });
});
