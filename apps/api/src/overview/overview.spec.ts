import { createdInvitationSchema, overviewSchema } from '@armoosa/contracts';
import { arrangeBoxes, moveBox } from '@armoosa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

describe('the boxes of the overview', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;

  beforeAll(async () => {
    api = await startTestApi();
    const company = await api.createCompany('boxes');
    companyId = company.companyId;
    owner = await api.join(company.token);
  });
  afterAll(() => api.close());

  const path = (rest: string) => `/api/v1/companies/${companyId}/${rest}`;
  const boxes = async (browser: Browser) =>
    overviewSchema.parse((await browser.get(path('overview')).expect(200)).body).boxes;
  const employee = async () => {
    const invited = await owner
      .post(path('team/invitations'))
      .send({
        email: 'eva@example.com',
        firstName: 'Eva',
        lastName: 'Stone',
        role: 'EMPLOYEE',
        permissions: ['trips:view'],
        driverId: null,
      })
      .expect(201);
    return api.join(createdInvitationSchema.parse(invited.body).token);
  };
  const arranged = moveBox(
    arrangeBoxes([]).map((box) => ({ ...box, isShown: box.name !== 'FLEET' })),
    'PICKUPS',
    0,
  );

  it('are arranged by each person for themselves', async () => {
    const eva = await employee();
    expect(await boxes(eva)).toEqual(arrangeBoxes([]));
    await eva.put(path('overview/boxes')).send({ boxes: arranged }).expect(204);
    expect(await boxes(eva)).toEqual(arranged);
    expect(await boxes(owner)).toEqual(arrangeBoxes([]));
  });

  it('leave out what does not exist any more', async () => {
    await api.client.membership.updateMany({
      where: { companyId, role: 'OWNER' },
      data: { overviewBoxes: [{ name: 'WEATHER' }, ...arranged.map((box) => ({ ...box }))] },
    });
    expect(await boxes(owner)).toEqual(arranged);
  });

  it('refuse a box that comes twice, and an unknown one', async () => {
    const [box] = arranged;
    await owner
      .put(path('overview/boxes'))
      .send({ boxes: [box, box] })
      .expect(400);
    await owner
      .put(path('overview/boxes'))
      .send({ boxes: [{ ...box, name: 'WEATHER' }] })
      .expect(400);
  });
});
