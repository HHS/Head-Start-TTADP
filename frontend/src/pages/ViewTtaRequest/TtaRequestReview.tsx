import { Alert, Button, Dropdown, Textarea } from '@trussworks/react-uswds';
import {
  TTA_REQUEST_MAX_ASSIGNED_STAFF,
  TTA_REQUEST_NOTE_ACTIONS,
  TTA_REQUEST_REVIEW_STATUSES,
  TTA_REQUEST_STEPS,
} from '@ttahub/common';
import moment from 'moment-timezone';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { useHistory } from 'react-router-dom';
import Select from 'react-select';
import AppLoadingContext from '../../AppLoadingContext';
import { DATE_DISPLAY_FORMAT } from '../../Constants';
import ContentFromFeedByTag from '../../components/ContentFromFeedByTag';
import DeclineTtaRequestModal from '../../components/DeclineTtaRequestModal';
import Drawer from '../../components/Drawer';
import FormErrorSummary from '../../components/FormErrorSummary';
import FormItem from '../../components/FormItem';
import FormItemWithDrawerTriggerLabel from '../../components/FormItemWithDrawerTriggerLabel';
import IndicatesRequiredField from '../../components/IndicatesRequiredField';
import MultiSelect from '../../components/MultiSelect';
import selectOptionsReset from '../../components/selectOptionsReset';
import { nameWithRole } from '../../components/TtaRequestNotesSummary/notes';
import { HTTPError } from '../../fetchers';
import { getTtaRequestRecipientAndGrantsByUser } from '../../fetchers/recipient';
import {
  getTtaRequestApprovers,
  getTtaRequestAssignableStaff,
  reviewTtaRequest,
  saveTtaRequest,
} from '../../fetchers/ttaRequests';
import useFetch from '../../hooks/useFetch';
import { canReviewerEditTtaRequest } from '../../permissions';
import UserContext from '../../UserContext';
import { SELECT_PLACEHOLDER, TTA_REQUEST_FIELDS } from '../TtaRequestForm/constants';
import { grantIdsKey, toApiPayload, toFormValues } from '../TtaRequestForm/formData';
import GoalAndContext from '../TtaRequestForm/GoalAndContext';
import type {
  SelectOption,
  TtaRequestApprovingCor,
  TtaRequestFormValues,
  TtaRequestRecipient,
  TtaRequestResponse,
  TtaRequestUser,
} from '../TtaRequestForm/types';
import WhoIsTheRequestFor from '../TtaRequestForm/WhoIsTheRequestFor';
import TtaRequestDetails from './TtaRequestDetails';

export const REVIEW_ERROR =
  'There was an error submitting your review of the TTA request. Please try again later.';

export const ASSIGN_STAFF_REQUIRED = 'Select at least one staff member';
export const ASSIGN_STAFF_MAX = `Select ${TTA_REQUEST_MAX_ASSIGNED_STAFF} or fewer staff members`;

const REVIEW_STATUSES = [
  { value: TTA_REQUEST_REVIEW_STATUSES.NEEDS_ACTION, label: 'Needs action' },
  { value: TTA_REQUEST_REVIEW_STATUSES.APPROVED, label: 'Send to COR for approval' },
  { value: TTA_REQUEST_REVIEW_STATUSES.DECLINED, label: 'Declined' },
];

/** the guidance on choosing a review status, published under this tag */
export const REVIEW_STATUS_GUIDANCE_TAG = 'ttahub-ttar-status';

const NO_STAFF: TtaRequestUser[] = [];
const NO_APPROVERS: TtaRequestApprovingCor[] = [];

const staffOption = ({ id, name, fullName }: TtaRequestUser): SelectOption => ({
  value: id,
  label: fullName ?? name,
});

const approverOption = ({ id, name, isBackup }: TtaRequestApprovingCor): SelectOption => ({
  value: id,
  label: isBackup ? `${name} (backup)` : name,
});

const formatDate = (date: string | null | undefined) =>
  date ? moment(date).format(DATE_DISPLAY_FORMAT) : '';

/** the request's own details, which the reviewer can edit, then their review of it */
interface ReviewFormValues extends TtaRequestFormValues {
  assignedStaff: SelectOption[];
  status: string;
  approver?: SelectOption | null;
  note: string;
}

interface TtaRequestReviewProps {
  ttaRequest: TtaRequestResponse;
  /** where the reviewer returns to once they have reviewed the request */
  backLinkTo: string;
  /** the request's notes summary, shown between the date submitted and the review status */
  children?: React.ReactNode;
}

/**
 * The reviewer's form for a submitted request: its details, which they can edit in place, the
 * staff they assign to it, then their decision, with notes. Asking for changes sends the
 * request back to its creator, with or without staff assigned; sending it to the COR, which
 * needs at least one assigned, sends it on for approval; declining it, once the reviewer
 * confirms, ends it. Either way the reviewer returns to the list.
 *
 * Edits to the details are saved along with the review, so it is one form: nothing the
 * reviewer has filled in is lost as they move between its parts. The recipient is the
 * creator's, so it can't be changed, but the reviewer can choose among its grants.
 */
export default function TtaRequestReview({
  ttaRequest,
  backLinkTo,
  children = null,
}: TtaRequestReviewProps): React.ReactElement {
  const history = useHistory();
  const { user } = useContext(UserContext);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDecline, setConfirmingDecline] = useState(false);
  const statusDrawerTriggerRef = useRef(null);
  const { setIsAppLoading, setAppLoadingText } = useContext(AppLoadingContext) as {
    setIsAppLoading: (isLoading: boolean) => void;
    setAppLoadingText: (text: string) => void;
  };
  const { regionId } = ttaRequest;

  const fetchStaff = useCallback(() => getTtaRequestAssignableStaff(regionId), [regionId]);
  const { data: staff } = useFetch(NO_STAFF, fetchStaff, [regionId], 'Unable to load staff.') as {
    data: TtaRequestUser[];
  };
  const staffOptions = useMemo(() => (staff || NO_STAFF).map(staffOption), [staff]);

  const fetchApprovers = useCallback(() => getTtaRequestApprovers(regionId), [regionId]);
  const { data: approvers } = useFetch(
    NO_APPROVERS,
    fetchApprovers,
    [regionId],
    'Unable to load approving CORs.'
  ) as { data: TtaRequestApprovingCor[] };
  const approverOptions = useMemo(
    () => (approvers || NO_APPROVERS).map(approverOption),
    [approvers]
  );

  // the request's details as the form holds them, with the grants it was submitted for
  const details = useMemo(() => toFormValues(ttaRequest), [ttaRequest]);

  // the request is back from the COR when asking for changes is the last thing done to it; the
  // approver's own status isn't enough, as it stays needs action through the creator resubmitting
  const lastNote = ttaRequest.notes?.[ttaRequest.notes.length - 1];
  const corSentBack =
    lastNote?.step === TTA_REQUEST_STEPS.APPROVER &&
    lastNote?.action === TTA_REQUEST_NOTE_ACTIONS.NEEDS_ACTION;
  const corName = lastNote?.user?.name ?? ttaRequest.approvers?.[0]?.user?.name ?? '';

  // the COR picked on an earlier review stays picked, through the COR or the creator sending
  // the request back, until the reviewer picks another
  const currentApprover = ttaRequest.approvers?.[0] ?? null;
  const currentApproverOption: SelectOption | null = currentApprover
    ? { value: currentApprover.userId, label: currentApprover.user?.name ?? '' }
    : null;

  const hookForm = useForm<ReviewFormValues>({
    mode: 'onBlur',
    // a part of the form that isn't shown - the details before they are edited, or the COR
    // when the review status changes - keeps its values rather than losing them
    shouldUnregister: false,
    defaultValues: {
      ...details,
      // the staff assigned on an earlier review are assigned again unless the reviewer changes them
      assignedStaff: (ttaRequest.assignedStaff ?? []).map(staffOption),
      approver: currentApproverOption,
      status: '',
      note: '',
    },
  });
  const {
    register,
    handleSubmit,
    control,
    watch,
    getValues,
    setValue,
    errors,
    trigger,
    clearErrors,
  } = hookForm;
  const sendingToCor = watch('status') === TTA_REQUEST_REVIEW_STATUSES.APPROVED;

  // once the CORs have loaded, the one already picked reads as they list it, e.g. as a backup
  useEffect(() => {
    const picked = getValues('approver');
    const listed = picked && approverOptions.find(({ value }) => value === picked.value);
    if (listed && listed.label !== picked.label) {
      setValue('approver', listed);
    }
  }, [approverOptions, getValues, setValue]);

  // whether staff must be assigned follows the review status, so an error shown for the
  // last status is checked again against the new one. The COR is only asked for when sending
  // the request on, and its hidden field keeps its error, which would block the submission
  // unseen, so that error goes when the status changes away from it
  const staffError = !!errors.assignedStaff;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of status calls for checking the staff again
  useEffect(() => {
    if (!sendingToCor) {
      clearErrors('approver');
    }
    if (staffError) {
      trigger('assignedStaff');
    }
  }, [sendingToCor]);

  // every grant the recipient could choose is only known once the details are being edited,
  // from the same list the request form offers
  const fetchRecipients = useCallback(
    () => (isEditing ? getTtaRequestRecipientAndGrantsByUser() : Promise.resolve(null)),
    [isEditing]
  );
  const { data: recipients } = useFetch(
    null,
    fetchRecipients,
    [isEditing],
    'Unable to load recipients.'
  ) as { data: TtaRequestRecipient[] | null };
  const recipient = useMemo(() => {
    if (!recipients) {
      return null;
    }
    return recipients.find(({ id }) => id === details.recipient?.id) ?? details.recipient;
  }, [recipients, details]);

  // the recipient's option lists every grant they could choose, so it stands in for the
  // request's own recipient, which only has the grants already chosen
  useEffect(() => {
    if (recipient) {
      setValue(TTA_REQUEST_FIELDS.RECIPIENT, recipient);
    }
  }, [recipient, setValue]);

  // the goal and its citations belong to the grants, so they don't survive a change of grant
  const grantKey = grantIdsKey(watch(TTA_REQUEST_FIELDS.GRANTS) ?? []);
  const previousGrantKey = useRef(grantKey);
  useEffect(() => {
    if (previousGrantKey.current === grantKey) {
      return;
    }
    previousGrantKey.current = grantKey;
    setValue(TTA_REQUEST_FIELDS.GOAL, null);
    setValue(TTA_REQUEST_FIELDS.CITATIONS, []);
  }, [grantKey, setValue]);

  const submitReview = async ({ assignedStaff, status, approver, note }: ReviewFormValues) => {
    setAppLoadingText('Submitting');
    setIsAppLoading(true);

    try {
      if (isEditing) {
        // who the request is for, who reviews it and the creator's notes stay the creator's
        const {
          recipientId: _recipientId,
          reviewerId: _reviewerId,
          creatorNotes: _creatorNotes,
          ...changes
        } = toApiPayload(getValues());
        await saveTtaRequest(ttaRequest.id, changes);
      }

      const reviewed: TtaRequestResponse = await reviewTtaRequest(ttaRequest.id, {
        status,
        note,
        assignedStaffIds: assignedStaff.map(({ value }) => value),
        ...(status === TTA_REQUEST_REVIEW_STATUSES.APPROVED ? { approverId: approver?.value } : {}),
      });

      const time = moment().tz(moment.tz.guess()).format('MM/DD/YYYY [at] h:mm a z');
      history.push(backLinkTo, {
        message: {
          time,
          reportId: reviewed.id,
          displayId: reviewed.displayId,
          status: reviewed.status,
        },
      });
    } catch (e) {
      // a review the server rejects says why, which retrying would not change
      const validationMessage =
        e instanceof HTTPError && e.status === 400 && e.data?.error ? e.data.error : null;
      setError(validationMessage || REVIEW_ERROR);
    } finally {
      setIsAppLoading(false);
    }
  };

  // a declined request can't be changed again, so the reviewer confirms it first
  const onSubmit = async (values: ReviewFormValues) => {
    if (values.status === TTA_REQUEST_REVIEW_STATUSES.DECLINED) {
      setConfirmingDecline(true);
      return;
    }
    await submitReview(values);
  };

  const onConfirmDecline = () => {
    setConfirmingDecline(false);
    submitReview(getValues());
  };

  // the reviewer changed their mind, so they choose a review status again
  const onCancelDecline = () => {
    setConfirmingDecline(false);
    setValue('status', '');
  };

  return (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <FormProvider {...hookForm}>
      <form onSubmit={handleSubmit(onSubmit)}>
        <h2 className="font-serif-xl margin-top-0 margin-bottom-1">TTA Request summary</h2>
        <IndicatesRequiredField />
        {corSentBack ? (
          <Alert type="error" headingLevel="h4" slim className="margin-bottom-4">
            {corName} (COR) is asking for changes to this TTA request. Please review any notes below
            and resubmit for review.
          </Alert>
        ) : (
          <Alert type="info" headingLevel="h4" slim className="margin-bottom-4">
            {nameWithRole(ttaRequest.creator)} is asking for a review of this TTA request. Please
            view all information, then assign a specialist and select a review status.
          </Alert>
        )}
        {isEditing && recipient ? (
          <>
            {/* a fixed recipient isn't offered for change, only their grants */}
            <WhoIsTheRequestFor recipient={recipient} recipientOptions={[recipient]} />
            <GoalAndContext regionId={ttaRequest.regionId} />
          </>
        ) : (
          <TtaRequestDetails
            ttaRequest={ttaRequest}
            headingLevel={3}
            flushEnd
            onEdit={
              !isEditing && canReviewerEditTtaRequest(user, ttaRequest)
                ? () => setIsEditing(true)
                : null
            }
          />
        )}
        <h3 className="font-sans-lg text-bold margin-top-4 margin-bottom-2">TTA assignment</h3>
        <FormItem label="Assign staff" name="assignedStaff" required={sendingToCor}>
          <div className="maxw-mobile-lg">
            <MultiSelect
              name="assignedStaff"
              control={control}
              options={staffOptions}
              simple={false}
              placeholderText={SELECT_PLACEHOLDER}
              // a required select would have the browser block the submission before these
              // rules can say what is missing, so they check for none as well
              required={false}
              rules={{
                validate: (value: SelectOption[]) => {
                  // staff only have to be assigned when the request goes on to the COR; one
                  // sent back for changes can leave them for a later review
                  const sending = getValues('status') === TTA_REQUEST_REVIEW_STATUSES.APPROVED;
                  if (sending && (!value || !value.length)) {
                    return ASSIGN_STAFF_REQUIRED;
                  }
                  return (value ?? []).length <= TTA_REQUEST_MAX_ASSIGNED_STAFF || ASSIGN_STAFF_MAX;
                },
              }}
            />
          </div>
        </FormItem>
        <h3 className="font-sans-lg text-bold margin-top-4 margin-bottom-2">Review and submit</h3>
        <dl className="margin-top-0 margin-bottom-3">
          <dt className="text-bold">Date submitted</dt>
          <dd className="margin-0">{formatDate(ttaRequest.submittedAt)}</dd>
        </dl>
        {children}
        <Drawer
          triggerRef={statusDrawerTriggerRef}
          stickyHeader
          stickyFooter
          title="Review status guidance"
        >
          <ContentFromFeedByTag tagName={REVIEW_STATUS_GUIDANCE_TAG} />
        </Drawer>
        <div className="margin-top-4">
          <FormItemWithDrawerTriggerLabel
            label="Choose review status"
            name="status"
            drawerTriggerRef={statusDrawerTriggerRef}
            drawerTriggerLabel="Get help choosing review status"
            required
          >
            <Dropdown
              id="status"
              name="status"
              defaultValue=""
              inputRef={register({ required: 'Choose a review status' })}
            >
              <option value="" disabled>
                {SELECT_PLACEHOLDER}
              </option>
              {REVIEW_STATUSES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Dropdown>
          </FormItemWithDrawerTriggerLabel>
        </div>
        {sendingToCor && (
          <Controller
            name="approver"
            control={control}
            rules={{ required: 'Select an approving COR' }}
            defaultValue={currentApproverOption}
            render={({ value, onChange, onBlur }) => (
              <FormItem label="Approving COR" name="approver" htmlFor="approver">
                <Select
                  inputId="approver"
                  name="approver"
                  className="usa-select"
                  styles={selectOptionsReset}
                  options={approverOptions}
                  placeholder={SELECT_PLACEHOLDER}
                  value={value}
                  onChange={onChange}
                  onBlur={onBlur}
                  isClearable
                />
              </FormItem>
            )}
          />
        )}
        <FormItem label="Add TTAC or Manager notes" name="note" htmlFor="note" required={false}>
          <Textarea id="note" name="note" inputRef={register()} />
        </FormItem>
        {error && (
          <Alert
            type="error"
            headingLevel="h4"
            slim
            aria-live="polite"
            className="margin-top-4 maxw-mobile-lg"
          >
            {error}
          </Alert>
        )}
        <FormErrorSummary />
        <Button type="submit" className="margin-top-4">
          Submit
        </Button>
      </form>
      <DeclineTtaRequestModal
        isOpen={confirmingDecline}
        onDecline={onConfirmDecline}
        onCancel={onCancelDecline}
      />
    </FormProvider>
  );
}
