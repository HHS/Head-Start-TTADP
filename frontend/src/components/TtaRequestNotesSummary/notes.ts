import { TTA_REQUEST_NOTE_ACTIONS, TTA_REQUEST_STEPS } from '@ttahub/common';
import type { TtaRequestNoteData, TtaRequestUser } from '@ttahub/common/src/ttaRequests';
import type { TtaRequestNote } from '.';

const noteKey = (step: string, action: string) => `${step}:${action}`;

/**
 * The phase each entry in a request's history is shown under, by the step it was left at and
 * what was done there
 */
const NOTE_PHASES: Record<string, string> = {
  [noteKey(TTA_REQUEST_STEPS.CREATOR, TTA_REQUEST_NOTE_ACTIONS.SUBMITTED)]: 'Draft TTA Request',
  [noteKey(TTA_REQUEST_STEPS.REVIEWER, TTA_REQUEST_NOTE_ACTIONS.NEEDS_ACTION)]:
    'TTA Request review - needs action',
  [noteKey(TTA_REQUEST_STEPS.REVIEWER, TTA_REQUEST_NOTE_ACTIONS.SENT_FOR_APPROVAL)]:
    'Send to COR for approval',
  [noteKey(TTA_REQUEST_STEPS.REVIEWER, TTA_REQUEST_NOTE_ACTIONS.DECLINED)]:
    'TTA Request review - declined',
  [noteKey(TTA_REQUEST_STEPS.APPROVER, TTA_REQUEST_NOTE_ACTIONS.NEEDS_ACTION)]:
    'TTA Request - needs action',
  [noteKey(TTA_REQUEST_STEPS.APPROVER, TTA_REQUEST_NOTE_ACTIONS.APPROVED)]:
    'TTA Request - approved',
  [noteKey(TTA_REQUEST_STEPS.APPROVER, TTA_REQUEST_NOTE_ACTIONS.DECLINED)]:
    'TTA Request - declined',
};

const STEP_ROLES: Record<TtaRequestNoteData['step'], TtaRequestNote['role']> = {
  [TTA_REQUEST_STEPS.CREATOR]: 'Creator',
  [TTA_REQUEST_STEPS.REVIEWER]: 'Reviewer',
  [TTA_REQUEST_STEPS.APPROVER]: 'Approver',
};

/** the request's history as the notes summary shows it, in the order it happened */
export const toNotesSummary = (notes: TtaRequestNoteData[] = []): TtaRequestNote[] =>
  notes.map(({ id, step, action, note, createdAt, user }) => ({
    key: `note-${id}`,
    phase: NOTE_PHASES[noteKey(step, action)] ?? '',
    author: user?.fullName ?? user?.name ?? '',
    role: STEP_ROLES[step],
    date: createdAt,
    note,
  }));

/** the user's name with their roles, e.g. "Monica Geller (TTAC)" */
export const nameWithRole = (user: TtaRequestUser | null | undefined) => {
  if (!user) {
    return '';
  }
  const roles = (user.roles ?? []).map((role) => role.name).join(', ');
  return roles ? `${user.name} (${roles})` : user.name;
};
