import { DECIMAL_BASE } from '@ttahub/common';
import join from 'url-join';
import { filtersToQueryString } from '../utils';
import { destroy, get, post, put } from './index';

const ttaRequestsUrl = '/api/tta-requests';

export const createTtaRequest = async (data) => {
  const ttaRequest = await post(ttaRequestsUrl, data);
  return ttaRequest.json();
};

export const getTtaRequests = async (filters) => {
  const ttaRequests = await get(`${ttaRequestsUrl}?${filtersToQueryString(filters)}`);
  return ttaRequests.json();
};

export const getApprovedTtaRequests = async (filters) => {
  const ttaRequests = await get(
    `${join(ttaRequestsUrl, 'approved')}?${filtersToQueryString(filters)}`
  );
  return ttaRequests.json();
};

export const getTtaRequestReviewers = async (regionId) => {
  const reviewers = await get(
    join(ttaRequestsUrl, 'region', regionId.toString(DECIMAL_BASE), 'reviewers')
  );
  return reviewers.json();
};

export const getTtaRequestAssignableStaff = async (regionId) => {
  const staff = await get(
    join(ttaRequestsUrl, 'region', regionId.toString(DECIMAL_BASE), 'assignable-staff')
  );
  return staff.json();
};

export const getTtaRequestApprovers = async (regionId) => {
  const approvers = await get(
    join(ttaRequestsUrl, 'region', regionId.toString(DECIMAL_BASE), 'approvers')
  );
  return approvers.json();
};

export const getTtaRequestsByRecipient = async (regionId, recipientId) => {
  const ttaRequests = await get(
    join(
      ttaRequestsUrl,
      'region',
      regionId.toString(DECIMAL_BASE),
      'recipient',
      recipientId.toString(DECIMAL_BASE)
    )
  );
  return ttaRequests.json();
};

export const getTtaRequest = async (ttaRequestId) => {
  const ttaRequest = await get(join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE)));
  return ttaRequest.json();
};

export const saveTtaRequest = async (ttaRequestId, data) => {
  const ttaRequest = await put(join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE)), data);
  return ttaRequest.json();
};

export const submitTtaRequest = async (ttaRequestId, data) => {
  const ttaRequest = await put(
    join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE), 'submit'),
    data
  );
  return ttaRequest.json();
};

export const reviewTtaRequest = async (ttaRequestId, data) => {
  const ttaRequest = await put(
    join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE), 'review'),
    data
  );
  return ttaRequest.json();
};

export const approveTtaRequest = async (ttaRequestId, data) => {
  const ttaRequest = await put(
    join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE), 'approve'),
    data
  );
  return ttaRequest.json();
};

export const deleteTtaRequest = async (ttaRequestId) => {
  await destroy(join(ttaRequestsUrl, ttaRequestId.toString(DECIMAL_BASE)));
};

// the COR approves every request they selected, or none of them
export const batchApproveTtaRequests = async (ids) => {
  const ttaRequests = await put(join(ttaRequestsUrl, 'approve'), { ids });
  return ttaRequests.json();
};

export const getApprovedTtaRequestsByRecipient = async (regionId, recipientId) => {
  const ttaRequests = await get(
    join(
      ttaRequestsUrl,
      'region',
      regionId.toString(DECIMAL_BASE),
      'recipient',
      recipientId.toString(DECIMAL_BASE),
      'approved'
    )
  );
  return ttaRequests.json();
};
