/**
 * Allowlists of the request-body fields a client may set when creating or saving
 * an Activity Report or a Collaboration Report.
 *
 * Anything not listed here is dropped before the body reaches the service layer,
 * so a client cannot set server-controlled fields such as status, ownership,
 * or approval timestamps. When adding a column or association to either
 * model, add it here if users edit it, or to PROTECTED_REPORT_FIELDS if they don't.
 */

/**
 * Fields only the server may set. Never accepted from a client save or create.
 */
export const PROTECTED_REPORT_FIELDS = [
  'id',
  'userId',
  'lastUpdatedById',
  'submissionStatus',
  'calculatedStatus',
  'approvedAt',
  'approvedAtTimezone',
  'submittedDate',
  'submittedAt',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'imported',
  'legacyId',
  'revision',
] as const;

/**
 * Fields a client may set on create only. regionId can't change after creation.
 */
export const CREATE_ONLY_REPORT_FIELDS = ['regionId'] as const;

export const ACTIVITY_REPORT_EDITABLE_FIELDS = [
  // ActivityReport columns
  'ECLKCResourcesUsed',
  'nonECLKCResourcesUsed',
  'additionalNotes',
  'numberOfParticipants',
  'numberOfParticipantsInPerson',
  'numberOfParticipantsVirtually',
  'deliveryMethod',
  'activityReason',
  'reason',
  'version',
  'duration',
  'endDate',
  'startDate',
  'activityRecipientType',
  'requester',
  'targetPopulations',
  'language',
  'virtualDeliveryType',
  'participants',
  'topics',
  'programTypes',
  'context',
  'pageState',
  'ttaType',
  'creatorRole',
  // Associated data, saved separately by createOrUpdate
  'activityRecipients',
  'activityReportCollaborators',
  'approverUserIds',
  'goals',
  'recipientNextSteps',
  'specialistNextSteps',
  'recipientsWhoHaveGoalsThatShouldBeRemoved',
] as const;

export const COLLAB_REPORT_EDITABLE_FIELDS = [
  // CollabReport columns
  'name',
  'participants',
  'otherParticipants',
  'hasDataUsed',
  'otherDataUsed',
  'hasGoals',
  'startDate',
  'endDate',
  'duration',
  'isStateActivity',
  'conductMethod',
  'description',
  // Associated data, saved separately by createOrUpdateReport
  'approvers',
  'collabReportSpecialists',
  'reportReasons',
  'steps',
  'dataUsed',
  'statesInvolved',
  'reportGoals',
] as const;

/**
 * Returns a new object holding only the allowlisted keys present in body.
 * Returns null for a malformed or empty body, distinct from a valid partial update.
 * Express's JSON parser turns a request with no body into {}, so an empty object
 * is treated as a missing body.
 */
export function pickEditableFields(
  body: unknown,
  allowedFields: readonly string[]
): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }

  const source = body as Record<string, unknown>;
  if (Object.keys(source).length === 0) {
    return null;
  }

  return allowedFields.reduce<Record<string, unknown>>((picked, field) => {
    if (Object.hasOwn(source, field)) {
      picked[field] = source[field];
    }
    return picked;
  }, {});
}
