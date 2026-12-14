const { Model } = require('sequelize');
const isEmail = require('validator/lib/isEmail');
const generateFullName = require('./helpers/generateFullName');
const { FEATURE_FLAGS } = require('../constants');

export default (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      User.belongsTo(models.Region, {
        foreignKey: { name: 'homeRegionId', allowNull: true },
        as: 'homeRegion',
      });
      User.belongsToMany(models.Scope, {
        through: models.Permission,
        foreignKey: 'userId',
        as: 'scopes',
        timestamps: false,
      });
      User.hasMany(models.Permission, { foreignKey: 'userId', as: 'permissions' });
      User.hasMany(models.UserRole, { foreignKey: 'userId', as: 'userRoles' });
      User.belongsToMany(models.Role, {
        through: models.UserRole,
        otherKey: 'roleId',
        foreignKey: 'userId',
        as: 'roles',
      });
      User.hasMany(models.UserSettingOverrides, {
        foreignKey: 'userId',
        as: 'userSettingOverrides',
      });
      User.hasMany(models.ActivityReport, { foreignKey: 'userId', as: 'reports', hooks: true });
      User.hasMany(models.ActivityReportApprover, {
        foreignKey: 'userId',
        as: 'reportApprovers',
        hooks: true,
      });
      User.hasMany(models.CollabReportApprover, {
        foreignKey: 'userId',
        as: 'collabReportApprovers',
        hooks: true,
      });
      User.hasMany(models.ActivityReportCollaborator, {
        foreignKey: 'userId',
        as: 'reportCollaborators',
        hooks: true,
      });
      User.hasMany(models.UserValidationStatus, { foreignKey: 'userId', as: 'validationStatus' });
      User.hasMany(models.SiteAlert, { foreignKey: 'userId', as: 'siteAlerts' });
      User.hasMany(models.Notification, { foreignKey: 'userId', as: 'notifications' });
      User.hasMany(models.NotificationUserState, {
        foreignKey: 'userId',
        as: 'notificationUserStates',
      });

      User.hasMany(models.CommunicationLog, { foreignKey: 'userId', as: 'communicationLogs' });

      // User can belong to a national center through a national center user.
      User.hasMany(models.NationalCenterUser, { foreignKey: 'userId', as: 'nationalCenterUsers' });
      User.hasMany(models.FeedbackSurveyCompletion, {
        foreignKey: 'userId',
        as: 'feedbackSurveyCompletions',
      });
      User.hasMany(models.FeedbackSurveyDefinition, {
        foreignKey: 'createdBy',
        as: 'createdFeedbackSurveys',
      });
      User.belongsToMany(models.NationalCenter, {
        through: models.NationalCenterUser,
        foreignKey: 'userId',
        as: 'nationalCenters',
      });
      User.hasMany(models.CollabReportSpecialist, {
        foreignKey: 'specialistId',
        as: 'collabReportSpecialists',
      });
      User.belongsToMany(models.CollabReport, {
        through: models.CollabReportSpecialist,
        foreignKey: 'specialistId',
        otherKey: 'collabReportId',
        as: 'collabReports',
      });
      User.hasMany(models.CollabReportApprover, {
        foreignKey: 'userId',
        as: 'approvers',
        hooks: true,
      });
      // Session Report Pilot Trainers.
      User.hasMany(models.SessionReportPilotTrainer, {
        foreignKey: 'userId',
        as: 'sessionTrainers',
      });
      User.belongsToMany(models.SessionReportPilot, {
        through: models.SessionReportPilotTrainer,
        foreignKey: 'userId',
        otherKey: 'sessionReportPilotId',
        as: 'sessionReports',
      });
      // Session Report Pilot Approver.
      User.hasMany(models.SessionReportPilot, {
        foreignKey: 'approverId',
        as: 'sessionReportsAsApprover',
      });
      // TTA Request reviewers, approvers and notes.
      User.hasMany(models.TtaRequestReviewer, {
        foreignKey: 'userId',
        as: 'ttaRequestReviewers',
      });
      User.hasMany(models.TtaRequestApprover, {
        foreignKey: 'userId',
        as: 'ttaRequestApprovers',
      });
      User.hasMany(models.TtaRequestNote, {
        foreignKey: 'userId',
        as: 'ttaRequestNotes',
      });
      User.hasMany(models.TtaRequestAssignedStaff, {
        foreignKey: 'userId',
        as: 'ttaRequestAssignedStaff',
      });
      User.belongsToMany(models.TtaRequest, {
        through: models.TtaRequestAssignedStaff,
        foreignKey: 'userId',
        otherKey: 'ttaRequestId',
        as: 'assignedTtaRequests',
      });
    }
  }
  User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: null,
        comment: null,
        primaryKey: true,
        autoIncrement: true,
      },
      homeRegionId: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      hsesUserId: {
        type: DataTypes.STRING,
        unique: true,
        allowNull: true,
      },
      hsesUsername: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      hsesAuthorities: {
        type: DataTypes.ARRAY(DataTypes.STRING),
        allowNull: true,
      },
      name: DataTypes.STRING,
      phoneNumber: DataTypes.STRING,
      email: {
        type: DataTypes.STRING,
        unique: true,
        validate: {
          isEmailOrEmpty(value, next) {
            if (!value || value === '' || isEmail(value)) {
              return next();
            }
            return next('email is invalid');
          },
        },
      },
      flags: {
        // A string array rather than an enum array: Sequelize caches enum OIDs at startup, so
        // enum arrays come back as raw strings after a DB restore until the app restarts.
        type: DataTypes.ARRAY(DataTypes.STRING),
        // An untyped '{}' literal rather than [], which Sequelize can inline as
        // ARRAY[]::VARCHAR(255)[] (e.g. findOrCreate's insert). That typed expression can't be
        // assigned to the legacy enum-array column, so it would break sign-ins between deploy and
        // migration; '{}' is valid for either column type.
        defaultValue: sequelize.literal("'{}'"),
        validate: {
          flagsValid(value) {
            if (value === null || value === undefined) {
              return;
            }
            if (!Array.isArray(value)) {
              throw new Error('Flags must be an array');
            }
            const allowed = new Set(FEATURE_FLAGS);
            value.forEach((flag) => {
              if (!allowed.has(flag)) {
                throw new Error(`Invalid feature flag: ${flag}`);
              }
            });
          },
        },
      },
      fullName: {
        type: DataTypes.VIRTUAL,
        get() {
          return generateFullName(this.name, this.roles);
        },
      },
      nameWithNationalCenters: {
        type: DataTypes.VIRTUAL,
        get() {
          const centers = `, ${(this.nationalCenters || []).map((center) => center.name).join(', ')}`;
          return `${this.fullName}${centers}`;
        },
      },
      lastLogin: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: sequelize.literal('now()'),
      },
    },
    {
      sequelize,
      modelName: 'User',
    }
  );
  return User;
};
