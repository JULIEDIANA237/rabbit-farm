import type { INestApplication } from '@nestjs/common';

import { createTestApp, daysAgo, gql, gqlOk, registerFarm } from './utils/graphql.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

/** Statut d'un accouplement corrigé à la main depuis la page Reproduction. */
describe('Statut de saillie modifiable (intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let female: string;
  let male: string;
  let breeding: string;

  const run = <T = any>(query: string, variables?: Record<string, unknown>) => gqlOk<T>(app, query, variables, token);
  const UPDATE = `mutation ($input: UpdateBreedingInput!) { updateBreeding(input: $input) { id status } }`;
  const setStatus = (status: string, id = breeding) => gql(app, UPDATE, { input: { id, status } }, token);
  const tasks = async (key: string) =>
    (await prisma.task.findMany({ where: { sourceId: breeding, automationKey: key } })).map((t) => t.status);
  const rabbit = async (code: string, sex: string) =>
    (
      await run(`mutation ($input: CreateRabbitInput!) { createRabbit(input: $input) { id } }`, {
        input: { code, sex, purpose: 'BREEDER', birthDate: daysAgo(400) },
      })
    ).createRabbit.id as string;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    token = await registerFarm(app, 'statut-saillie');
    female = await rabbit('F-ST', 'FEMALE');
    male = await rabbit('M-ST', 'MALE');
    ({ createBreeding: { id: breeding } } = await run(`mutation ($input: CreateBreedingInput!) { createBreeding(input: $input) { id } }`, {
      input: { femaleId: female, maleId: male, breedingDate: daysAgo(15) },
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('Gestante : palpation notée, la mise bas devient possible', async () => {
    const res = await setStatus('PREGNANT');
    expect(res.errors).toBeUndefined();
    expect(res.data?.updateBreeding.status).toBe('PREGNANT');
    expect(await tasks('BREEDING_PALPATION')).toEqual(['COMPLETED']);
    const checks = await prisma.pregnancy.findMany({ where: { breedingId: breeding } });
    expect(checks.map((c) => c.result)).toEqual(['PREGNANT']);
  });

  it('Vide puis retour à Gestante : les rappels de nid et de mise bas reviennent', async () => {
    await setStatus('NON_PREGNANT');
    expect(await tasks('BREEDING_BIRTH')).toEqual(['CANCELLED']);
    const back = await setStatus('PREGNANT');
    expect(back.errors).toBeUndefined();
    expect(await tasks('BREEDING_BIRTH')).toEqual(['TODO']);
    expect(await tasks('BREEDING_NEST')).toEqual(['TODO']);
  });

  it('Palpation à faire : la palpation redevient à faire', async () => {
    await setStatus('AWAITING_PALPATION');
    expect(await tasks('BREEDING_PALPATION')).toEqual(['TODO']);
  });

  it('Annulé puis rouvert ; refusé si la femelle a un autre accouplement en cours', async () => {
    await setStatus('CANCELLED');
    expect(await tasks('BREEDING_PALPATION')).toEqual(['CANCELLED']);
    const { createBreeding } = await run(`mutation ($input: CreateBreedingInput!) { createBreeding(input: $input) { id } }`, {
      input: { femaleId: female, maleId: male, breedingDate: daysAgo(2) },
    });
    const refused = await setStatus('PREGNANT');
    expect(refused.errors?.[0]?.message).toContain('autre accouplement en cours');
    await run(`mutation ($id: ID!) { deleteBreeding(id: $id) }`, { id: createBreeding.id });
    expect((await setStatus('AWAITING_PALPATION')).errors).toBeUndefined();
  });

  it('« Mise bas faite » ne se choisit pas à la main', async () => {
    const res = await setStatus('BIRTH_RECORDED');
    expect(res.errors?.[0]?.message).toContain('enregistre la mise bas');
  });
});
