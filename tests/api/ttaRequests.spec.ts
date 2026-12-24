import { expect, test } from '@playwright/test';
import Joi from 'joi';
import { root, validateSchema } from './common';

// an admin, who can read TTA requests in every region
const headers = { 'playwright-user-id': '1' };

const person = Joi.object({ id: Joi.number().required(), name: Joi.string().required() });

/** a request as the TTA request tables list it */
const listItemSchema = Joi.object({
  id: Joi.number().required(),
  displayId: Joi.string().required(),
  regionId: Joi.number().required(),
  recipientId: Joi.number().allow(null).required(),
  status: Joi.string().required(),
  createdAt: Joi.string().isoDate().required(),
  submittedAt: Joi.string().isoDate().allow(null).required(),
  approvedAt: Joi.string().isoDate().allow(null).required(),
  declinedAt: Joi.string().isoDate().allow(null).required(),
  creator: person.required(),
  reviewer: person.allow(null).required(),
  recipient: person.allow(null).required(),
  goalTemplate: Joi.object({
    id: Joi.number().required(),
    templateName: Joi.string().required(),
    standard: Joi.string().allow(null).required(),
  })
    .allow(null)
    .required(),
  grants: Joi.array()
    .items(Joi.object({ id: Joi.number().required(), stateCode: Joi.string().allow(null) }))
    .required(),
  approvers: Joi.array()
    .items(
      Joi.object({
        id: Joi.number().required(),
        userId: Joi.number().required(),
        status: Joi.string().allow(null).required(),
        user: person.allow(null).required(),
      })
    )
    .required(),
  assignedStaff: Joi.array().items(person).required(),
});

const listSchema = Joi.object({
  count: Joi.number().required(),
  rows: Joi.array().items(listItemSchema).required(),
});

test.describe('get /tta-requests', () => {
  for (const path of ['tta-requests', 'tta-requests/resolved']) {
    test(`/${path} lists the requests in the filtered regions`, async ({ request }) => {
      const response = await request.get(`${root}/${path}?region.in[]=1`, { headers });

      expect(response.status()).toBe(200);
      await validateSchema(response, listSchema, expect);
      const { rows } = await response.json();
      expect(rows.every(({ regionId }) => regionId === 1)).toBe(true);
    });

    for (const query of ['region.in[]=abc', 'region.nin=abc', 'region.in[]=-1']) {
      test(`/${path}?${query}, invalid region`, async ({ request }) => {
        const response = await request.get(`${root}/${path}?${query}`, { headers });

        expect(response.status()).toBe(400);
      });
    }
  }

  test('/region/:regionId/recipient/:recipientId lists the recipient requests', async ({
    request,
  }) => {
    const response = await request.get(`${root}/tta-requests/region/1/recipient/1`, { headers });

    expect(response.status()).toBe(200);
    await validateSchema(response, listSchema, expect);
  });

  test('/region/:regionId/recipient/:recipientId/resolved lists the recipient resolved requests', async ({
    request,
  }) => {
    const response = await request.get(`${root}/tta-requests/region/1/recipient/1/resolved`, {
      headers,
    });

    expect(response.status()).toBe(200);
    await validateSchema(response, listSchema, expect);
  });

  test('/region/:regionId/recipient/:recipientId, invalid region', async ({ request }) => {
    const response = await request.get(`${root}/tta-requests/region/1e1/recipient/1`, { headers });

    expect(response.status()).toBe(400);
  });
});
