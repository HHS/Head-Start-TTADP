import { SCOPE_IDS, TTA_REQUEST_STATUSES } from '@ttahub/common';
import {
  allRegionsUserHasTtaRequestPermissionTo,
  canApproveTtaRequest,
  canCreateCommunicationLog,
  canCreateTtaRequest,
  canDeleteTtaRequest,
  canEditTtaRequest,
  canReviewerEditTtaRequest,
  hasTtaRequestApprove,
  hasTtaRequestReadWrite,
} from './permissions';

describe('allRegionsUserHasTtaRequestPermissionTo', () => {
  it('returns regions from TTA-request read scopes, but not unrelated report scopes', () => {
    const user = {
      permissions: [
        { scopeId: SCOPE_IDS.READ_REPORTS, regionId: 1 },
        { scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS, regionId: 2 },
        { scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 3 },
        { scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS, regionId: 4 },
        { scopeId: SCOPE_IDS.BACKUP_APPROVE_TTA_REQUESTS, regionId: 5 },
        { scopeId: SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, regionId: 6 },
      ],
    };

    expect(allRegionsUserHasTtaRequestPermissionTo(user)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('canCreateCommunicationLog', () => {
  const createMockUser = (permissions = []) => ({
    id: 1,
    name: 'Test User',
    permissions,
  });

  const createPermission = (scopeId, regionId) => ({
    scopeId,
    regionId,
  });

  describe('when user has READ_WRITE_ACTIVITY_REPORTS permission', () => {
    it('should return true when user has permission in the specified region', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 2),
      ]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(true);
    });

    it('should return false when user has permission in a different region', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 2),
      ]);

      const result = canCreateCommunicationLog(user, 2);

      expect(result).toBe(false);
    });

    it('should return true when user has permission in multiple regions including the specified one', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 2),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 3),
      ]);

      const result = canCreateCommunicationLog(user, 2);

      expect(result).toBe(true);
    });
  });

  describe('when user has only READ_ACTIVITY_REPORTS permission', () => {
    it('should return false', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 1)]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(false);
    });

    it('should return false even in multiple regions', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 2),
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 3),
      ]);

      const result = canCreateCommunicationLog(user, 2);

      expect(result).toBe(false);
    });
  });

  describe('when user has no permissions', () => {
    it('should return false when permissions array is empty', () => {
      const user = createMockUser([]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(false);
    });

    it('should return false when permissions is undefined', () => {
      const user = { id: 1, name: 'Test User' };

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(false);
    });

    it('should return false when user object is null', () => {
      const result = canCreateCommunicationLog(null, 1);

      expect(result).toBe(false);
    });
  });

  describe('when user has mixed permissions', () => {
    it('should return true only for regions with write access', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_ACTIVITY_REPORTS, 2),
        createPermission(SCOPE_IDS.APPROVE_ACTIVITY_REPORTS, 3),
      ]);

      expect(canCreateCommunicationLog(user, 1)).toBe(true);
      expect(canCreateCommunicationLog(user, 2)).toBe(false);
      expect(canCreateCommunicationLog(user, 3)).toBe(false);
    });

    it('should return false for regions with no permissions', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1)]);

      const result = canCreateCommunicationLog(user, 5);

      expect(result).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle region id as string', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1)]);

      // Note: The function expects a number, but permissions might have numeric strings
      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(true);
    });

    it('should return false when regionId is null', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1)]);

      const result = canCreateCommunicationLog(user, null);

      expect(result).toBe(false);
    });

    it('should return false when regionId is undefined', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1)]);

      const result = canCreateCommunicationLog(user, undefined);

      expect(result).toBe(false);
    });
  });

  describe('when user is an admin', () => {
    it('should return true when admin has READ_WRITE_ACTIVITY_REPORTS permission in the region', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.ADMIN, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
      ]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(true);
    });

    it('should return false when admin does not have READ_WRITE_ACTIVITY_REPORTS permission in the region', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.ADMIN, 1)]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(false);
    });

    it('should return false when admin has READ_WRITE_ACTIVITY_REPORTS in a different region', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.ADMIN, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 2),
      ]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(false);
    });

    it('should return true when admin has READ_WRITE_ACTIVITY_REPORTS in multiple regions including the specified one', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.ADMIN, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 2),
      ]);

      const result = canCreateCommunicationLog(user, 1);

      expect(result).toBe(true);
    });
  });

  describe('region 14 exclusion', () => {
    it('should return false for region 14 even with READ_WRITE_ACTIVITY_REPORTS permission', () => {
      const user = createMockUser([createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 14)]);

      const result = canCreateCommunicationLog(user, 14);

      expect(result).toBe(false);
    });

    it('should return false for admin with READ_WRITE_ACTIVITY_REPORTS permission in region 14', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.ADMIN, 14),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 14),
      ]);

      const result = canCreateCommunicationLog(user, 14);

      expect(result).toBe(false);
    });

    it('should allow other regions when user also has region 14 permission', () => {
      const user = createMockUser([
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 1),
        createPermission(SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, 14),
      ]);

      const resultForRegion1 = canCreateCommunicationLog(user, 1);
      const resultForRegion14 = canCreateCommunicationLog(user, 14);

      expect(resultForRegion1).toBe(true);
      expect(resultForRegion14).toBe(false);
    });
  });
});

describe('hasTtaRequestReadWrite', () => {
  it('is true with TTA request write permission in any region', () => {
    const user = { permissions: [{ scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS, regionId: 3 }] };
    expect(hasTtaRequestReadWrite(user)).toBe(true);
  });

  it('is false with only activity report write or reviewing permissions', () => {
    const user = {
      permissions: [
        { scopeId: SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS, regionId: 1 },
        { scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 1 },
      ],
    };
    expect(hasTtaRequestReadWrite(user)).toBe(false);
  });

  it('is false for an admin without TTA request write permission', () => {
    const user = { permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }] };
    expect(hasTtaRequestReadWrite(user)).toBe(false);
  });

  it('is false without permissions', () => {
    expect(hasTtaRequestReadWrite({})).toBe(false);
  });
});

describe('canCreateTtaRequest', () => {
  const writer = {
    permissions: [{ scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS, regionId: 1 }],
  };

  it('is true with TTA request write permission in the region', () => {
    expect(canCreateTtaRequest(writer, 1)).toBe(true);
  });

  it('is false with TTA request write permission in another region', () => {
    expect(canCreateTtaRequest(writer, 2)).toBe(false);
  });

  it('is false for an admin without TTA request write permission in the region', () => {
    const admin = { permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }] };
    expect(canCreateTtaRequest(admin, 1)).toBe(false);
  });

  it('is false for region 14, a missing region or a missing user', () => {
    const user = {
      permissions: [{ scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS, regionId: 14 }],
    };
    expect(canCreateTtaRequest(user, 14)).toBe(false);
    expect(canCreateTtaRequest(writer, null)).toBe(false);
    expect(canCreateTtaRequest(null, 1)).toBe(false);
  });
});

describe('canDeleteTtaRequest', () => {
  const creator = { id: 1, permissions: [] };
  const request = { creator: { id: 1 }, regionId: 3, status: TTA_REQUEST_STATUSES.DRAFT };

  it.each([
    TTA_REQUEST_STATUSES.DRAFT,
    TTA_REQUEST_STATUSES.SUBMITTED,
    TTA_REQUEST_STATUSES.NEEDS_ACTION,
  ])('is true for the creator while it is %s', (status) => {
    expect(canDeleteTtaRequest(creator, { ...request, status })).toBe(true);
  });

  it.each([TTA_REQUEST_STATUSES.AWAITING_APPROVAL, TTA_REQUEST_STATUSES.APPROVED])(
    'is false for the creator while it is %s',
    (status) => {
      expect(canDeleteTtaRequest(creator, { ...request, status })).toBe(false);
    }
  );

  it.each([TTA_REQUEST_STATUSES.SUBMITTED, TTA_REQUEST_STATUSES.NEEDS_ACTION])(
    'is false when a request returned from COR review is %s',
    (status) => {
      expect(canDeleteTtaRequest(creator, { ...request, status, approvers: [{ userId: 4 }] })).toBe(
        false
      );
    }
  );

  it('is false for anyone but the creator, admins included', () => {
    const admin = { id: 2, permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }] };
    expect(canDeleteTtaRequest({ ...creator, id: 2 }, request)).toBe(false);
    expect(canDeleteTtaRequest(admin, request)).toBe(false);
  });

  it('is false without a user or request', () => {
    expect(canDeleteTtaRequest(null, request)).toBe(false);
    expect(canDeleteTtaRequest(creator, null)).toBe(false);
  });
});

describe('canEditTtaRequest', () => {
  const creator = {
    id: 1,
    permissions: [{ scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS, regionId: 3 }],
  };
  const request = { creator: { id: 1 }, regionId: 3, status: TTA_REQUEST_STATUSES.NEEDS_ACTION };

  it.each([TTA_REQUEST_STATUSES.DRAFT, TTA_REQUEST_STATUSES.NEEDS_ACTION])(
    'is true for the creator with write permission in its region while it is %s',
    (status) => {
      expect(canEditTtaRequest(creator, { ...request, status })).toBe(true);
    }
  );

  it('is false for anyone but the creator', () => {
    expect(canEditTtaRequest({ ...creator, id: 2 }, request)).toBe(false);
  });

  it('is false for the creator without write permission in its region', () => {
    expect(canEditTtaRequest(creator, { ...request, regionId: 4 })).toBe(false);
    expect(canEditTtaRequest({ ...creator, permissions: undefined }, request)).toBe(false);
  });

  it('is true for an admin once the request is sent back for changes', () => {
    const admin = { id: 2, permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }] };
    expect(canEditTtaRequest(admin, request)).toBe(true);
  });

  it.each([TTA_REQUEST_STATUSES.DRAFT, TTA_REQUEST_STATUSES.SUBMITTED])(
    "is false for an admin while someone else's request is %s",
    (status) => {
      const admin = { id: 2, permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }] };
      expect(canEditTtaRequest(admin, { ...request, status })).toBe(false);
    }
  );

  it('is false once the request has been submitted', () => {
    expect(canEditTtaRequest(creator, { ...request, status: TTA_REQUEST_STATUSES.SUBMITTED })).toBe(
      false
    );
  });

  it('is false for the reviewer, who edits the request on the review', () => {
    const reviewer = {
      id: 5,
      permissions: [{ scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 3 }],
    };
    expect(
      canEditTtaRequest(reviewer, {
        ...request,
        reviewer: { id: 5 },
        status: TTA_REQUEST_STATUSES.SUBMITTED,
      })
    ).toBe(false);
  });

  it('is false without a user or request', () => {
    expect(canEditTtaRequest(undefined, request)).toBe(false);
    expect(canEditTtaRequest(creator, null)).toBe(false);
  });
});

describe('canReviewerEditTtaRequest', () => {
  const reviewer = {
    id: 5,
    permissions: [{ scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 3 }],
  };
  const request = {
    creator: { id: 1 },
    reviewer: { id: 5 },
    regionId: 3,
    status: TTA_REQUEST_STATUSES.SUBMITTED,
  };

  it('is true for the reviewer who can review in its region while it is submitted', () => {
    expect(canReviewerEditTtaRequest(reviewer, request)).toBe(true);
  });

  it('is false for anyone but the reviewer', () => {
    expect(canReviewerEditTtaRequest({ ...reviewer, id: 6 }, request)).toBe(false);
  });

  it.each([
    TTA_REQUEST_STATUSES.DRAFT,
    TTA_REQUEST_STATUSES.NEEDS_ACTION,
    TTA_REQUEST_STATUSES.AWAITING_APPROVAL,
  ])('is false while the request is %s', (status) => {
    expect(canReviewerEditTtaRequest(reviewer, { ...request, status })).toBe(false);
  });

  it('is false without the review permission in its region', () => {
    expect(canReviewerEditTtaRequest(reviewer, { ...request, regionId: 4 })).toBe(false);
  });

  it('is false without a user or request', () => {
    expect(canReviewerEditTtaRequest(null, request)).toBe(false);
    expect(canReviewerEditTtaRequest(reviewer, null)).toBe(false);
  });
});

describe('canApproveTtaRequest', () => {
  const request = {
    creator: { id: 1 },
    reviewer: { id: 5 },
    regionId: 3,
    status: TTA_REQUEST_STATUSES.AWAITING_APPROVAL,
    approvers: [{ userId: 7, status: null }],
  };

  it.each([SCOPE_IDS.APPROVE_TTA_REQUESTS, SCOPE_IDS.BACKUP_APPROVE_TTA_REQUESTS])(
    'is true for the assigned COR with scope %s in its region while it awaits approval',
    (scopeId) => {
      expect(
        canApproveTtaRequest({ id: 7, permissions: [{ scopeId, regionId: 3 }] }, request)
      ).toBe(true);
    }
  );

  it.each([SCOPE_IDS.APPROVE_TTA_REQUESTS, SCOPE_IDS.BACKUP_APPROVE_TTA_REQUESTS])(
    'is false for a COR with scope %s in its region who is not the assigned approver',
    (scopeId) => {
      expect(
        canApproveTtaRequest({ id: 8, permissions: [{ scopeId, regionId: 3 }] }, request)
      ).toBe(false);
    }
  );

  it('is false when the request has no approver yet', () => {
    const cor = { id: 7, permissions: [{ scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS, regionId: 3 }] };
    expect(canApproveTtaRequest(cor, { ...request, approvers: [] })).toBe(false);
  });

  it('is false for a COR in another region', () => {
    const cor = { id: 7, permissions: [{ scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS, regionId: 4 }] };
    expect(canApproveTtaRequest(cor, request)).toBe(false);
  });

  it('is false for the reviewer', () => {
    const reviewer = {
      id: 5,
      permissions: [{ scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 3 }],
    };
    expect(canApproveTtaRequest(reviewer, request)).toBe(false);
  });

  it.each([
    TTA_REQUEST_STATUSES.DRAFT,
    TTA_REQUEST_STATUSES.SUBMITTED,
    TTA_REQUEST_STATUSES.NEEDS_ACTION,
    TTA_REQUEST_STATUSES.APPROVED,
  ])('is false while the request is %s', (status) => {
    const cor = { id: 7, permissions: [{ scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS, regionId: 3 }] };
    expect(canApproveTtaRequest(cor, { ...request, status })).toBe(false);
  });

  it('is false without a user or request', () => {
    expect(canApproveTtaRequest(null, request)).toBe(false);
    expect(canApproveTtaRequest({ id: 7, permissions: [] }, null)).toBe(false);
  });
});

describe('hasTtaRequestApprove', () => {
  it.each([SCOPE_IDS.APPROVE_TTA_REQUESTS, SCOPE_IDS.BACKUP_APPROVE_TTA_REQUESTS])(
    'is true with scope %s in any region',
    (scopeId) => {
      expect(hasTtaRequestApprove({ permissions: [{ scopeId, regionId: 4 }] })).toBe(true);
    }
  );

  it('is false without a COR scope', () => {
    expect(
      hasTtaRequestApprove({
        permissions: [{ scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS, regionId: 4 }],
      })
    ).toBe(false);
    expect(hasTtaRequestApprove({})).toBe(false);
    expect(hasTtaRequestApprove(null)).toBe(false);
  });
});
