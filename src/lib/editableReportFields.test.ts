import db from '../models';
import {
  ACTIVITY_REPORT_EDITABLE_FIELDS,
  COLLAB_REPORT_EDITABLE_FIELDS,
  CREATE_ONLY_REPORT_FIELDS,
  PROTECTED_REPORT_FIELDS,
  pickEditableFields,
} from './editableReportFields';

const { ActivityReport, CollabReport } = db;

describe('editableReportFields', () => {
  afterAll(async () => {
    await db.sequelize.close();
  });

  describe('pickEditableFields', () => {
    it('keeps only allowlisted keys that are present', () => {
      expect(
        pickEditableFields({ context: 'a', topics: undefined, userId: 5, submissionStatus: 'x' }, [
          'context',
          'topics',
          'startDate',
        ])
      ).toEqual({ context: 'a', topics: undefined });
    });

    it('keeps falsy values the client sent', () => {
      expect(
        pickEditableFields({ context: '', duration: 0, hasGoals: false }, [
          'context',
          'duration',
          'hasGoals',
        ])
      ).toEqual({ context: '', duration: 0, hasGoals: false });
    });

    it('returns {} when a non-empty body has no editable fields', () => {
      expect(pickEditableFields({ version: 3 }, ['context'])).toEqual({});
    });

    it('ignores inherited properties', () => {
      const body = Object.create({ context: 'inherited' });
      body.version = 3;
      expect(pickEditableFields(body, ['context'])).toEqual({});
    });

    it.each([null, undefined, 'string', 5, [], {}].map((body) => ({ body })))(
      'rejects invalid input %p',
      ({ body }) => {
        expect(pickEditableFields(body, ['context'])).toBeNull();
      }
    );
  });

  describe('allowlists', () => {
    it('never allow protected fields', () => {
      const editable = [...ACTIVITY_REPORT_EDITABLE_FIELDS, ...COLLAB_REPORT_EDITABLE_FIELDS];
      CREATE_ONLY_REPORT_FIELDS.forEach((field) => {
        expect(editable).not.toContain(field);
      });
      PROTECTED_REPORT_FIELDS.forEach((field) => {
        expect(editable).not.toContain(field);
        expect(CREATE_ONLY_REPORT_FIELDS).not.toContain(field);
      });
    });

    // Forces every new column to be classified, so new server-controlled
    // columns aren't silently editable and new form fields aren't silently dropped.
    it.each([
      ['ActivityReport', ActivityReport, ACTIVITY_REPORT_EDITABLE_FIELDS],
      ['CollabReport', CollabReport, COLLAB_REPORT_EDITABLE_FIELDS],
    ])('classifies every %s column', (_name, model, editableFields) => {
      const classified = new Set<string>([
        ...editableFields,
        ...PROTECTED_REPORT_FIELDS,
        ...CREATE_ONLY_REPORT_FIELDS,
      ]);
      const unclassified = Object.keys(model.tableAttributes).filter(
        (field) => !classified.has(field)
      );

      expect(unclassified).toEqual([]);
    });
  });
});
