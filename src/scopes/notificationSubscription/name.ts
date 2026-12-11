import { Op } from 'sequelize';
import escapeLike from '../../lib/escapeLike';

const MAX_NAME_LENGTH = 100;

/** users whose name, email or HSES username contains any of the given terms */
export function withName(names: string[]) {
  const terms = names
    .filter((n) => typeof n === 'string')
    .map((n) => n.trim().slice(0, MAX_NAME_LENGTH))
    .filter(Boolean);

  if (!terms.length) {
    return {};
  }

  return {
    [Op.or]: terms.flatMap((term) => {
      const pattern = `%${escapeLike(term)}%`;
      return [
        { name: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
        { hsesUsername: { [Op.iLike]: pattern } },
      ];
    }),
  };
}
