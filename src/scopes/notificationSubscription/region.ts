import { Op } from 'sequelize';
import { validatedIdArray } from '../utils';

export function withHomeRegion(regions: string[]) {
  return {
    homeRegionId: {
      [Op.in]: validatedIdArray(regions),
    },
  };
}
