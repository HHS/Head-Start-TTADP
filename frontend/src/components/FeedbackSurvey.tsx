import {
  Alert,
  Button,
  Fieldset,
  Label,
  ModalToggleButton,
  Radio,
  Textarea,
} from '@trussworks/react-uswds';
import type { ModalRef } from '@trussworks/react-uswds/lib/components/Modal/Modal';
import moment from 'moment-timezone';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import FeedbackSurveyContext from '../FeedbackSurveyContext';
import { getActiveFeedbackSurvey } from '../fetchers/feedback';
import useFetch from '../hooks/useFetch';
import isAdmin from '../permissions';
import UserContext from '../UserContext';
import VanillaModal from './VanillaModal';
import './FeedbackSurvey.scss';

export const MAX_COMMENT_LENGTH = 140;

// Surveys close at the end of their end date, Eastern time, matching the server
const SURVEY_TIMEZONE = 'America/New_York';
// Re-check at least daily, and never in a tight loop if the check keeps failing
const MAX_REVALIDATE_DELAY_MS = 24 * 60 * 60 * 1000;
const MIN_REVALIDATE_DELAY_MS = 60 * 1000;

const SUBMITTED_ANIMATION_DURATION_MS = 1200;
const PULSE_START_MS = 450;
// The end date card slides out once the pulse animation has finished
const PULSE_END_MS = 1650;
// Decorative sparkles that burst from the top of the end date card; each is positioned in SCSS
const SPARKLE_COUNT = 9;

type SurveyResponse = 'yes' | 'no';

interface SurveyQuestion {
  id: number;
  questionText: string;
  order: number;
}

interface ActiveSurvey {
  id: number;
  pageId: string;
  endDate: string | null;
  questions: SurveyQuestion[];
}

interface ActiveSurveyResult {
  survey: ActiveSurvey | null;
  completed: boolean;
}

interface Answer {
  response?: SurveyResponse;
  comment?: string;
}

export interface SurveySubmission {
  surveyId: number;
  responses: { questionId: number; response: SurveyResponse; comment: string }[];
}

interface FeedbackSurveyProps {
  pageId: string;
  onSubmit: (submission: SurveySubmission) => Promise<unknown>;
}

// dismissed: the survey closed before the user could submit
type SubmitStatus = 'idle' | 'submitted' | 'done' | 'dismissed';

const EMPTY_RESULT: ActiveSurveyResult = { survey: null, completed: true };

function FeedbackSurveyContent({ pageId, onSubmit }: FeedbackSurveyProps) {
  // Bumped to re-check the survey in a tab left open, e.g. after an admin closes it or it expires
  const [refreshKey, setRefreshKey] = useState(0);
  // Keeps the last successful result, so a failed re-check leaves the survey as it was; a failed
  // first load leaves EMPTY_RESULT, which shows nothing
  const { data } = useFetch(
    EMPTY_RESULT,
    () => getActiveFeedbackSurvey(pageId),
    [pageId, refreshKey],
    'Unable to load feedback survey'
  ) as { data: ActiveSurveyResult };

  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>('idle');
  const [showPulse, setShowPulse] = useState(false);
  const [showEndDateCard, setShowEndDateCard] = useState(false);
  // Keyed by question id
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const modalRef = useRef<ModalRef>(null);
  const { setIsSurveyShowing } = useContext(FeedbackSurveyContext);

  const { survey, completed } = data;
  const surveyId = survey?.id;
  const endDate = survey?.endDate;
  const questions = survey?.questions ?? [];
  // Nothing to show when the page has no survey running or the user already answered it
  const isReady = questions.length > 0 && !completed && submitStatus === 'idle';
  const allAnswered = questions.length > 0 && questions.every((q) => answers[q.id]?.response);
  const isSubmitted = submitStatus === 'submitted';
  const isShowing = Boolean(survey) && (isReady || isSubmitted);

  // An open modal is left alone so a re-check can't remove it mid-answer; submitting a survey
  // that closed in the meantime dismisses it instead (410)
  const revalidate = useCallback(() => {
    if (!modalRef.current?.modalIsOpen) {
      setRefreshKey((key) => key + 1);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('focus', revalidate);
    return () => window.removeEventListener('focus', revalidate);
  }, [revalidate]);

  // Re-check once the survey's end date has passed
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-arms the timer after each check
  useEffect(() => {
    if (!isReady || !endDate) {
      return undefined;
    }
    const closesAt = moment.tz(endDate, 'YYYY-MM-DD', SURVEY_TIMEZONE).add(1, 'day');
    const delay = Math.min(
      Math.max(closesAt.diff(moment()), MIN_REVALIDATE_DELAY_MS),
      MAX_REVALIDATE_DELAY_MS
    );
    const timer = setTimeout(revalidate, delay);
    return () => clearTimeout(timer);
  }, [isReady, endDate, refreshKey, revalidate]);

  // A different survey (or none) after a re-check starts fresh
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the survey changes
  useEffect(() => {
    setAnswers({});
    setSubmitError(false);
    setSubmitStatus('idle');
  }, [surveyId]);

  // The survey replaces the site-wide Touchpoints feedback link while its button is on screen
  useEffect(() => {
    setIsSurveyShowing(isShowing);
    return () => setIsSurveyShowing(false);
  }, [isShowing, setIsSurveyShowing]);

  const updateAnswer = (questionId: number, field: keyof Answer, value: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { ...prev[questionId], [field]: value },
    }));
  };

  useEffect(() => {
    if (!isReady) {
      return undefined;
    }

    // Trigger a quick pulse shortly after the button appears, then stop.
    const startPulseTimer = setTimeout(() => setShowPulse(true), PULSE_START_MS);
    const stopPulseTimer = setTimeout(() => {
      setShowPulse(false);
      setShowEndDateCard(true);
    }, PULSE_END_MS);

    return () => {
      clearTimeout(startPulseTimer);
      clearTimeout(stopPulseTimer);
    };
  }, [isReady]);

  useEffect(() => {
    if (submitStatus !== 'submitted') {
      return undefined;
    }

    const completionTimer = setTimeout(
      () => setSubmitStatus('done'),
      SUBMITTED_ANIMATION_DURATION_MS
    );
    return () => clearTimeout(completionTimer);
  }, [submitStatus]);

  const handleSurveySubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!survey || !allAnswered || isSubmitting) {
      return;
    }

    setSubmitError(false);
    setIsSubmitting(true);

    try {
      await onSubmit({
        surveyId: survey.id,
        responses: questions.map((q) => ({
          questionId: q.id,
          response: answers[q.id].response as SurveyResponse,
          comment: (answers[q.id].comment || '').trim(),
        })),
      });

      modalRef.current?.toggleModal(undefined, false);
      setSubmitStatus('submitted');
    } catch (error) {
      const status = (error as { status?: number })?.status;
      // 409: already answered, e.g. in another tab, so treat it as done
      if (status === 409) {
        modalRef.current?.toggleModal(undefined, false);
        setSubmitStatus('submitted');
      } else if (status === 410) {
        // 410: the survey closed while open; hide it and bring back the Touchpoints link
        modalRef.current?.toggleModal(undefined, false);
        setSubmitStatus('dismissed');
      } else {
        setSubmitError(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!survey || !isShowing) {
    return null;
  }

  // Surveys that close manually have no end date, so there is nothing to count down to
  const endDateLabel = survey.endDate
    ? moment(survey.endDate, 'YYYY-MM-DD').format('MM/DD/YYYY')
    : null;
  const endDateCardId = `survey-feedback-end-date-${pageId}`;
  const showEndDate = Boolean(endDateLabel) && showEndDateCard && !isSubmitted;

  const triggerClasses = [
    'usa-button',
    'survey-feedback__trigger-button',
    showPulse ? 'survey-feedback__trigger-button--pulse' : '',
    isSubmitted ? 'survey-feedback__trigger-button--submitted' : '',
    'margin-0',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div className="survey-feedback__dock position-fixed right-2 bottom-2 display-flex flex-column flex-align-center">
        {showEndDate && (
          <div className="survey-feedback__end-date">
            <span
              className="survey-feedback__sparkles"
              aria-hidden="true"
              data-testid="survey-feedback-sparkles"
            >
              {Array.from({ length: SPARKLE_COUNT }, (_, index) => (
                <span key={index} className="survey-feedback__sparkle" />
              ))}
            </span>
            <div
              id={endDateCardId}
              className="survey-feedback__end-date-card padding-x-105 padding-top-05 radius-top-md text-white text-bold font-sans-3xs"
            >
              Ends on {endDateLabel}
            </div>
          </div>
        )}
        <ModalToggleButton
          opener
          modalRef={modalRef}
          type="button"
          className={triggerClasses}
          disabled={isSubmitted}
          aria-describedby={showEndDate ? endDateCardId : undefined}
        >
          {isSubmitted ? 'Submitted' : 'Was this page helpful?'}
        </ModalToggleButton>
      </div>

      <VanillaModal
        heading="How did we do?"
        modalRef={modalRef}
        id={`survey-feedback-${pageId}`}
        className="survey-feedback__modal"
      >
        <p className="margin-top-0 margin-bottom-2 font-sans-sm">
          Select &quot;Yes&quot; or &quot;No.&quot; Add additional comments if you would like to,
          then select &quot;Submit.&quot;
        </p>
        <p className="margin-top-0 margin-bottom-3 font-sans-xs text-base-dark">
          A red asterisk (<span className="text-secondary-vivid">*</span>) indicates a required
          field.
        </p>

        <form onSubmit={handleSurveySubmit} noValidate>
          {questions.map((question) => {
            const answer = answers[question.id] || {};
            const comment = answer.comment || '';
            const idSuffix = `${pageId}-${question.id}`;

            return (
              <Fieldset key={question.id} className="margin-top-0 margin-bottom-3">
                <legend className="usa-legend margin-top-0 text-bold">
                  {question.questionText} <span className="text-secondary-vivid">*</span>
                </legend>
                <Radio
                  id={`survey-response-yes-${idSuffix}`}
                  name={`survey-response-${idSuffix}`}
                  label="Yes"
                  value="yes"
                  checked={answer.response === 'yes'}
                  onChange={(e) => updateAnswer(question.id, 'response', e.target.value)}
                />
                <Radio
                  id={`survey-response-no-${idSuffix}`}
                  name={`survey-response-${idSuffix}`}
                  label="No"
                  value="no"
                  checked={answer.response === 'no'}
                  onChange={(e) => updateAnswer(question.id, 'response', e.target.value)}
                />

                <Label
                  htmlFor={`feedback-comment-${idSuffix}`}
                  className="survey-feedback__optional-comments-label"
                >
                  Optional Comments
                </Label>
                <p className="margin-top-1 margin-bottom-1 font-sans-xs text-base-dark">
                  Want to tell us more? Please do not put Personal Identifiable Information (PII) in
                  this field.
                </p>
                <Textarea
                  id={`feedback-comment-${idSuffix}`}
                  name={`feedback-comment-${question.id}`}
                  value={comment}
                  onChange={(e) => updateAnswer(question.id, 'comment', e.target.value)}
                  maxLength={MAX_COMMENT_LENGTH}
                  aria-describedby={`char-count-${idSuffix}`}
                />
                <div id={`char-count-${idSuffix}`} className="font-sans-sm text-base margin-top-1">
                  {MAX_COMMENT_LENGTH - comment.length} characters remaining
                </div>
              </Fieldset>
            );
          })}

          {submitError && (
            <Alert
              type="error"
              role="alert"
              headingLevel="h4"
              slim
              className="margin-top-2 margin-bottom-2"
            >
              Failed to submit survey, please try again later.
            </Alert>
          )}

          <Button type="submit" disabled={!allAnswered || isSubmitting}>
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </Button>
        </form>
      </VanillaModal>
    </>
  );
}

/**
 * Floating "Was this page helpful?" survey for a page. Renders nothing unless the user is an
 * admin (surveys are an admin-only pilot) and the page has an active survey they have not answered.
 */
export default function FeedbackSurvey(props: FeedbackSurveyProps) {
  const { user } = useContext(UserContext) || {};
  if (!isAdmin(user)) {
    return null;
  }
  return <FeedbackSurveyContent {...props} />;
}
