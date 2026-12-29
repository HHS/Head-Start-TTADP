export const COLLAB_REPORT_CONDUCT_METHODS: ReadonlyArray<{ label: string; value: string }>;
export const COLLAB_REPORT_REASONS: Readonly<Record<string, string>>;
export const COLLAB_REPORT_DATA: Readonly<Record<string, string>>;
// Targeted TypeScript declaration overlay for runtime constants whose
// literal-typed shape must flow to consumers (notably the shared
// notification types in src/notifications.d.ts, which
// derives string-literal unions from these objects via `typeof`).
//
// Only declare exports here that need literal-type narrowing. Other exports
// from constants.js continue to be inferred from the JS source as-is.

export const NOTIFICATION_TYPES: {
  readonly ACTIVITY_REPORT_COLLABORATOR_ADDED: 'collaboratorAssigned';
  readonly ACTIVITY_REPORT_NEEDS_ACTION: 'changesRequested';
  readonly ACTIVITY_REPORT_NEEDS_ACTION_COLLABORATOR: 'changesRequestedCollaborator';
  readonly ACTIVITY_REPORT_NEEDS_ACTION_APPROVER: 'changesRequestedApprover';
  readonly ACTIVITY_REPORT_SUBMITTED: 'approverAssigned';
  readonly ACTIVITY_REPORT_SUBMITTED_COLLABORATOR: 'approverAssignedCollaborator';
  readonly ACTIVITY_REPORT_SUBMITTED_CREATOR: 'approverAssignedCreator';
  readonly ACTIVITY_REPORT_APPROVED: 'reportApproved';
  readonly ACTIVITY_REPORT_APPROVED_APPROVER: 'reportApprovedApprover';
  readonly ACTIVITY_REPORT_RECIPIENT_REPORT_APPROVED: 'recipientReportApproved';
  readonly ACTIVITY_REPORT_RESUBMITTED: 'activityReportResubmitted';
  readonly ACTIVITY_REPORT_RESUBMITTED_APPROVER: 'activityReportResubmittedApprover';
  readonly ACTIVITY_REPORT_RESUBMITTED_CREATOR: 'activityReportResubmittedCreator';
  readonly COLLAB_REPORT_COLLABORATOR_ADDED: 'collabReportCollaboratorAdded';
  readonly COLLAB_REPORT_SUBMITTED: 'collabReportSubmitted';
  readonly COLLAB_REPORT_RESUBMITTED: 'collabReportResubmitted';
  readonly COLLAB_REPORT_NEEDS_ACTION: 'collabReportNeedsAction';
  readonly COLLAB_REPORT_APPROVED: 'collabReportApproved';
  readonly TRAINING_REPORT_POC_ADDED: 'trainingReportPocAdded';
  readonly TRAINING_REPORT_COLLABORATOR_ADDED: 'trainingReportCollaboratorAdded';
  readonly TRAINING_REPORT_SESSION_CREATED: 'trainingReportSessionCreated';
  readonly TRAINING_REPORT_SESSION_SUBMITTED: 'trainingReportSessionSubmitted';
  readonly TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR: 'trainingReportSessionSubmittedCollaborator';
  readonly TRAINING_REPORT_SESSION_NEEDS_ACTION: 'trainingReportSessionNeedsAction';
  readonly TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR: 'trainingReportSessionNeedsActionCollaborator';
  readonly TRAINING_REPORT_SESSION_NEEDS_ACTION_POC: 'trainingReportSessionNeedsActionPoc';
  readonly TRAINING_REPORT_SESSION_RESUBMITTED: 'trainingReportSessionResubmitted';
  readonly TRAINING_REPORT_SESSION_RESUBMITTED_COLLABORATOR: 'trainingReportSessionResubmittedCollaborator';
  readonly TRAINING_REPORT_SESSION_RESUBMITTED_CREATOR_POC: 'trainingReportSessionResubmittedCreatorPoc';
  readonly TRAINING_REPORT_EVENT_COMPLETED: 'trainingReportEventCompleted';
  readonly TRAINING_REPORT_TASK_DUE: 'trainingReportTaskDueNotifications';
  readonly TRAINING_REPORT_EVENT_IMPORTED: 'trainingReportEventImported';
  readonly TRAINING_REPORT_EVENT_INFO_MISSING: 'trainingReportEventInfoMissing';
  readonly TRAINING_REPORT_EVENT_INFO_PAST_DUE: 'trainingReportEventInfoPastDue';
  readonly TRAINING_REPORT_SESSION_INFO_MISSING: 'trainingReportSessionInfoMissing';
  readonly TRAINING_REPORT_SESSION_INFO_PAST_DUE: 'trainingReportSessionInfoPastDue';
  readonly TRAINING_REPORT_NO_SESSIONS_CREATED: 'trainingReportNoSessionsCreated';
  readonly TRAINING_REPORT_NO_SESSIONS_PAST_DUE: 'trainingReportNoSessionsPastDue';
  readonly TRAINING_REPORT_EVENT_NOT_COMPLETED: 'trainingReportEventNotCompleted';
  readonly TRAINING_REPORT_EVENT_NOT_COMPLETED_PAST_DUE: 'trainingReportEventNotCompletedPastDue';
  readonly COMMUNICATION_LOG_TTA_STAFF_ADDED: 'communicationLogTtaStaffAdded';
  readonly COMMUNICATION_LOG_RECIPIENT_IN_GROUP: 'communicationLogRecipientInGroup';
  readonly MONITORING_GOAL_ADDED: 'monitoringGoalAdded';
  readonly MONITORING_DATA_RECEIVED: 'monitoringDataReceived';
  readonly GROUP_CO_OWNER_ADDED: 'groupCoOwnerAdded';
  readonly GROUP_SHARED: 'groupShared';
  readonly SYSTEM_PLANNED_OUTAGE: 'systemPlannedOutage';
  readonly SYSTEM_UNPLANNED_OUTAGE: 'systemUnplannedOutage';
};

export const USER_SETTINGS: {
  readonly EMAIL: {
    readonly KEYS: {
      readonly SUBMITTED_FOR_REVIEW: 'emailWhenReportSubmittedForReview';
      readonly CHANGE_REQUESTED: 'emailWhenChangeRequested';
      readonly APPROVAL: 'emailWhenReportApproval';
      readonly COLLABORATOR_ADDED: 'emailWhenAppointedCollaborator';
      readonly RECIPIENT_APPROVAL: 'emailWhenRecipientReportApprovedProgramSpecialist';
    };
    readonly VALUES: {
      readonly NEVER: 'never';
      readonly IMMEDIATELY: 'immediately';
      readonly DAILY_DIGEST: 'today';
      readonly WEEKLY_DIGEST: 'this week';
      readonly MONTHLY_DIGEST: 'this month';
    };
  };
};

export const EMAIL_NOTIFICATION_SETTING_KEYS: readonly [
  'emailWhenReportSubmittedForReview',
  'emailWhenChangeRequested',
  'emailWhenReportApproval',
  'emailWhenAppointedCollaborator',
  'emailWhenRecipientReportApprovedProgramSpecialist',
  'emailWhenCollaboratorReportSubmittedForReview',
  'emailWhenCreatorReportSubmittedForReview',
  'emailWhenCollabReportSubmittedForReview',
  'emailWhenCollaborationReportSubmittedForReview',
  'emailWhenCollaborationReportCollaboratorSubmitted',
  'emailWhenCollaborationChangeRequested',
  'emailWhenCollaborationReportApproved',
  'emailWhenAddedAsCollaborationCollaborator',
  'emailWhenAddedAsTTAStaffCommLog',
  'emailWhenAddedAsRecipientCommLog',
  'emailWhenAddedAsPocTrainingReport',
  'emailWhenAddedAsCollaboratorTrainingReport',
  'emailWhenSessionSubmittedCollaboratorTrainingReport',
  'emailWhenSessionReviewRequestedTrainingReport',
  'emailWhenSessionChangesRequestedTrainingReport',
  'emailWhenEventImportedTrainingReport',
  'emailWhenSessionDetails20DaysCreatorCollaborator',
  'emailWhenNoSessionsCreatorCollaborator',
  'emailWhenNoSessionsPoc',
  'emailWhenEventDetails20DaysCreatorCollaborator',
  'emailWhenEventNotCompleted',
  'emailWhenPlannedOutage',
  'emailWhenUnplannedOutage',
  'emailWhenMonitoringDetailsAdded',
  'emailWhenAddedAsCoOwner',
  'emailWhenSharedMyGroup',
];

export const IMMEDIATE_ONLY_EMAIL_SETTING_KEYS: readonly [
  'emailWhenEventDetails20DaysCreatorCollaborator',
  'emailWhenSessionDetails20DaysCreatorCollaborator',
];

export const IN_APP_NOTIFICATION_SETTING_KEYS: readonly [
  'inAppWhenReportSubmittedForReview',
  'inAppWhenChangeRequested',
  'inAppWhenReportApproval',
  'inAppWhenAppointedCollaborator',
  'inAppWhenRecipientReportApprovedProgramSpecialist',
  'inAppWhenCollaboratorReportSubmittedForReview',
  'inAppWhenCreatorReportSubmittedForReview',
  'inAppWhenCollabReportSubmittedForReview',
  'inAppWhenCollaborationReportSubmittedForReview',
  'inAppWhenCollaborationReportCollaboratorSubmitted',
  'inAppWhenCollaborationChangeRequested',
  'inAppWhenCollaborationReportApproved',
  'inAppWhenAddedAsCollaborationCollaborator',
  'inAppWhenAddedAsTTAStaffCommLog',
  'inAppWhenAddedAsRecipientCommLog',
  'inAppWhenAddedAsPocTrainingReport',
  'inAppWhenAddedAsCollaboratorTrainingReport',
  'inAppWhenSessionSubmittedCollaboratorTrainingReport',
  'inAppWhenSessionReviewRequestedTrainingReport',
  'inAppWhenSessionChangesRequestedTrainingReport',
  'inAppWhenEventImportedTrainingReport',
  'inAppWhenSessionDetails20DaysCreatorCollaborator',
  'inAppWhenNoSessionsCreatorCollaborator',
  'inAppWhenNoSessionsPoc',
  'inAppWhenEventDetails20DaysCreatorCollaborator',
  'inAppWhenEventNotCompleted',
  'inAppWhenPlannedOutage',
  'inAppWhenMonitoringDetailsAdded',
  'inAppWhenAddedAsCoOwner',
  'inAppWhenSharedMyGroup',
];

export const TTA_REQUEST_STATUSES: {
  readonly DRAFT: 'draft';
  readonly SUBMITTED: 'submitted';
  readonly NEEDS_ACTION: 'needs_action';
  readonly AWAITING_APPROVAL: 'awaiting_approval';
  readonly APPROVED: 'approved';
  readonly DECLINED: 'declined';
};

export const TTA_REQUEST_STEPS: {
  readonly CREATOR: 'creator';
  readonly REVIEWER: 'reviewer';
  readonly APPROVER: 'approver';
};

export const TTA_REQUEST_NOTE_ACTIONS: {
  readonly SUBMITTED: 'submitted';
  readonly NEEDS_ACTION: 'needs_action';
  readonly SENT_FOR_APPROVAL: 'sent_for_approval';
  readonly APPROVED: 'approved';
  readonly DECLINED: 'declined';
};

export const TTA_REQUEST_REVIEW_STATUSES: {
  readonly NEEDS_ACTION: 'needs_action';
  readonly APPROVED: 'approved';
  readonly DECLINED: 'declined';
};

export const TTA_REQUEST_MAX_ASSIGNED_STAFF: 5;

export const TTA_REQUEST_ASSIGNABLE_ROLES: readonly [
  'HS',
  'SS',
  'ECS',
  'GS',
  'FES',
  'TTAC',
  'ECM',
  'GSM',
];

export const TTA_REQUEST_ORIGINATORS: readonly [
  'Central Office',
  'Recipient',
  'Regional Office',
  'TTA Staff',
];

export const TTA_REQUEST_MONITORING_STANDARD: 'Monitoring';

export const TIMELINE_FILTER_TOPICS: readonly ['date', 'purpose', 'standard', 'eventType'];

export const TIMELINE_DATE_FILTER_CONDITIONS: readonly [
  'is',
  'is within',
  'is on or after',
  'is on or before',
];

export const TIMELINE_SELECT_FILTER_CONDITIONS: readonly ['is', 'is not'];

export const TIMELINE_EVENT_TYPES: readonly [
  'Email communication',
  'Phone communication',
  'In person communication',
  'Virtual communication',
  'TTA activity',
  'Training session',
  'Goal added',
  'Goal suspended',
  'Goal closed',
  'Goal reopened',
  'TTA request',
  'Monitoring report received',
];
