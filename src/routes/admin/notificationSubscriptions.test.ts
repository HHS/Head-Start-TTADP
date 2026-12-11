import httpCodes from 'http-codes';
import { handleError } from '../../lib/apiErrorHandler';
import filtersToScopes from '../../scopes';
import {
  notificationSettings,
  notificationSubscriptions,
} from '../../services/notificationSubscriptions';
import { getNotificationSubscriptions } from './notificationSubscriptions';

jest.mock('../../services/notificationSubscriptions', () => ({
  ...jest.requireActual('../../services/notificationSubscriptions'),
  notificationSettings: jest.fn(),
  notificationSubscriptions: jest.fn(),
}));

jest.mock('../../scopes', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../lib/apiErrorHandler', () => ({
  handleError: jest.fn(),
}));

const SETTINGS = {
  emailSetting: { id: 1, default: 'never' },
  inAppSetting: { id: 2, default: true },
};
const SCOPES = [{ homeRegionId: [3] }];

const mockResponse = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
};

const call = async (query: Record<string, unknown>) => {
  const res = mockResponse();
  await getNotificationSubscriptions({ query } as any, res as any);
  return res;
};

describe('getNotificationSubscriptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (notificationSettings as jest.Mock).mockResolvedValue(SETTINGS);
    (filtersToScopes as jest.Mock).mockResolvedValue({ notificationSubscription: SCOPES });
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
  });

  it('turns filters into scopes and returns subscriptions', async () => {
    const payload = { notification: 'WhenReportApproval', users: [] };
    (notificationSubscriptions as jest.Mock).mockResolvedValue(payload);

    const res = await call({
      notification: 'WhenReportApproval',
      'region.in': '3',
      'role.in': ['4', '7'],
      'name.ctn': 'smith',
      'changedOnly.in': 'true',
      'email.in': ['immediately', 'this week'],
      'inApp.in': 'false',
      offset: '20',
      limit: '10',
    });

    expect(notificationSettings).toHaveBeenCalledWith('WhenReportApproval');
    expect(filtersToScopes).toHaveBeenCalledWith(
      {
        'region.in': ['3'],
        'role.in': ['4', '7'],
        'name.ctn': ['smith'],
        'changedOnly.in': ['true'],
        'email.in': ['immediately', 'this week'],
        'inApp.in': ['false'],
      },
      { notificationSubscription: SETTINGS }
    );
    expect(notificationSubscriptions).toHaveBeenCalledWith({
      notification: 'WhenReportApproval',
      ...SETTINGS,
      scopes: SCOPES,
      offset: 20,
      limit: 10,
    });
    expect(res.status).toHaveBeenCalledWith(httpCodes.OK);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it('drops empty filters and ignores unknown params', async () => {
    await call({
      notification: 'WhenReportApproval',
      'region.in': '',
      'role.in': '',
      'name.ctn': '',
      'email.in': '',
      'inApp.in': '',
      region: '1',
    });
    expect(filtersToScopes).toHaveBeenCalledWith({}, { notificationSubscription: SETTINGS });
    expect(notificationSubscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 0, limit: 10 })
    );
  });

  it('returns every match when all is set', async () => {
    await call({ notification: 'WhenReportApproval', all: 'true', offset: '20', limit: '10' });
    expect(notificationSubscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 0, limit: null })
    );
  });

  it.each([
    [{}, 'Invalid notification'],
    [{ notification: 'WhenNothing' }, 'Invalid notification'],
    [{ notification: ['WhenReportApproval'] }, 'Invalid notification'],
    [{ notification: 'WhenReportApproval', 'region.in': '1 OR 1=1' }, 'Invalid region.in'],
    [{ notification: 'WhenReportApproval', 'region.in': '0' }, 'Invalid region.in'],
    [{ notification: 'WhenReportApproval', 'region.in': ['1', 'x'] }, 'Invalid region.in'],
    [{ notification: 'WhenReportApproval', 'role.in': '1 OR 1=1' }, 'Invalid role.in'],
    [{ notification: 'WhenReportApproval', 'role.in': ['2', '0'] }, 'Invalid role.in'],
    [{ notification: 'WhenReportApproval', 'name.ctn': { a: 'b' } }, 'Invalid name.ctn'],
    [{ notification: 'WhenReportApproval', 'changedOnly.in': 'yes' }, 'Invalid changedOnly.in'],
    [{ notification: 'WhenReportApproval', all: 'yes' }, 'Invalid all'],
    [{ notification: 'WhenReportApproval', 'email.in': 'sometimes' }, 'Invalid email.in'],
    [{ notification: 'WhenReportApproval', 'email.in': ["never' OR 1=1"] }, 'Invalid email.in'],
    [{ notification: 'WhenReportApproval', 'inApp.in': 'yes' }, 'Invalid inApp.in'],
    [{ notification: 'WhenReportApproval', offset: '-1' }, 'Invalid offset or limit'],
    [{ notification: 'WhenReportApproval', limit: '0' }, 'Invalid offset or limit'],
    [{ notification: 'WhenReportApproval', limit: '101' }, 'Invalid offset or limit'],
    [{ notification: 'WhenReportApproval', offset: ['1', '2'] }, 'Invalid offset or limit'],
  ])('rejects bad input %j', async (query, error) => {
    const res = await call(query);
    expect(res.status).toHaveBeenCalledWith(httpCodes.BAD_REQUEST);
    expect(res.json).toHaveBeenCalledWith({ error });
    expect(notificationSubscriptions).not.toHaveBeenCalled();
  });

  it('handles service errors', async () => {
    (notificationSubscriptions as jest.Mock).mockRejectedValue(new Error('boom'));
    await call({ notification: 'WhenReportApproval' });
    expect(handleError).toHaveBeenCalled();
  });
});
