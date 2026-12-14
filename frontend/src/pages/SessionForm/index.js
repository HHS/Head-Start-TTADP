/* eslint-disable react-hooks/exhaustive-deps */

import { Alert, Grid } from '@trussworks/react-uswds';
import { isValidResourceUrl, TRAINING_REPORT_STATUSES } from '@ttahub/common';
import { REPORT_STATUSES } from '@ttahub/common/src/constants';
import moment from 'moment';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { FormProvider, useForm } from 'react-hook-form';
import { Redirect, useHistory } from 'react-router-dom';
import ReactRouterPropTypes from 'react-router-prop-types';
import AppLoadingContext from '../../AppLoadingContext';
import { TRAINING_EVENT_ORGANIZER } from '../../Constants';
import BackLink from '../../components/BackLink';
import Navigator from '../../components/Navigator';
import { eventById } from '../../fetchers/event';
import { createSession, getSessionBySessionId, updateSession } from '../../fetchers/session';
import useHookFormPageState from '../../hooks/useHookFormPageState';
import useSessionFormRoleAndPages from '../../hooks/useSessionFormRoleAndPages';
import NetworkContext, { isOnlineMode } from '../../NetworkContext';
import UserContext from '../../UserContext';
import { baseDefaultValues, defaultValues, istKeys, pocKeys } from './constants';
import { getInvalidNextStepDateFields } from './pages/nextSteps';
import './index.css';
import useCanSelectApprover from '../../hooks/useCanSelectApprover';
import { isNationalCenterFacilitator } from './sessionFlow';

// Completion flags and their audit fields; only the submit handler writes these.
const COMPLETION_FIELDS = [
  'pocComplete',
  'pocCompleteId',
  'pocCompleteDate',
  'collabComplete',
  'collabCompleteId',
  'collabCompleteDate',
  'ownerComplete',
  'ownerCompleteId',
  'ownerCompleteDate',
];

const reduceDataToMatchKeys = (keys, data) =>
  keys.reduce((acc, key) => {
    if (data && Object.hasOwn(data, key)) {
      acc[key] = data[key];
    }
    return acc;
  }, {});

const determineKeyArray = ({
  isAdminUser,
  isPoc,
  isCollaborator,
  isOwner,
  eventOrganizer,
  isApprover,
  facilitation = '',
  isSubmitted = false,
  isNcUser = false,
}) => {
  // eslint-disable-next-line max-len
  const isRegionalNoNationalCenters =
    TRAINING_EVENT_ORGANIZER.REGIONAL_TTA_NO_NATIONAL_CENTERS === eventOrganizer;

  const isRegionalWithNationalCenters =
    TRAINING_EVENT_ORGANIZER.REGIONAL_PD_WITH_NATIONAL_CENTERS === eventOrganizer;

  const facilitationIncludesRegion =
    facilitation === 'regional_tta_staff' || facilitation === 'both';

  // Treat owner as collaborator for field access
  const isOwnerOrCollaborator = isOwner || isCollaborator;
  // Collaborator-only access (a user who is both owner and collaborator keeps the
  // broader owner privileges).
  const isCollaboratorOnly = isCollaborator && !isOwner;

  let keyArray;
  if (isAdminUser || (isOwnerOrCollaborator && isRegionalNoNationalCenters) || isApprover) {
    keyArray = [...istKeys, ...pocKeys];
  } else if (isPoc && facilitationIncludesRegion) {
    keyArray = [...istKeys, ...pocKeys];
  } else if (isCollaboratorOnly && isRegionalWithNationalCenters && !facilitationIncludesRegion) {
    // Collaborator-only (not also owner) on a Regional PD event with National Centers
    // and Trainer = National Centers is restricted to the Session summary fields,
    // even when submitted. Mirrors useSessionFormRoleAndPages.
    keyArray = istKeys;
  } else if (
    isOwnerOrCollaborator &&
    isSubmitted &&
    !(isRegionalWithNationalCenters && !facilitationIncludesRegion && !isNcUser)
  ) {
    keyArray = [...istKeys, ...pocKeys];
  } else if (
    isOwnerOrCollaborator &&
    isRegionalWithNationalCenters &&
    !facilitationIncludesRegion &&
    !isNcUser
  ) {
    // Regional (non-NC) owner on a Regional PD event with National Centers
    // and Trainer = National Centers fills the POC-side pages (participants,
    // supporting attachments, next steps). Mirrors useSessionFormRoleAndPages.
    keyArray = pocKeys;
  } else if (isPoc) {
    keyArray = pocKeys;
  } else {
    keyArray = istKeys;
  }
  return keyArray;
};

/**
 * this is just a simple handler to "flatten"
 * the JSON column data into the form
 *
 * @param {fn} reset this is the hookForm.reset function (pass it a new set of values and it
 *  replaces the form with those values; it also calls the standard form.reset event
 * @param {*} event - not an HTML event, but the event object from the database, which has some
 * information stored at the top level of the object, and some stored in a data column
 */
const resetFormData = ({
  reset,
  updatedSession,
  isPocFromSession,
  isAdminUser,
  isCollaborator,
  isOwner,
  isApprover,
  isNcUser = false,
  eventOrganizer = '',
}) => {
  const keyArray = determineKeyArray({
    isAdminUser,
    isPoc: isPocFromSession,
    isCollaborator,
    isOwner,
    eventOrganizer,
    isApprover,
    isNcUser,
    facilitation: updatedSession?.data?.facilitation || '',
    isSubmitted: updatedSession.submitted,
  });

  const { data, updatedAt, ...fields } = updatedSession;

  // Get all the DEFAULT VALUES that appear in the keyAarray.
  let roleDefaultValues = reduceDataToMatchKeys(keyArray, defaultValues);

  // Add the base default values to the role default values.
  roleDefaultValues = {
    ...baseDefaultValues,
    ...roleDefaultValues,
  };

  // Load startDate for next-steps validation even when the role's payload keys exclude it.
  const roleData = reduceDataToMatchKeys([...keyArray, 'startDate'], data);

  const form = {
    ...roleDefaultValues,
    ...roleData,
    ...fields,
  };

  reset(form);
};

export default function SessionForm({ match }) {
  const {
    params: { sessionId, currentPage, trainingReportId },
  } = match;

  const reportId = useRef(sessionId);

  // for redirects if a page is not provided
  const history = useHistory();
  /* ============

     * the following errors are a bit confusingly named, but
     * I'm copying the pattern from the ActivityReport
     */

  // this error is for errors fetching reports, its the top error
  const [error, setError] = useState();

  // this is the error that appears in the sidebar
  const [errorMessage, updateErrorMessage] = useState();

  /* ============ */

  const [lastSaveTime, updateLastSaveTime] = useState(null);
  const [showSavedDraft, updateShowSavedDraft] = useState(false);

  // we use both of these to determine if we're in the loading screen state
  // (see the use effect below)
  const [reportFetched, setReportFetched] = useState(false);

  // this holds the key for the date pickers to force re-render
  // as the truss component doesn't re-render when the default value changes
  const [datePickerKey, setDatePickerKey] = useState(`i${Date.now().toString()}`);

  /* ============
   */
  const hookForm = useForm({
    mode: 'onBlur',
    defaultValues,
    shouldUnregister: false,
  });

  const formData = hookForm.getValues();

  const { user } = useContext(UserContext);
  const { setIsAppLoading } = useContext(AppLoadingContext);

  const eventOrganizer = formData.event?.data?.eventOrganizer || '';

  // eslint-disable-next-line max-len
  const isRegionalNoNationalCenters =
    TRAINING_EVENT_ORGANIZER.REGIONAL_TTA_NO_NATIONAL_CENTERS === eventOrganizer;

  const { isPoc, isAdminUser, isCollaborator, isOwner, isApprover, isNcUser, applicationPages } =
    useSessionFormRoleAndPages(hookForm);

  const canSelectApprover = useCanSelectApprover({
    isPoc,
    isOwner,
    user,
    isAdmin: isAdminUser,
    watch: hookForm.watch,
  });

  const redirectPagePath = applicationPages[0]?.path || null;

  useEffect(() => {
    // if report isn't or created fetched, the app should be loading
    // (Report fetched is set in the use effect that fetches the report)
    const loading = !reportFetched;
    setIsAppLoading(loading);
  }, [reportFetched, setIsAppLoading]);

  useEffect(() => {
    // once report is fetched (in the use effect that fetches the report)
    // -- or created
    // we check to see if we have a session ID and aren't on a form page
    // if we aren't, redirect to the first form page
    if (reportFetched && sessionId && sessionId !== 'new' && !currentPage && redirectPagePath) {
      history.replace(
        `/training-report/${trainingReportId}/session/${sessionId}/${redirectPagePath}`
      );
    }
  }, [reportFetched, sessionId, currentPage, history, trainingReportId, redirectPagePath]);

  useEffect(() => {
    // create a new session
    async function createNewSession() {
      if (!trainingReportId || sessionId !== 'new' || reportFetched) {
        return;
      }

      try {
        // Alert links and direct URLs can reach this route without the event card.
        // Resolve the organizer before creating anything so NC events cannot skip facilitation.
        // Users who can create sessions but not read the event fall through; the create API
        // still requires facilitation on NC events.
        const event = await eventById(trainingReportId, true).catch(() => null);
        if (
          event?.data?.eventOrganizer === TRAINING_EVENT_ORGANIZER.REGIONAL_PD_WITH_NATIONAL_CENTERS
        ) {
          // This form unmounts on redirect, so its loading effect cannot clear the app loader.
          setIsAppLoading(false);
          history.replace(`/training-report/${trainingReportId}/session/new/choose-facilitation`);
          return;
        }

        const session = await createSession(trainingReportId);
        const isPocFromSession = session.event.pocIds.includes(user.id) && !isAdminUser;
        // eslint-disable-next-line max-len
        const isCollaboratorFromSession =
          session.event.collaboratorIds.includes(user.id) && !isAdminUser;
        const isOwnerFromSession = session.event.ownerId === user.id;
        const {
          event: {
            data: { eventOrganizer: eventOrganizerFromSession },
          },
        } = session;
        const { approverId } = session;
        const isApproverUser = user.id === Number(approverId);
        // we don't want to refetch if we've extracted the session data
        setReportFetched(true);
        resetFormData({
          reset: hookForm.reset,
          updatedSession: session,
          isPocFromSession,
          isAdminUser,
          isCollaborator: isCollaboratorFromSession,
          isOwner: isOwnerFromSession,
          eventOrganizer: eventOrganizerFromSession,
          isApprover: isApproverUser,
          isNcUser,
        });
        reportId.current = session.id;

        history.replace(`/training-report/${trainingReportId}/session/${session.id}`);
      } catch (_e) {
        setError('Error creating session');
      } finally {
        // in case an error is thrown, we don't want to be stuck in the loading screen
        if (!reportFetched) {
          setReportFetched(true);
        }
      }
    }

    createNewSession();
  }, [
    history,
    hookForm.reset,
    reportFetched,
    sessionId,
    trainingReportId,
    isAdminUser,
    user.id,
    isNcUser,
    setIsAppLoading,
  ]);

  useEffect(() => {
    // fetch session data
    async function fetchSession() {
      if (reportFetched || sessionId === 'new') {
        return;
      }
      const viewTrUrl = `/training-report/view/${trainingReportId}`;
      try {
        const session = await getSessionBySessionId(sessionId);

        /**
         * handle the cases where we need to redirect away
         * we'll do this here inline instead of loading into state
         * (just to save render cycles)
         */

        // is it submitted?
        const { approverId, submitted } = session;
        const isApproverUser = user.id === Number(approverId);

        const isNeedsAction = session.data.status === REPORT_STATUSES.NEEDS_ACTION;
        const sessionComplete = session.data.status === TRAINING_REPORT_STATUSES.COMPLETE;

        const notSubmittedApprover = !submitted && isApproverUser && !isAdminUser;
        const needsActionApprover = submitted && isApproverUser && isNeedsAction;

        // eslint-disable-next-line max-len
        const isPocFromSession = (session.event.pocIds || []).includes(user.id) && !isAdminUser;
        // eslint-disable-next-line max-len
        const isCollaboratorFromSession =
          (session.event.collaboratorIds || []).includes(user.id) && !isAdminUser;

        const isOwnerFromSession = session.event.ownerId === user.id;

        // check the event organizer and user role
        const {
          event: {
            data: { eventOrganizer: eventOrganizerFromSession },
          },
        } = session;

        // eslint-disable-next-line max-len
        const isRegionalEventPoc =
          eventOrganizerFromSession === TRAINING_EVENT_ORGANIZER.REGIONAL_TTA_NO_NATIONAL_CENTERS &&
          isPocFromSession &&
          !isAdminUser;
        // eslint-disable-next-line max-len
        const isFormUser =
          (isPocFromSession || isOwnerFromSession || isCollaboratorFromSession) && !isAdminUser;

        const submittedFormUser = submitted && isFormUser && !isNeedsAction && !isApproverUser;
        const completeSessionFormUser = sessionComplete && (isFormUser || isApproverUser);
        const isRegionalEventPocAndNotApproverUser = isRegionalEventPoc && !isApproverUser;

        // On a Regional PD event with National Centers where regional TTA staff facilitate,
        // only the POC fills the session form. The Event Creator and Collaborators get no form
        // pages (see useSessionFormRoleAndPages), so send them to the view page instead of a
        // blank form (TTAHUB-6002).
        const facilitation = session.data?.facilitation;
        const ownerOrCollaboratorWithoutFormPages =
          eventOrganizerFromSession ===
            TRAINING_EVENT_ORGANIZER.REGIONAL_PD_WITH_NATIONAL_CENTERS &&
          (facilitation === 'regional_tta_staff' || facilitation === 'both') &&
          (isOwnerFromSession || isCollaboratorFromSession) &&
          !isPocFromSession &&
          !isApproverUser &&
          !isAdminUser;

        // when do we redirect to the "View" page?
        if (
          notSubmittedApprover || // approver, session not submitted yet
          submittedFormUser || // when the form is submitted and we are a form-filler
          completeSessionFormUser || // when the form is complete and we are a form-filler
          needsActionApprover || // when we are an approver and the form is needs action
          isRegionalEventPocAndNotApproverUser || // if it's a "regional" session and
          //  we are a POC and not an approver (corner case)
          ownerOrCollaboratorWithoutFormPages // creator/collaborator with no form pages
        ) {
          history.push(viewTrUrl);
          return;
        }

        resetFormData({
          reset: hookForm.reset,
          updatedSession: session,
          isPocFromSession,
          isAdminUser,
          isCollaborator: isCollaboratorFromSession,
          isOwner: isOwnerFromSession,
          eventOrganizer: eventOrganizerFromSession,
          isApprover: isApproverUser,
          isNcUser,
        });

        reportId.current = session.id;
      } catch (e) {
        history.push(`/something-went-wrong/${e.status}`);
      } finally {
        setReportFetched(true);
        setDatePickerKey(`f${Date.now().toString()}`);
      }
    }
    fetchSession();
  }, [
    hookForm.reset,
    reportFetched,
    sessionId,
    history,
    isNcUser,
    trainingReportId,
    user.id,
    isAdminUser,
  ]);

  // hook to update the page state in the sidebar
  useHookFormPageState(hookForm, applicationPages, currentPage);

  const updatePage = (position) => {
    const state = {};
    if (reportId.current) {
      state.showLastUpdatedTime = true;
    }

    const page = Object.values(applicationPages).find((p) => p.position === position);
    const newPath = `/training-report/${trainingReportId}/session/${reportId.current}/${page.path}`;
    history.push(newPath, state);
  };

  // Redirect if no page is specified, or if the specified page isn't available to this user
  const pageExists = currentPage && applicationPages.some((p) => p.path === currentPage);
  if (redirectPagePath && (!currentPage || !pageExists)) {
    return (
      <Redirect
        to={`/training-report/${trainingReportId}/session/${reportId.current}/${redirectPagePath}`}
      />
    );
  }

  /**
   * Removes or modifies completion tracking fields based on the current user's role.
   * This enforces role-based access control by preventing users from modifying
   * completion fields they are not authorized to edit.
   *
   * Behavior:
   * - Admin users can modify all completion fields (no changes made)
   * - POCs with national center facilitation: removes collabComplete (tracked by owner)
   * - POCs in regional PD with national centers events: sets collabComplete to true
   * - All other non-admin users: removes pocComplete (tracked by POC)
   *
   * @param {Object} roleData - The role-based session data object potentially containing
   *                             collabComplete and pocComplete properties
   * @returns {Object} A shallow copy of roleData with completion fields removed or
   *                    modified based on the user's role
   */
  const removeCompleteDataBaseOnRole = (roleData) => {
    const updatedRoleData = { ...roleData };
    if (!isAdminUser) {
      if (isPoc && roleData.facilitation === 'national_center') {
        // Remove collabComplete as this is tracked from the owner.
        delete updatedRoleData.collabComplete;
      } else if (
        isPoc &&
        eventOrganizer === TRAINING_EVENT_ORGANIZER.REGIONAL_PD_WITH_NATIONAL_CENTERS
      ) {
        updatedRoleData.collabComplete = true;
      } else if (eventOrganizer === TRAINING_EVENT_ORGANIZER.REGIONAL_TTA_NO_NATIONAL_CENTERS) {
        updatedRoleData.pocComplete = true;
      } else {
        // Remove pocComplete as this is tracked from the POC.
        delete updatedRoleData.pocComplete;
      }
    }
    return updatedRoleData;
  };

  const onSave = async () => {
    // Only do this if the session is not complete.
    if (formData.status !== TRAINING_REPORT_STATUSES.COMPLETE) {
      try {
        // reset the error message
        setError('');
        hookForm.clearErrors();

        // grab the newest data from the form
        const data = hookForm.getValues();
        const invalidNextStepDateFields = getInvalidNextStepDateFields(data);
        if (invalidNextStepDateFields.length) {
          invalidNextStepDateFields.forEach((field) => {
            hookForm.setError(field, {
              type: 'validate',
              message: 'Next step date must be after the session start date',
            });
          });
          return;
        }

        setIsAppLoading(true);

        const keyArray = determineKeyArray({
          isAdminUser,
          isPoc,
          eventOrganizer,
          isCollaborator,
          isOwner,
          isApprover,
          isNcUser,
          facilitation: data?.facilitation || '',
          isSubmitted: data?.submitted,
        });
        let roleData = reduceDataToMatchKeys(keyArray, data);

        // Draft saves don't send the form's completion values. Only submit sets them,
        // and the backend resets them when facilitation changes. Otherwise form
        // defaults (e.g. pocComplete: false) get persisted and trigger spurious alerts.
        COMPLETION_FIELDS.forEach((field) => {
          delete roleData[field];
        });

        // Remove complete property data based on current role. This runs after the
        // strip above so flows with no step for a role still auto-complete it.
        roleData = removeCompleteDataBaseOnRole(roleData);

        if (!isPoc && roleData.objectiveResources) {
          roleData = {
            ...roleData,
            objectiveResources: data.objectiveResources.filter(
              (r) => r && isValidResourceUrl(r.value)
            ),
          };
        }

        const status = formData.status || TRAINING_REPORT_STATUSES.IN_PROGRESS;

        // PUT it to the backend
        const updatedSession = await updateSession(sessionId, {
          data: {
            ...roleData,
            status,
          },
          trainingReportId,
          eventId: trainingReportId || null,
        });

        updateLastSaveTime(moment(updatedSession.updatedAt));
        updateShowSavedDraft(true);
      } catch (_e) {
        setError('There was an error saving the session. Please try again later.');
      } finally {
        setIsAppLoading(false);
      }
    }
  };

  const onSaveAndContinue = async () => {
    if (formData.status !== TRAINING_REPORT_STATUSES.COMPLETE) {
      try {
        setError('');
        await onSave();
      } catch (_e) {
        setError('There was an error saving the session report');
      }
      updateShowSavedDraft(false);
    }
    const whereWeAre = applicationPages.find((p) => p.path === currentPage);
    const nextPage = applicationPages.find((p) => p.position === whereWeAre.position + 1);

    if (nextPage) {
      updatePage(nextPage.position);
    }
  };

  const onReview = async () => {
    try {
      await hookForm.trigger();

      // reset the error message
      setError('');
      setIsAppLoading(true);

      // grab the newest data from the form
      const { approvalStatus, ...data } = hookForm.getValues();

      const status = (() => {
        if (approvalStatus === REPORT_STATUSES.APPROVED) {
          return TRAINING_REPORT_STATUSES.COMPLETE;
        }

        if (approvalStatus === REPORT_STATUSES.NEEDS_ACTION) {
          return REPORT_STATUSES.NEEDS_ACTION;
        }

        return '';
      })();

      if (!status) {
        return;
      }

      // Narrow the payload to the fields for this role so hydrated associations
      // (event, approver) that live on the form state are not persisted back into
      // the session's JSONB data column. The unfiltered `data` is still used for
      // the redirect message below.
      const keyArray = determineKeyArray({
        isAdminUser,
        isPoc,
        eventOrganizer,
        isCollaborator,
        isOwner,
        isApprover,
        isNcUser,
        facilitation: data?.facilitation || '',
        isSubmitted: data?.submitted,
      });
      const roleData = reduceDataToMatchKeys(keyArray, data);

      // PUT it to the backend
      await updateSession(sessionId, {
        data: {
          ...roleData,
          status,
        },
        trainingReportId,
        eventId: trainingReportId || null,
      });

      const message = {
        messageTemplate: 'sessionReviewSubmitted',
        sessionName: data.sessionName,
        eventId: data.event.eventId,
        dateStr: moment().format('MM/DD/YYYY [at] h:mm a z'),
      };

      history.push('/training-reports/in-progress', { message });
    } catch (_e) {
      setError('There was an error saving the session report. Please try again later.');
    } finally {
      setIsAppLoading(false);
    }
  };

  const onFormSubmit = async () => {
    try {
      // reset the error message
      setError('');
      setIsAppLoading(true);

      // grab the newest data from the form
      const { ...data } = hookForm.getValues();

      // Get form data based on role IST vs POC.
      const keyArray = determineKeyArray({
        isAdminUser,
        isPoc,
        eventOrganizer,
        isCollaborator,
        isOwner,
        isApprover,
        isNcUser,
        facilitation: data?.facilitation || '',
        isSubmitted: data?.submitted,
      });
      let roleData = reduceDataToMatchKeys(keyArray, data);

      // If we are a POC submitting set POC submitted values in data.
      if (isPoc || isAdminUser) {
        roleData.pocComplete = true;
        roleData.pocCompleteId = user.id;
        roleData.pocCompleteDate = moment().format('YYYY-MM-DD');
      }

      // In the flow (Regional PD w/ NC + facilitation = national_center) the
      // Regional owner's submit is tracked separately from the NC collaborator's
      // submit via ownerComplete. This prevents collabComplete from being set
      // when the owner submits and lets the collaborator continue editing the
      // session summary.
      const facilitation = data?.facilitation || '';
      const isNationalCenterFlow = isNationalCenterFacilitator({ eventOrganizer, facilitation });

      // Owner, collaborator, and admin can submit the session.
      // Use separate booleans so a user in BOTH owner and collaborator roles
      // (e.g. event owner who was also added as a collaborator) correctly
      // writes both ownerComplete and collabComplete in the national center facilitation flow.
      if (isOwner || isCollaborator || isAdminUser) {
        const writeOwner = isNationalCenterFlow && (isOwner || isAdminUser);
        const writeCollab = isCollaborator || isAdminUser || !isNationalCenterFlow;

        if (writeOwner) {
          roleData.ownerComplete = true;
          roleData.ownerCompleteId = user.id;
          roleData.ownerCompleteDate = moment().format('YYYY-MM-DD');
        }
        if (writeCollab) {
          roleData.collabComplete = true;
          roleData.collabCompleteId = user.id;
          roleData.collabCompleteDate = moment().format('YYYY-MM-DD');
        }
      }

      // Remove complete property data based on current role.
      roleData = removeCompleteDataBaseOnRole(roleData);

      // PUT it to the backend
      await updateSession(sessionId, {
        data: {
          ...roleData,
          ...(isRegionalNoNationalCenters && roleData.pocComplete ? { pocComplete: true } : {}),
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
          dateSubmitted: moment().format('MM/DD/YYYY'), // date the session was submitted
          ...(canSelectApprover ? { submitterId: user.id } : {}),
        },
        trainingReportId,
        eventId: trainingReportId || null,
      });

      const message = {
        messageTemplate: 'sessionSubmitted',
        sessionName: data.sessionName,
        eventId: data.event.eventId,
        dateStr: moment().format('MM/DD/YYYY [at] h:mm a z'),
      };

      history.push('/training-reports/in-progress', { message });
    } catch (_e) {
      setError('There was an error saving the session report. Please try again later.');
    } finally {
      setIsAppLoading(false);
    }
  };

  const reportCreator = { name: user.name, roles: user.roles };

  // retrieve the last time the data was saved to local storage
  const savedToStorageTime = formData ? formData.savedToStorageTime : null;

  if (!reportFetched) {
    return null;
  }

  // Don't render until we have valid pages for the user's role
  if (applicationPages.length === 0) {
    return null;
  }

  const { event } = formData;

  return (
    <div className="smart-hub-training-report--session">
      {error && (
        <Alert type="error" className="margin-bottom-3">
          {error}
        </Alert>
      )}
      <Helmet
        titleTemplate="%s - Training Report | TTA Hub"
        defaultTitle="Session - Training Report | TTA Hub"
      />
      <BackLink to="/training-reports/in-progress">Back to Training Reports</BackLink>
      <Grid row className="flex-justify">
        <Grid col="auto">
          <div className="margin-top-2 margin-bottom-4">
            <h1 className="font-serif-2xl text-bold line-height-serif-2 margin-0 margin-bottom-1">
              Training report - Session
            </h1>
            <div className="lead-paragraph">
              {formData.eventId}: {formData?.event?.data?.eventName || ''}
            </div>
          </div>
        </Grid>
      </Grid>
      <NetworkContext.Provider value={{ connectionActive: isOnlineMode() }}>
        {/* eslint-disable-next-line react/jsx-props-no-spreading */}
        <FormProvider {...hookForm}>
          <Navigator
            datePickerKey={datePickerKey}
            key={currentPage}
            editable
            updatePage={updatePage}
            reportCreator={reportCreator}
            lastSaveTime={lastSaveTime}
            updateLastSaveTime={updateLastSaveTime}
            reportId={reportId.current}
            currentPage={currentPage}
            additionalData={{
              status: formData.status,
              pages: applicationPages,
              isAdminUser,
              event,
              approvers: [],
            }}
            formData={formData}
            pages={applicationPages}
            onFormSubmit={onFormSubmit}
            onSave={onSave}
            isApprover={false}
            isPendingApprover={false}
            onReview={onReview}
            errorMessage={errorMessage}
            updateErrorMessage={updateErrorMessage}
            savedToStorageTime={savedToStorageTime}
            onSaveDraft={onSave}
            onSaveAndContinue={onSaveAndContinue}
            showSavedDraft={showSavedDraft}
            updateShowSavedDraft={updateShowSavedDraft}
            formDataStatusProp="reviewStatus"
            shouldAutoSave
          />
        </FormProvider>
      </NetworkContext.Provider>
    </div>
  );
}

SessionForm.propTypes = {
  match: ReactRouterPropTypes.match.isRequired,
};
