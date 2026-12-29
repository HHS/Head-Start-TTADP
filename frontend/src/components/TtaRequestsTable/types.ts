/** a request as the TTA request list endpoints return it, with what the tables show */
export interface TtaRequestListItem {
  id: number;
  displayId: string;
  regionId: number;
  recipientId: number | null;
  status: string;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  /** when the reviewer or COR declined the request; a resolved request has this or approvedAt */
  declinedAt?: string | null;
  creator: { id: number; name: string };
  reviewer: { id: number; name: string } | null;
  recipient: { id: number; name: string } | null;
  /** the tables show a goal by its category, its standard */
  goalTemplate: { id: number; templateName: string; standard: string | null } | null;
  /** the state a request is in is the state its grants are in */
  grants: { id: number; stateCode: string | null }[];
  /** the COR the reviewer sent the request to, once they have */
  approvers?: {
    id: number;
    userId: number;
    status: string | null;
    user: { id: number; name: string } | null;
  }[];
  /** the staff the reviewer assigned when sending the request on to the COR */
  assignedStaff?: { id: number; name: string }[];
}

/** a page of the TTA request list endpoints */
export interface TtaRequestListResponse {
  count: number;
  rows: TtaRequestListItem[];
}
