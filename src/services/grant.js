import { Op } from 'sequelize';
import { Grant, Recipient, sequelize } from '../models';

export async function statesByGrantRegion(regions) {
  const grants = await Grant.unscoped().findAll({
    attributes: [[sequelize.fn('DISTINCT', sequelize.col('stateCode')), 'stateCode']],
    where: {
      stateCode: {
        [Op.not]: null,
      },
      regionId: regions,
    },
    raw: true,
    order: ['stateCode'],
  });

  return grants.map((grant) => grant.stateCode);
}

export async function grantById(grantId) {
  return Grant.findOne({
    attributes: [
      'id',
      'cdi',
      'number',
      'status',
      'startDate',
      'endDate',
      'regionId',
      'recipientId',
    ],
    include: [
      {
        model: Recipient,
        as: 'recipient',
      },
    ],
    where: {
      id: grantId,
    },
  });
}

/**
 * Looks up the region of each grant id, including inactive grants, so callers can
 * authorize a request against the regions of the grants it actually names.
 *
 * @param {number[]} grantIds
 * @returns {Promise<{ id: number, regionId: number }[]>} one entry per grant that exists
 */
export async function grantRegionsById(grantIds) {
  return Grant.unscoped().findAll({
    attributes: ['id', 'regionId'],
    where: { id: grantIds },
    raw: true,
  });
}
