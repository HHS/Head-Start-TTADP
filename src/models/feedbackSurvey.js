const { Model } = require('sequelize');

export default (sequelize, DataTypes) => {
  class FeedbackSurvey extends Model {
    // Answers are anonymous; audit rows would record who submitted them (see the create migration)
    static noAudit = true;

    static associate(models) {
      FeedbackSurvey.belongsTo(models.FeedbackSurveyDefinition, {
        foreignKey: 'surveyId',
        as: 'survey',
      });
      FeedbackSurvey.belongsTo(models.FeedbackSurveyQuestion, {
        foreignKey: 'questionId',
        as: 'question',
      });
    }
  }

  FeedbackSurvey.init(
    {
      // Random rather than sequential so answer order can't be matched to completion order
      id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: sequelize.literal('gen_random_uuid()'),
      },
      regionId: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      userRoles: {
        type: DataTypes.ARRAY(DataTypes.STRING),
        allowNull: false,
        defaultValue: sequelize.literal('(ARRAY[]::character varying[])::character varying(255)[]'),
      },
      pageId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      surveyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      questionId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      response: {
        type: DataTypes.ENUM('yes', 'no'),
        allowNull: false,
        validate: {
          isIn: {
            args: [['yes', 'no']],
            msg: 'Response must be one of yes or no',
          },
        },
      },
      comment: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      // Date only: a precise time could be matched to the user's completion
      submittedAt: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'FeedbackSurvey',
      tableName: 'FeedbackSurveys',
      timestamps: false,
    }
  );

  return FeedbackSurvey;
};
