import { Alert } from '@trussworks/react-uswds';
import parse from 'html-react-parser';
import moment from 'moment';
import PropTypes from 'prop-types';
import React, { useContext, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useHistory } from 'react-router-dom';
import ReactRouterPropTypes from 'react-router-prop-types';
import AppLoadingContext from '../../../../AppLoadingContext';
import BackLink from '../../../../components/BackLink';
import Container from '../../../../components/Container';
import ReadOnlyField from '../../../../components/ReadOnlyField';
import { getCommunicationLogById } from '../../../../fetchers/communicationLog';
import UserContext from '../../../../UserContext';
import DisplayNextSteps from './components/DisplayNextSteps';
import LogLine from './components/LogLine';

const hasRichTextContent = (html) => {
  if (!html) {
    return false;
  }
  const stripped = html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, '')
    .trim();
  return stripped.length > 0;
};

export default function ViewCommunicationLog({ match, recipientName }) {
  const history = useHistory();
  const {
    params: { recipientId, regionId, communicationLogId },
  } = match;

  const { user } = useContext(UserContext);
  const { setIsAppLoading } = useContext(AppLoadingContext);
  const [log, setLog] = useState();

  const isAuthor = log && log.author && log.author.id === user.id;

  useEffect(() => {
    async function fetchLog() {
      try {
        setIsAppLoading(true);
        const response = await getCommunicationLogById(regionId, communicationLogId);
        setLog(response);
      } catch (err) {
        history.push(`/something-went-wrong/${err.status}`);
      } finally {
        setIsAppLoading(false);
      }
    }

    if (!log) {
      fetchLog();
    }
  }, [communicationLogId, log, regionId, setIsAppLoading, history]);

  if (!log) {
    return null;
  }

  const isMultiRecipient = log.recipients.length > 1;

  const editLink = isMultiRecipient
    ? `/communication-log/region/${regionId}/log/${log.id}/log`
    : `/recipient-tta-records/${recipientId}/region/${regionId}/communication/${log.id}/log`;

  return (
    <>
      <Helmet>
        <title>Communication Entry</title>
      </Helmet>
      <div className="padding-y-3">
        <BackLink to={`/recipient-tta-records/${recipientId}/region/${regionId}/communication`}>
          Back to communication log
        </BackLink>
        {isMultiRecipient && isAuthor && (
          <Alert
            type="info"
            headingLevel="h2"
            className="margin-top-3"
            // Matches the design's line break; no USWDS max-width utility sits at this width.
            style={{ maxWidth: '47.5rem' }}
          >
            You are viewing a Communication log for multiple recipients. This log can be removed or
            edited from the <Link to="/communication-log">Regional communication log</Link> and any
            changes made will apply to all recipients on the log.
          </Alert>
        )}
        <h1 className="landing">
          {isMultiRecipient ? `Communication log ${log.displayId}` : recipientName}
        </h1>
        <LogLine
          authorName={log.author.name}
          communicationDate={log.data.communicationDate}
          duration={log.data.duration}
          method={log.data.method}
        />
        <Container paddingX={4} paddingY={2} className="maxw-tablet-lg" positionRelative>
          {isAuthor && (
            <Link
              className="position-absolute top-0 right-0 margin-top-4 margin-right-4"
              to={editLink}
            >
              Edit
            </Link>
          )}
          <ReadOnlyField label="Other TTA staff">
            {log.otherStaff &&
              log.otherStaff.length > 0 &&
              log.otherStaff.map((u) => <div key={u.value}>{u.label}</div>)}
          </ReadOnlyField>
          {isMultiRecipient && (
            <ReadOnlyField label="Recipients">
              <div>
                {log.recipients.map((r) => (
                  <div key={r.id}>{r.name}</div>
                ))}
              </div>
            </ReadOnlyField>
          )}
          <ReadOnlyField label="Purpose">{log.data.purpose}</ReadOnlyField>
          <ReadOnlyField label="Supporting goals">
            {log.data.goals && log.data.goals.map((goal) => goal.label).join(', ')}
          </ReadOnlyField>
          {hasRichTextContent(log.data.notes) && (
            <ReadOnlyField label="Notes">{parse(log.data.notes)}</ReadOnlyField>
          )}
          <ReadOnlyField label="Result">{log.data.result}</ReadOnlyField>
          {log.files && log.files.length > 0 && (
            <>
              <p className="usa-prose margin-bottom-0 text-bold">Supporting attachments</p>
              {log.files.map((file) => (
                <p className="usa-prose margin-top-0 margin-bottom-0" key={file.id}>
                  <a href={file.url.url}>{file.originalFileName}</a>
                </p>
              ))}
            </>
          )}

          <DisplayNextSteps title="Specialist's next steps" steps={log.data.specialistNextSteps} />

          <DisplayNextSteps title="Recipient's next steps" steps={log.data.recipientNextSteps} />

          <p className="text-bold font-sans-3xs base-dark">
            Date of entry: {moment(log.createdAt).format('MMM Do, YYYY')}
          </p>
        </Container>
      </div>
    </>
  );
}

ViewCommunicationLog.propTypes = {
  match: ReactRouterPropTypes.match.isRequired,
  recipientName: PropTypes.string.isRequired,
};
