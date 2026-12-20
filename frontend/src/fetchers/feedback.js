import join from 'url-join';
import { get, post } from './index';

const feedbackUrl = join('/', 'api', 'feedback', 'survey');

export async function submitSurveyFeedback(feedbackData) {
  return post(feedbackUrl, feedbackData);
}

export async function getActiveFeedbackSurvey(pageId) {
  const activeUrl = `${join(feedbackUrl, 'active')}?pageId=${encodeURIComponent(pageId)}`;
  const response = await get(activeUrl);
  const payload = await response.json();

  return {
    survey: payload.survey || null,
    completed: Boolean(payload.completed),
  };
}
