import httpCodes from 'http-codes';
import { handleError } from '../../lib/apiErrorHandler';
import { notificationSubscriptions } from '../../services/notificationSubscriptions';
import { getNotificationSubscriptions } from './notificationSubscriptions';

jest.mock('../../services/notificationSubscriptions', () => ({
  ...jest.requireActual('../../services/notificationSubscriptions'),
  notificationSubscriptions: jest.fn(),
}));

jest.mock('../../lib/apiErrorHandler', () => ({
  handleError: jest.fn(),
}));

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
  });

  it('returns subscriptions with parsed filters', async () => {
    const payload = { notification: 'WhenReportApproval', users: [] };
    (notificationSubscriptions as jest.Mock).mockResolvedValue(payload);

    const res = await call({
      notification: 'WhenReportApproval',
      region: '3',
      name: '  smith ',
      changedOnly: 'true',
      offset: '20',
      limit: '10',
    });

    expect(notificationSubscriptions).toHaveBeenCalledWith({
      notification: 'WhenReportApproval',
      regions: [3],
      name: 'smith',
      changedOnly: true,
      offset: 20,
      limit: 10,
    });
    expect(res.status).toHaveBeenCalledWith(httpCodes.OK);
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it('treats empty filters as unset', async () => {
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
    await call({ notification: 'WhenReportApproval', region: '', name: '' });
    expect(notificationSubscriptions).toHaveBeenCalledWith({
      notification: 'WhenReportApproval',
      regions: undefined,
      name: undefined,
      changedOnly: false,
      offset: 0,
      limit: 10,
    });
  });

  it('returns every match when all is set', async () => {
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
    await call({ notification: 'WhenReportApproval', all: 'true', offset: '20', limit: '10' });
    expect(notificationSubscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 0, limit: null })
    );
  });

  it('parses the email and in-app filters', async () => {
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
    await call({
      notification: 'WhenReportApproval',
      email: ['immediately', 'this week'],
      inApp: 'false',
    });
    expect(notificationSubscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ emailFrequencies: ['immediately', 'this week'], inApp: false })
    );
  });

  it('treats empty email and in-app filters as unset', async () => {
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
    await call({ notification: 'WhenReportApproval', email: '', inApp: '' });
    expect(notificationSubscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ emailFrequencies: undefined, inApp: undefined })
    );
  });

  it('accepts multiple regions', async () => {
    (notificationSubscriptions as jest.Mock).mockResolvedValue({});
    await call({ notification: 'WhenReportApproval', region: ['1', '4'] });
    expect(notificationSubscriptions).toHaveBeenCalledWith({
      notification: 'WhenReportApproval',
      regions: [1, 4],
      name: undefined,
      changedOnly: false,
      offset: 0,
      limit: 10,
    });
  });

  it.each([
    [{}, 'Invalid notification'],
    [{ notification: 'WhenNothing' }, 'Invalid notification'],
    [{ notification: ['WhenReportApproval'] }, 'Invalid notification'],
    [{ notification: 'WhenReportApproval', region: '1 OR 1=1' }, 'Invalid region'],
    [{ notification: 'WhenReportApproval', region: '0' }, 'Invalid region'],
    [{ notification: 'WhenReportApproval', region: ['1', 'x'] }, 'Invalid region'],
    [{ notification: 'WhenReportApproval', name: ['a', 'b'] }, 'Invalid name'],
    [{ notification: 'WhenReportApproval', changedOnly: 'yes' }, 'Invalid changedOnly'],
    [{ notification: 'WhenReportApproval', all: 'yes' }, 'Invalid all'],
    [{ notification: 'WhenReportApproval', email: 'sometimes' }, 'Invalid email'],
    [{ notification: 'WhenReportApproval', email: ["never' OR 1=1"] }, 'Invalid email'],
    [{ notification: 'WhenReportApproval', inApp: 'yes' }, 'Invalid inApp'],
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
