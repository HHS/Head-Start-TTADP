import { Op } from 'sequelize';
import { sequelize } from '../../models';
import { validatedIdArray } from '../utils';
import { matchesNoOne } from './utils';

/** users who have any of the given roles (by role id) */
export function withRoles(roleIds: string[]) {
  const ids = validatedIdArray(roleIds);

  if (!ids.length) {
    return matchesNoOne();
  }

  return {
    id: {
      [Op.in]: sequelize.literal(
        `(SELECT "userId" FROM "UserRoles" WHERE "roleId" IN (${ids.join(', ')}))`
      ),
    },
  };
}
