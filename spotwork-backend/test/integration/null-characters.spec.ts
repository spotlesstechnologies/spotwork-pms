import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

it('refuses a null character in an address, whatever is asked for', async () => {
  const ceo = await t.as('adaeze');
  for (const path of ['/employees?search=%00', '/tasks?search=a%00b', '/files?search=%00', '/employees/%00']) {
    const { body } = await ceo.get(path).expect(400);
    expect(body, path).toMatchObject({ statusCode: 400, code: 'INVALID_CHARACTER' });
  }
  // The same digits written out as text are only text.
  await ceo.get('/employees?search=%2500').expect(200);
});

it('refuses a null character anywhere in a body, and keeps nothing of it', async () => {
  const seun = await t.as('seun', 'WORKSPACE');
  const before = await t.prisma.hrCase.count();
  for (const body of [{ title: 'My\u0000 contract', text: 'x' }, { title: 'My contract', text: 'a\u0000b' }, { title: 'My contract', text: 'x', fileIds: ['\u0000'] }]) {
    expect((await seun.post('/hr-cases/mine', body).expect(400)).body.code).toBe('INVALID_CHARACTER');
  }
  expect(await t.prisma.hrCase.count()).toBe(before);
});

it('leaves ordinary text alone, line breaks and other alphabets included', async () => {
  const seun = await t.as('seun', 'WORKSPACE');
  const text = 'Ẹ káàárọ̀,\n\tten % of it 🎉 \\u0000 %00';
  const { id } = (await seun.post('/hr-cases/mine', { title: 'My contract', text }).expect(201)).body;
  expect((await seun.get(`/hr-cases/mine/${id}`).expect(200)).body.entries[0].text).toBe(text);
});
