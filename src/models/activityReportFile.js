const { Model } = require('sequelize');
const { beforeDestroy } = require('./hooks/activityReportFile');

export default (sequelize, DataTypes) => {
  class ActivityReportFile extends Model {
    static associate(models) {
      ActivityReportFile.belongsTo(models.ActivityReport, {
        foreignKey: 'activityReportId',
        as: 'activityReport',
      });
      ActivityReportFile.belongsTo(models.File, { foreignKey: 'fileId', as: 'file' });
    }
  }
  ActivityReportFile.init(
    {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: DataTypes.INTEGER,
      },
      activityReportId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      fileId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'ActivityReportFile',
      indexes: [
        {
          unique: true,
          name: 'activity_report_files_activity_report_id_file_id_uniq',
          fields: ['activityReportId', 'fileId'],
        },
      ],
      hooks: {
        beforeDestroy: async (instance, options) => beforeDestroy(sequelize, instance, options),
      },
    }
  );
  return ActivityReportFile;
};
