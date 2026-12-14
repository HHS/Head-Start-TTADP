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
import moment from 'moment';
import React, { useContext, useEffect, useRef, useState } from 'react';
import FeedbackSurveyContext from '../FeedbackSurveyContext';
import { getActiveFeedbackSurvey } from '../fetchers/feedback';
import useFetch from '../hooks/useFetch';
import FeatureFlag from './FeatureFlag';
import VanillaModal from './VanillaModal';
import './FeedbackSurvey.scss';

export const FEEDBACK_SURVEY_FLAG = 'feedback_survey';
export const MAX_COMMENT_LENGTH = 140;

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

type SubmitStatus = 'idle' | 'submitted' | 'done';

const EMPTY_RESULT: ActiveSurveyResult = { survey: null, completed: true };

function FeedbackSurveyContent({ pageId, onSubmit }: FeedbackSurveyProps) {
  const { data, loading, error } = useFetch(
    EMPTY_RESULT,
    () => getActiveFeedbackSurvey(pageId),
    [pageId],
    'Unable to load feedback survey'
  ) as { data: ActiveSurveyResult; loading: boolean; error: string };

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
  const questions = survey?.questions ?? [];
  // Nothing to show when the page has no survey running or the user already answered it
  const isReady =
    !loading && !error && questions.length > 0 && !completed && submitStatus === 'idle';
  const allAnswered = questions.length > 0 && questions.every((q) => answers[q.id]?.response);
  const isSubmitted = submitStatus === 'submitted';
  const isShowing = Boolean(survey) && (isReady || isSubmitted);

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
      // 409: already answered, e.g. in another tab, so treat it as done
      if ((error as { status?: number })?.status === 409) {
        modalRef.current?.toggleModal(undefined, false);
        setSubmitStatus('submitted');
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
 * Floating "Was this page helpful?" survey for a page. Renders nothing unless the user has the
 * feedback_survey feature flag (admins always do) and the page has an active survey they have not answered.
 */
export default function FeedbackSurvey(props: FeedbackSurveyProps) {
  return (
    <FeatureFlag flag={FEEDBACK_SURVEY_FLAG}>
      <FeedbackSurveyContent {...props} />
    </FeatureFlag>
  );
}
