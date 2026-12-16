const { Model } = require('sequelize');
const { SOURCE_FIELD } = require('../constants');
const { afterCreate, afterDestroy } = require('./hooks/activityReportGoalResource');

export default (sequelize, DataTypes) => {
  class ActivityReportGoalResource extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      ActivityReportGoalResource.belongsTo(models.ActivityReportGoal, {
        foreignKey: 'activityReportGoalId',
        onDelete: 'cascade',
        as: 'activityReportGoal',
      });
      ActivityReportGoalResource.belongsTo(models.Resource, {
        foreignKey: 'resourceId',
        as: 'resource',
      });
    }
  }
  ActivityReportGoalResource.init(
    {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      activityReportGoalId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      resourceId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      sourceFields: {
        allowNull: true,
        default: null,
        type: DataTypes.ARRAY(DataTypes.ENUM(Object.values(SOURCE_FIELD.REPORTGOAL))),
      },
      isAutoDetected: {
        type: new DataTypes.VIRTUAL(DataTypes.BOOLEAN, ['sourceFields']),
        get() {
          // eslint-disable-next-line global-require
          const { calculateIsAutoDetectedForActivityReportGoal } = require('../services/resource');
          return calculateIsAutoDetectedForActivityReportGoal(this.get('sourceFields'));
        },
      },
    },
    {
      sequelize,
      modelName: 'ActivityReportGoalResource',
      indexes: [
        {
          unique: true,
          name: 'activity_report_goal_resources_arg_id_resource_id_uniq',
          fields: ['activityReportGoalId', 'resourceId'],
        },
      ],
      hooks: {
        afterCreate: async (instance, options) => afterCreate(sequelize, instance, options),
        afterDestroy: async (instance, options) => afterDestroy(sequelize, instance, options),
      },
    }
  );
  return ActivityReportGoalResource;
};
