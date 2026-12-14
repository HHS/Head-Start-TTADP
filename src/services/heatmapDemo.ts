import Joi from 'joi';

const clicks = Joi.number().integer().min(0).max(100).required();
const view = Joi.object({
  overview: clicks,
  trends: clicks,
  resources: clicks,
  depth: Joi.number().valid(0, 25, 50, 75, 100).required(),
})
  .required()
  .strict();

export function createHeatmap() {
  const totals = {
    views: 0,
    overview: 0,
    trends: 0,
    resources: 0,
    reach25: 0,
    reach50: 0,
    reach75: 0,
    reach100: 0,
  };

  return {
    add(body: unknown) {
      const { error, value } = view.validate(body);
      if (error) return false;
      totals.views += 1;
      totals.overview += value.overview;
      totals.trends += value.trends;
      totals.resources += value.resources;
      if (value.depth >= 25) totals.reach25 += 1;
      if (value.depth >= 50) totals.reach50 += 1;
      if (value.depth >= 75) totals.reach75 += 1;
      if (value.depth === 100) totals.reach100 += 1;
      return true;
    },
    results: () => ({ ...totals }),
  };
}
