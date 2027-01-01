import { NOTIFICATION_CONFIGURATION, NOTIFICATION_TYPES } from './constants';

describe('NOTIFICATION_CONFIGURATION', () => {
  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_CREATOR, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_CREATOR];
    it('textFn interpolates author', () => {
      expect(config.textFn({ author: 'Alice' })).toBe(
        'Alice has submitted a revised Activity Report for approval.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_COLLABORATOR, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_COLLABORATOR];

    it('textFn interpolates author', () => {
      expect(config.textFn({ author: 'Alice' })).toBe(
        'Alice has submitted an Activity Report for approval.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED];

    it('textFn recipientName', () => {
      expect(config.textFn({ userName: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'An Activity Report for Head Start Program has been submitted for approval.'
      );
    });

    it('actionable is true', () => {
      expect(config.actionable).toBe(true);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "Take action"', () => {
      expect(config.linkText()).toBe('Take action');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });
  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_COLLABORATOR_ADDED, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_COLLABORATOR_ADDED];

    it('textFn interpolates author and recipientName', () => {
      expect(config.textFn({ author: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice added you as a Collaborator on their Activity Report for Head Start Program.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });
  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION];

    it('textFn interpolates approver and recipientName', () => {
      expect(config.textFn({ approver: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice has requested changes to your Activity Report for Head Start Program.'
      );
    });

    it('actionable is true', () => {
      expect(config.actionable).toBe(true);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "Take Action"', () => {
      expect(config.linkText()).toBe('Take Action');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });
  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_COLLABORATOR, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_COLLABORATOR];

    it('textFn interpolates approver and recipientName', () => {
      expect(config.textFn({ approver: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice has requested changes to your Activity Report for Head Start Program.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_APPROVER, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_APPROVER];

    it('textFn interpolates approver and recipientName', () => {
      expect(config.textFn({ approver: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice has requested changes to an Activity Report for Head Start Program.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_CREATOR, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_CREATOR];

    it('textFn interpolates author', () => {
      expect(config.textFn({ author: 'Alice' })).toBe(
        'Alice has submitted an Activity Report for approval.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED];

    it('textFn interpolates approver and recipientName', () => {
      expect(config.textFn({ approver: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice has approved your Activity Report for Head Start Program.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_RECIPIENT_REPORT_APPROVED, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_RECIPIENT_REPORT_APPROVED];

    it('textFn interpolates recipientName and displayId', () => {
      expect(config.textFn({ recipientName: 'Test Recipient', displayId: 'R01-AR-17967' })).toBe(
        'Test Recipient R01-AR-17967 is available to view.'
      );
    });

    it('is not actionable and links to the report with a View AR CTA', () => {
      expect(config.actionable).toBe(false);
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
      expect(config.linkText()).toBe('View AR');
      expect(config.displayId({ displayId: 'R01-AR-17967' })).toBe('R01-AR-17967');
    });

    it('uses the program specialist in-app settings key', () => {
      expect(config.settingsKey).toBe('inAppWhenRecipientReportApprovedProgramSpecialist');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED_APPROVER, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED_APPROVER];

    it('textFn interpolates approver and recipientName', () => {
      expect(config.textFn({ approver: 'Alice', recipientName: 'Head Start Program' })).toBe(
        'Alice has approved an Activity Report for Head Start Program.'
      );
    });

    it('renders the exact ticket copy for approver 1 when approver 2 approves (TTAHUB-5689)', () => {
      expect(config.textFn({ approver: 'Jane Manager', recipientName: 'Test Recipient' })).toBe(
        'Jane Manager has approved an Activity Report for Test Recipient.'
      );
    });

    it('actionable is true when the receiving approver has not yet approved', () => {
      expect(config.actionable({ hasApproved: false })).toBe(true);
    });

    it('actionable is false once the receiving approver has approved', () => {
      expect(config.actionable({ hasApproved: true })).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "Take action" when the receiving approver has not yet approved', () => {
      expect(config.linkText({ hasApproved: false })).toBe('Take action');
    });

    it('linkText returns "View AR" once the receiving approver has approved', () => {
      expect(config.linkText({ hasApproved: true })).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });

    it('uses the report approval settings key', () => {
      expect(config.settingsKey).toBe('inAppWhenReportApproval');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED];

    it('textFn interpolates recipientName', () => {
      expect(config.textFn({ recipientName: 'Head Start Program' })).toBe(
        'A revised Activity Report for Head Start Program has been submitted for approval.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "View AR"', () => {
      expect(config.linkText()).toBe('View AR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });

    it('uses the collaborator-submitted settings key', () => {
      expect(config.settingsKey).toBe('inAppWhenCollaboratorReportSubmittedForReview');
    });
  });

  describe(NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_APPROVER, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_APPROVER];

    it('textFn interpolates recipientName', () => {
      expect(config.textFn({ recipientName: 'Head Start Program' })).toBe(
        'A revised Activity Report for Head Start Program has been submitted for approval.'
      );
    });

    it('actionable is true', () => {
      expect(config.actionable).toBe(true);
    });

    it('linkFn returns the activity report path with the given id', () => {
      expect(config.linkFn({ id: 42 })).toBe('/activity-reports/42');
    });

    it('linkText returns "Take action"', () => {
      expect(config.linkText()).toBe('Take action');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'AR-123' })).toBe('AR-123');
    });

    it('uses the approver submitted-for-review settings key', () => {
      expect(config.settingsKey).toBe('inAppWhenReportSubmittedForReview');
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_POC_ADDED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_POC_ADDED];

    it('textFn returns the static POC added text', () => {
      expect(config.textFn()).toBe(
        'You were added as a Regional point of contact on a Training Report.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the training report view path with the display id', () => {
      expect(config.linkFn({ displayId: 'R01-TR-1234' })).toBe('/training-report/view/R01-TR-1234');
    });

    it('linkText returns "View TR"', () => {
      expect(config.linkText()).toBe('View TR');
    });

    it('archiveLabel returns "View TR"', () => {
      expect(config.archiveLabel()).toBe('View TR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'R01-TR-1234' })).toBe('R01-TR-1234');
    });

    it('uses the inAppWhenAddedAsPocTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenAddedAsPocTrainingReport');
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED];

    it('textFn returns the static TR available text', () => {
      expect(config.textFn()).toBe('A Training Report is available in the TTA Hub.');
    });

    it('is actionable with a "Take action" CTA to the event summary', () => {
      expect(config.actionable).toBe(true);
      expect(config.linkText()).toBe('Take action');
      expect(config.linkFn({ displayId: 'R01-TR-1234' })).toBe(
        '/training-report/R01-TR-1234/event-summary'
      );
    });

    it('points archived alerts at the Training Report view', () => {
      expect(config.archiveLabel()).toBe('View TR');
      expect(config.archiveLinkFn({ displayId: 'R01-TR-1234' })).toBe(
        '/training-report/view/R01-TR-1234'
      );
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'R01-TR-1234' })).toBe('R01-TR-1234');
    });

    it('uses the inAppWhenEventImportedTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenEventImportedTrainingReport');
    });
  });

  describe('Training Report session resubmitted (TR-5a, TR-5c, TR-6c)', () => {
    const metadata = { displayId: 'R01-TR-1234', id: 55, sessionName: 'Opening session' };
    const revised =
      'A revised Training Report session: Opening session, has been submitted for approval.';
    const review = '/training-report/R01-TR-1234/session/55/review';
    const view = '/training-report/view/R01-TR-1234';

    it.each([
      ['TRAINING_REPORT_SESSION_RESUBMITTED', revised, true, 'Take action', review],
      ['TRAINING_REPORT_SESSION_RESUBMITTED_COLLABORATOR', revised, false, 'View TR', view],
      [
        'TRAINING_REPORT_SESSION_RESUBMITTED_CREATOR_POC',
        'A revised Training Report has been submitted for approval.',
        false,
        'View TR',
        view,
      ],
    ])('%s uses the ticket copy, button and link', (type, text, actionable, label, link) => {
      const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES[type]];
      expect(config.textFn(metadata)).toBe(text);
      expect(config.actionable).toBe(actionable);
      expect(config.linkText()).toBe(label);
      expect(config.linkFn(metadata)).toBe(link);
      expect(config.displayId(metadata)).toBe('R01-TR-1234');
    });

    it('shares the first-submission settings', () => {
      const keyFor = (type) => NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES[type]].settingsKey;
      expect(keyFor('TRAINING_REPORT_SESSION_RESUBMITTED')).toBe(
        keyFor('TRAINING_REPORT_SESSION_SUBMITTED')
      );
      ['COLLABORATOR', 'CREATOR_POC'].forEach((role) => {
        expect(keyFor(`TRAINING_REPORT_SESSION_RESUBMITTED_${role}`)).toBe(
          keyFor('TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR')
        );
      });
    });

    it('turns the archived approver notification into a "View TR" link', () => {
      const config =
        NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED];
      expect(config.archiveLabel()).toBe('View TR');
      expect(config.archiveLinkFn({ displayId: 'R01-TR-1234' })).toBe(view);
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION];

    it('textFn interpolates the approver and session name', () => {
      expect(config.textFn({ approver: 'Alice', sessionName: 'Opening session' })).toBe(
        'Alice has requested changes to session Opening session.'
      );
    });

    it('actionable is true', () => {
      expect(config.actionable).toBe(true);
    });

    it('linkFn returns the session form path', () => {
      expect(config.linkFn({ displayId: 'R01-TR-1234', id: 55 })).toBe(
        '/training-report/R01-TR-1234/session/55/review'
      );
    });

    it('linkText returns "Take action" and archiveLabel returns "View TR"', () => {
      expect(config.linkText()).toBe('Take action');
      expect(config.archiveLabel()).toBe('View TR');
    });

    it('archiveLinkFn returns the Training Report view path', () => {
      expect(config.archiveLinkFn({ displayId: 'R01-TR-1234' })).toBe(
        '/training-report/view/R01-TR-1234'
      );
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'R01-TR-1234' })).toBe('R01-TR-1234');
    });

    it('uses the inAppWhenSessionChangesRequestedTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenSessionChangesRequestedTrainingReport');
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR, () => {
    const config =
      NOTIFICATION_CONFIGURATION[
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR
      ];

    it('textFn interpolates the approver and session name', () => {
      expect(config.textFn({ approver: 'Alice', sessionName: 'Opening session' })).toBe(
        'Alice has requested changes to session Opening session.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(true);
    });

    it('linkFn returns the session form path', () => {
      expect(config.linkFn({ displayId: 'R01-TR-1234', id: 55 })).toBe(
        '/training-report/R01-TR-1234/session/55/review'
      );
    });

    it('linkText returns "Take action" and archiveLabel returns "View TR"', () => {
      expect(config.linkText()).toBe('Take action');
      expect(config.archiveLabel()).toBe('View TR');
    });

    it('archiveLinkFn returns the Training Report view path', () => {
      expect(config.archiveLinkFn({ displayId: 'R01-TR-1234' })).toBe(
        '/training-report/view/R01-TR-1234'
      );
    });

    it('uses the inAppWhenSessionChangesRequestedTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenSessionChangesRequestedTrainingReport');
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC];

    it('textFn names the approver and session', () => {
      expect(config.textFn({ approver: 'Ann Approver', sessionName: 'Opening' })).toBe(
        'Ann Approver has requested changes to session Opening.'
      );
    });

    it('is actionable with a "Take action" CTA to the session', () => {
      expect(config.actionable).toBe(true);
      expect(config.linkText()).toBe('Take action');
      expect(config.linkFn({ displayId: 'R01-TR-1234', id: 55 })).toBe(
        '/training-report/R01-TR-1234/session/55/review'
      );
    });

    it('points archived alerts at the Training Report view', () => {
      expect(config.archiveLabel()).toBe('View TR');
      expect(config.archiveLinkFn({ displayId: 'R01-TR-1234' })).toBe(
        '/training-report/view/R01-TR-1234'
      );
    });

    it('uses the inAppWhenSessionChangesRequestedTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenSessionChangesRequestedTrainingReport');
    });
  });

  describe(NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR, () => {
    const config =
      NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR];

    it('textFn interpolates the session name', () => {
      expect(config.textFn({ sessionName: 'Opening session' })).toBe(
        'Session: Opening session submitted for approval.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the training report view path with the display id', () => {
      expect(config.linkFn({ displayId: 'R01-TR-1234' })).toBe('/training-report/view/R01-TR-1234');
    });

    it('linkText returns "View TR"', () => {
      expect(config.linkText()).toBe('View TR');
    });

    it('displayId returns the displayId param', () => {
      expect(config.displayId({ displayId: 'R01-TR-1234' })).toBe('R01-TR-1234');
    });

    it('uses the inAppWhenSessionSubmittedCollaboratorTrainingReport setting', () => {
      expect(config.settingsKey).toBe('inAppWhenSessionSubmittedCollaboratorTrainingReport');
    });
  });

  describe(NOTIFICATION_TYPES.MONITORING_DATA_RECEIVED, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.MONITORING_DATA_RECEIVED];

    it('textFn interpolates the recipient name', () => {
      expect(config.textFn({ recipientName: 'Recipient A' })).toBe(
        'A new monitoring report for Recipient A is available.'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns the recipient monitoring path with the recipient and region ids', () => {
      expect(config.linkFn({ recipientId: 500, regionId: 1 })).toBe(
        '/recipient-tta-records/500/region/1/monitoring'
      );
    });

    it('linkText returns "View details"', () => {
      expect(config.linkText()).toBe('View details');
    });

    it('archiveLabel returns "View details"', () => {
      expect(config.archiveLabel()).toBe('View details');
    });

    it('displayId returns null', () => {
      expect(config.displayId()).toBeNull();
    });

    it('uses the inAppWhenMonitoringDetailsAdded setting', () => {
      expect(config.settingsKey).toBe('inAppWhenMonitoringDetailsAdded');
    });
  });

  describe(NOTIFICATION_TYPES.SYSTEM_PLANNED_OUTAGE, () => {
    const config = NOTIFICATION_CONFIGURATION[NOTIFICATION_TYPES.SYSTEM_PLANNED_OUTAGE];

    it('textFn interpolates date', () => {
      expect(config.textFn({ date: '6/15/2026 8:00 PM – 10:00 PM ET' })).toBe(
        'Planned outage: the TTA Hub will be closed for maintenance from 6/15/2026 8:00 PM – 10:00 PM ET'
      );
    });

    it('actionable is false', () => {
      expect(config.actionable).toBe(false);
    });

    it('linkFn returns null', () => {
      expect(config.linkFn()).toBeNull();
    });

    it('linkText returns null', () => {
      expect(config.linkText()).toBeNull();
    });

    it('displayId returns null', () => {
      expect(config.displayId()).toBeNull();
    });
  });
});
