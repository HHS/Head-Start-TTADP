import { Button, Dropdown, Fieldset, Form, Label } from '@trussworks/react-uswds';
import _ from 'lodash';
import moment from 'moment';
import PropTypes from 'prop-types';
import React, { useContext } from 'react';
import { useFormContext } from 'react-hook-form';
import { DATE_DISPLAY_FORMAT, managerReportStatuses } from '../../../../../Constants';
import { Accordion } from '../../../../../components/Accordion';
import FormItem from '../../../../../components/FormItem';
import HookFormRichEditor from '../../../../../components/HookFormRichEditor';
import IncompletePages from '../../../../../components/IncompletePages';
import IndicatesRequiredField from '../../../../../components/IndicatesRequiredField';
import RichTextContent from '../../../../../components/RichTextContent';
import { hasApproveActivityReportInRegion } from '../../../../../permissions';
import UserContext from '../../../../../UserContext';
import ApproverStatusList from '../../components/ApproverStatusList';
import DisplayApproverNotes from '../../components/DisplayApproverNotes';
import { InlineReviewEditContext } from '../ReviewSection';
import ApproverSelect from '../Submitter/components/ApproverSelect';

const Review = ({
  additionalNotes,
  onFormReview,
  approverStatusList,
  pendingOtherApprovals,
  dateSubmitted,
  pages,
  showDraftViewForApproverAndCreator,
  availableApprovers,
  reviewItems,
}) => {
  const { handleSubmit, register, watch } = useFormContext();
  const watchTextValue = watch('note');
  const reviewStatus = watch('status');
  const textAreaClass = watchTextValue !== '' ? 'yes-print' : 'no-print';
  const { user } = useContext(UserContext);

  const otherManagerNotes = approverStatusList
    ? approverStatusList.filter((a) => a.user.id !== user.id)
    : null;
  const thisApprovingManager = approverStatusList
    ? approverStatusList.filter((a) => a.user.id === user.id)
    : null;
  const hasBeenReviewed =
    thisApprovingManager &&
    thisApprovingManager.length > 0 &&
    thisApprovingManager[0].status !== null;
  const hasReviewNote =
    thisApprovingManager && thisApprovingManager.length > 0 && thisApprovingManager[0].note;

  const filtered = pages.filter((p) => !(p.state === 'Complete' || p.review));
  const incompletePages = filtered.map((f) => f.label);
  const hasIncompletePages = incompletePages.length > 0;
  const formattedDateSubmitted = dateSubmitted
    ? moment(dateSubmitted).format(DATE_DISPLAY_FORMAT)
    : '';

  return (
    <>
      <h2 className="font-family-serif">
        {pendingOtherApprovals ? 'Pending other approvals' : 'Review and approve'}
      </h2>
      <IndicatesRequiredField />
      {reviewItems && reviewItems.length > 0 && (
        <div className="margin-bottom-3">
          <InlineReviewEditContext.Provider value={false}>
            <Accordion
              bordered
              items={reviewItems}
              pages={pages}
              multiselectable
              canEdit={!!hasApproveActivityReportInRegion(user, watch('regionId'))}
            />
          </InlineReviewEditContext.Provider>
        </div>
      )}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: requires aria-label for accessibility */}
      <div className="smart-hub--creator-notes" aria-label="additionalNotes">
        <p>
          <span className="text-bold">Creator notes</span>
        </p>
        <RichTextContent value={additionalNotes || 'No creator notes'} ariaLabel="Creator notes" />
      </div>
      {otherManagerNotes && otherManagerNotes.length > 0 && (
        <div className="smart-hub--creator-notes margin-top-2">
          <p>
            <span className="text-bold">Manager notes</span>
          </p>
          <DisplayApproverNotes approverStatusList={otherManagerNotes} />
        </div>
      )}

      <Form className="smart-hub--form-large" onSubmit={handleSubmit(onFormReview)}>
        <Fieldset className="smart-hub--report-legend margin-top-4 smart-hub--report-legend__no-legend-margin-top">
          <Label htmlFor="note">Add manager notes</Label>
          <div className={`margin-top-1 ${textAreaClass}`}>
            <HookFormRichEditor
              ariaLabel="Manager notes"
              id="note"
              name="note"
              defaultValue={hasReviewNote ? thisApprovingManager[0].note : null}
            />
          </div>
        </Fieldset>

        {!showDraftViewForApproverAndCreator ? (
          <>
            {dateSubmitted ? (
              <>
                <p className="source-sans-pro text-bold margin-top-3 margin-bottom-0">
                  Date Submitted
                </p>
                <p className="margin-top-0">{formattedDateSubmitted}</p>
              </>
            ) : null}
            <FormItem name="status" label="Choose approval status" className="margin-bottom-3">
              <Dropdown
                id="status"
                name="status"
                defaultValue={
                  reviewStatus ?? (hasBeenReviewed ? thisApprovingManager[0].status : '')
                }
                inputRef={register({ required: true })}
              >
                <option name="default" value="" disabled hidden>
                  - Select -
                </option>
                {managerReportStatuses.map((status) => (
                  <option key={status} value={status}>
                    {_.startCase(status)}
                  </option>
                ))}
              </Dropdown>
            </FormItem>
          </>
        ) : (
          <div className="margin-bottom-3">
            <Fieldset className="smart-hub--report-legend margin-top-4">
              <FormItem label="Approving manager" name="approvers">
                <ApproverSelect
                  name="approvers"
                  valueProperty="user.id"
                  labelProperty="user.fullName"
                  options={availableApprovers.map((a) => ({ value: a.id, label: a.name }))}
                />
              </FormItem>
            </Fieldset>
          </div>
        )}

        <ApproverStatusList approverStatus={approverStatusList} />
        {hasIncompletePages && <IncompletePages incompletePages={incompletePages} />}
        <Button disabled={hasIncompletePages} type="submit">
          {hasBeenReviewed ? 'Update report' : 'Submit'}
        </Button>
      </Form>
    </>
  );
};

Review.propTypes = {
  additionalNotes: PropTypes.string,
  onFormReview: PropTypes.func.isRequired,
  dateSubmitted: PropTypes.string,
  pendingOtherApprovals: PropTypes.bool,
  approverStatusList: PropTypes.arrayOf(
    PropTypes.shape({
      approver: PropTypes.string,
      status: PropTypes.string,
    })
  ),
  showDraftViewForApproverAndCreator: PropTypes.bool.isRequired,
  pages: PropTypes.arrayOf(
    PropTypes.shape({
      state: PropTypes.string,
      review: PropTypes.bool,
      label: PropTypes.string,
    })
  ).isRequired,
  availableApprovers: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.number,
      name: PropTypes.string,
    })
  ).isRequired,
  reviewItems: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      title: PropTypes.string.isRequired,
      content: PropTypes.node.isRequired,
    })
  ).isRequired,
};

Review.defaultProps = {
  pendingOtherApprovals: false,
  additionalNotes: '',
  approverStatusList: [],
  dateSubmitted: null,
};

export default Review;
