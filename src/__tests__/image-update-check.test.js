'use strict';

// Image update detection: digest comparison, ignore semantics, host isolation,
// persistent notification dedup, error handling. Docker and channels are fakes;
// the DB is a real in-memory SQLite with all migrations applied.

process.env.APP_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-encryption-key-for-jest-32chars';
process.env.DB_PATH = ':memory:';

const D1 = 'sha256:' + '1'.repeat(64);
const D2 = 'sha256:' + '2'.repeat(64);
const D3 = 'sha256:' + '3'.repeat(64);

const mockDockerService = { getActiveHosts: jest.fn(), getDocker: jest.fn() };
const mockSendToAll = jest.fn().mockResolvedValue(undefined);
jest.mock('../services/docker', () => mockDockerService);
jest.mock('../services/notificationChannels', () => ({ sendToAll: (...a) => mockSendToAll(...a) }));
jest.mock('../services/registry', () => ({ getAuthForImage: jest.fn(() => null) }));

const { getDb } = require('../db');
const settings = require('../services/settings');
const svc = require('../services/image-update-check');

/** Fake docker: containers [{Image, Labels}], images { ref: { local, remote | err } } */
function fakeDocker(containers, images) {
  const distribution = jest.fn();
  return {
    distribution,
    listContainers: jest.fn().mockResolvedValue(containers),
    getImage: ref => ({
      inspect: async () => {
        const i = images[ref];
        return { RepoDigests: i && i.local ? [`${ref.split(':')[0]}@${i.local}`] : [] };
      },
      distribution: async () => {
        distribution(ref);
        const i = images[ref];
        if (i.err) throw i.err;
        return { Descriptor: { digest: i.remote } };
      },
    }),
  };
}

const row = ref => getDb().prepare('SELECT * FROM image_update_status WHERE image_ref = ?').get(ref);

beforeEach(() => {
  getDb().prepare('DELETE FROM image_update_status').run();
  getDb().prepare("DELETE FROM settings WHERE key = 'image_update_ignore_list'").run();
  mockSendToAll.mockClear();
  mockDockerService.getActiveHosts.mockReset();
  mockDockerService.getDocker.mockReset();
});

function useHost(docker, id = 0) {
  mockDockerService.getActiveHosts.mockReturnValue([{ id }]);
  mockDockerService.getDocker.mockReturnValue(docker);
}

describe('digest comparison', () => {
  it('flags update_available when digests differ and up_to_date when equal', async () => {
    const d = fakeDocker([{ Image: 'app:1', Labels: {} }, { Image: 'db:2', Labels: {} }], {
      'app:1': { local: D1, remote: D2 }, 'db:2': { local: D1, remote: D1 },
    });
    useHost(d);
    const s = await svc.checkAll();
    expect(row('app:1').status).toBe('update_available');
    expect(row('db:2').status).toBe('up_to_date');
    expect(s).toMatchObject({ checked: 2, updates: 1, errors: 0 });
  });

  it('sha256-pinned reference is unknown and never hits the registry', async () => {
    const pinned = 'sha256:' + 'a'.repeat(64);
    const d = fakeDocker([{ Image: pinned, Labels: {} }], {});
    useHost(d);
    await svc.checkAll();
    expect(row(pinned).status).toBe('unknown');
    expect(d.distribution).not.toHaveBeenCalled();
  });

  it('image without RepoDigests (local build) is unknown, no remote call', async () => {
    const d = fakeDocker([{ Image: 'local/build:1', Labels: {} }], { 'local/build:1': { local: null } });
    useHost(d);
    await svc.checkAll();
    expect(row('local/build:1').status).toBe('unknown');
    expect(d.distribution).not.toHaveBeenCalled();
  });
});

describe('ignore semantics', () => {
  it('skips references in the ignore list and containers with the ignore label', async () => {
    settings.set('image_update_ignore_list', JSON.stringify(['listed:1']));
    const d = fakeDocker([
      { Image: 'listed:1', Labels: {} },
      { Image: 'labeled:1', Labels: { 'com.docker-dash.update.ignore': 'true' } },
    ], { 'listed:1': { local: D1, remote: D2 }, 'labeled:1': { local: D1, remote: D2 } });
    useHost(d);
    await svc.checkAll();
    expect(d.distribution).not.toHaveBeenCalled();
    expect(row('listed:1')).toBeUndefined();
    expect(row('labeled:1')).toBeUndefined();
    expect(mockSendToAll).not.toHaveBeenCalled();
  });
});

describe('stale rows', () => {
  it('prunes rows for references no longer in use after a successful listing', async () => {
    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }, { Image: 'old:1', Labels: {} }], {
      'app:1': { local: D1, remote: D1 }, 'old:1': { local: D1, remote: D1 },
    }));
    await svc.checkAll();
    expect(row('old:1')).toBeDefined();

    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote: D1 } }));
    await svc.checkAll();
    expect(row('app:1')).toBeDefined();
    expect(row('old:1')).toBeUndefined();
  });

  it('does not prune when the host listing fails', async () => {
    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote: D1 } }));
    await svc.checkAll();

    useHost({ listContainers: jest.fn().mockRejectedValue(new Error('host down')) });
    await svc.checkAll();
    expect(row('app:1')).toBeDefined();
  });
});

describe('host isolation', () => {
  it('a failing host does not stop the next one', async () => {
    mockDockerService.getActiveHosts.mockReturnValue([{ id: 1 }, { id: 2 }]);
    const good = fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote: D1 } });
    const bad = { listContainers: jest.fn().mockRejectedValue(new Error('host down')) };
    mockDockerService.getDocker.mockImplementation(id => (id === 1 ? bad : good));
    const s = await svc.checkAll();
    expect(row('app:1').host_id).toBe(2);
    expect(s.errors).toBe(1);
  });
});

describe('notification dedup', () => {
  const run = async (remote) => {
    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote } }));
    return svc.checkAll();
  };

  it('baselines on first run, then notifies once per new remote digest', async () => {
    await run(D2);
    expect(mockSendToAll).not.toHaveBeenCalled();
    expect(row('app:1').notified_digest).toBe(D2);

    await run(D2);
    expect(mockSendToAll).not.toHaveBeenCalled();

    await run(D3);
    expect(mockSendToAll).toHaveBeenCalledTimes(1);
    expect(mockSendToAll.mock.calls[0][0]).toMatchObject({ event: 'image_update_available', severity: 'info' });
    expect(row('app:1').notified_digest).toBe(D3);

    await run(D3);
    expect(mockSendToAll).toHaveBeenCalledTimes(1);
  });

  it('notify:false never sends', async () => {
    await run(D2);
    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote: D3 } }));
    await svc.checkAll({ notify: false });
    expect(mockSendToAll).not.toHaveBeenCalled();
  });
});

describe('remote errors', () => {
  it('keeps previous digests, records the error and refreshes checked_at', async () => {
    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, remote: D2 } }));
    await svc.checkAll();
    getDb().prepare("UPDATE image_update_status SET checked_at = '2000-01-01T00:00:00.000Z'").run();

    useHost(fakeDocker([{ Image: 'app:1', Labels: {} }], { 'app:1': { local: D1, err: Object.assign(new Error('boom'), { statusCode: 500 }) } }));
    await svc.checkAll();
    const r = row('app:1');
    expect(r.status).toBe('error');
    expect(r.error).toBe('boom');
    expect(r.local_digest).toBe(D1);
    expect(r.remote_digest).toBe(D2);
    expect(r.checked_at > '2000-01-01').toBe(true);
  });

  it('401 on a registry with no stored credentials gets a clear message', async () => {
    useHost(fakeDocker([{ Image: 'ghcr.io/o/app:1', Labels: {} }],
      { 'ghcr.io/o/app:1': { local: D1, err: Object.assign(new Error('unauthorized'), { statusCode: 401 }) } }));
    // RepoDigests prefix uses the part before ':' of the ref; the fake splits on the first ':'
    await svc.checkAll();
    expect(row('ghcr.io/o/app:1').error).toBe('no credentials for registry ghcr.io');
  });
});

describe('locking and queries', () => {
  it('rejects a concurrent checkAll with ALREADY_RUNNING', async () => {
    let release;
    const gate = new Promise(r => { release = r; });
    const d = fakeDocker([], {});
    d.listContainers = jest.fn(async () => { await gate; return []; });
    useHost(d);
    const first = svc.checkAll();
    expect(svc.isRunning()).toBe(true);
    await expect(svc.checkAll()).rejects.toMatchObject({ code: 'ALREADY_RUNNING' });
    release();
    await first;
    expect(svc.isRunning()).toBe(false);
  });

  it('summary and list honour visible hosts and the status enum', async () => {
    const db = getDb();
    const ins = db.prepare('INSERT INTO image_update_status (host_id, image_ref, status, checked_at) VALUES (?, ?, ?, ?)');
    ins.run(1, 'a:1', 'update_available', '2026-01-01');
    ins.run(2, 'b:1', 'update_available', '2026-01-02');
    ins.run(2, 'c:1', 'up_to_date', '2026-01-03');
    expect(svc.summary([2]).updates).toBe(1);
    expect(svc.summary([1, 2]).updates).toBe(2);
    expect(svc.summary([]).updates).toBe(0);
    expect(svc.list([2]).length).toBe(2);
    expect(svc.list([1, 2], { status: 'update_available' }).length).toBe(2);
    expect(svc.list([1, 2], { status: "x' OR 1=1" })).toEqual([]);
  });
});
