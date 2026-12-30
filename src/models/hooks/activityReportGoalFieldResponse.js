const { Sequelize } = require('sequelize');

// Model.update ignores include, so the updates below filter on the report goal's goalId directly.
const goalIdOfReportGoal = async (sequelize, activityReportGoalId, options) => {
  const activityReportGoal = await sequelize.models.ActivityReportGoal.findByPk(
    activityReportGoalId,
    { attributes: ['goalId'], transaction: options?.transaction }
  );
  return activityReportGoal?.goalId;
};

const propagateOnAR = async (sequelize, instance, options) => {
  const goalId = await goalIdOfReportGoal(sequelize, instance.activityReportGoalId, options);
  if (!goalId) return null;
  return sequelize.models.GoalFieldResponse.update(
    { onAR: true },
    {
      where: { goalId, goalTemplateFieldPromptId: instance.goalTemplateFieldPromptId },
      transaction: options?.transaction,
    }
  );
};

const recalculateOnAR = async (sequelize, instance, options) => {
  const goalId = await goalIdOfReportGoal(sequelize, instance.activityReportGoalId, options);
  if (!goalId) return null;
  return sequelize.models.GoalFieldResponse.update(
    {
      onAR: Sequelize.literal(`COALESCE ((
      SELECT
        COUNT(arg.id) > 0 "onAR"
      FROM "Goals" g
      LEFT JOIN "ActivityReportGoals" arg
      ON g.id = arg."goalId"
      LEFT JOIN "ActivityReportGoalFieldResponses" argfr
      ON arg.id = argfr."activityReportGoalId"
      WHERE g.id = "GoalFieldResponses"."goalId"
      AND arg."id" != ${instance.activityReportGoalId}
      AND argfr."goalTemplateFieldPromptId" = ${instance.goalTemplateFieldPromptId}
      GROUP BY 1=1
    ), FALSE)`),
    },
    {
      where: { goalId, goalTemplateFieldPromptId: instance.goalTemplateFieldPromptId },
      transaction: options?.transaction,
    }
  );
};

const afterCreate = async (sequelize, instance, options) =>
  Promise.all([propagateOnAR(sequelize, instance, options)]);

const afterDestroy = async (sequelize, instance, options) =>
  Promise.all([recalculateOnAR(sequelize, instance, options)]);

export { afterCreate, afterDestroy, propagateOnAR, recalculateOnAR };
