import React from 'react';

export interface FeedbackSurveyContextValue {
  // True while a page's feedback survey button is on screen
  isSurveyShowing: boolean;
  setIsSurveyShowing: (showing: boolean) => void;
}

const FeedbackSurveyContext = React.createContext<FeedbackSurveyContextValue>({
  isSurveyShowing: false,
  setIsSurveyShowing: () => {},
});

export default FeedbackSurveyContext;
