'use strict';

// Integration tests for custom templates CRUD endpoints.
// Tests built-in listing, custom creation, override, reset, delete, and RBAC.

process.env.APP_SECRET = 'test-secret-for-templates-tests';
process.env.APP_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'TemplateTest123!';

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Initialize DB (runs migrations)
const { getDb } = require('../db');
getDb();

// Seed admin + create a viewer user for RBAC tests
const authService = require('../services/auth');
authService.seedAdmin();

// Register routes
app.use('/api/auth', require('../routes/auth'));
app.use('/api/templates', require('../routes/templates'));

let adminToken = null;
let viewerToken = null;

beforeAll(async () => {
  require('./helpers/seedTestAdmin').clearMustChange('admin');
  // Login as admin
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username: 'admin', password: 'TemplateTest123!' });
  adminToken = res.body.token;

  // Create a viewer user for RBAC tests
  await request(app)
    .post('/api/auth/users')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ username: 'viewer1', password: 'ViewerPass123!', role: 'viewer' });

  const viewerRes = await request(app)
    .post('/api/auth/login')
    .send({ username: 'viewer1', password: 'ViewerPass123!' });
  viewerToken = viewerRes.body.token;
});

describe('GET /api/templates', () => {
  // Happy path: returns built-in templates
  it('should return built-in templates for authenticated user', async () => {
    const res = await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.templates).toBeTruthy();
    expect(Array.isArray(res.body.templates)).toBe(true);
    expect(res.body.templates.length).toBeGreaterThan(10);
    expect(res.body.categories).toBeTruthy();
    expect(res.body.total).toBeGreaterThan(10);

    // Each template has expected shape
    const t = res.body.templates[0];
    expect(t).toHaveProperty('id');
    expect(t).toHaveProperty('name');
    expect(t).toHaveProperty('category');
    expect(t).toHaveProperty('compose');
    expect(t.isBuiltin).toBe(true);
  });

  // Security: requires authentication
  it('should return 401 without auth', async () => {
    await request(app).get('/api/templates').expect(401);
  });
});

describe('POST /api/templates — create custom template', () => {
  it('should create a custom template', async () => {
    const res = await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'my-custom-app',
        name: 'My Custom App',
        category: 'Custom',
        compose: 'services:\n  app:\n    image: myapp:latest',
      })
      .expect(201);

    expect(res.body.ok).toBe(true);
    expect(res.body.id).toBe('my-custom-app');
  });

  // Verify custom template appears in list
  it('should include custom template in list', async () => {
    const res = await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const custom = res.body.templates.find(t => t.id === 'my-custom-app');
    expect(custom).toBeTruthy();
    expect(custom.isCustom).toBe(true);
    expect(custom.name).toBe('My Custom App');
  });

  // Duplicate custom ID returns 409
  it('should return 409 for duplicate custom ID', async () => {
    const res = await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'my-custom-app',
        name: 'Duplicate',
        compose: 'services:\n  dup:\n    image: dup:latest',
      })
      .expect(409);

    expect(res.body.error).toContain('already exists');
  });

  // Built-in ID conflict returns 409
  it('should return 409 when using a built-in template ID', async () => {
    const res = await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'nginx',
        name: 'My Nginx',
        compose: 'services:\n  nginx:\n    image: nginx:custom',
      })
      .expect(409);

    expect(res.body.error).toContain('built-in');
  });

  // Validation: missing required fields
  it('should return 400 when missing required fields', async () => {
    const res = await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ id: 'incomplete' })
      .expect(400);

    expect(res.body.error).toBeTruthy();
  });

  // RBAC: viewer cannot create
  it('should return 403 for viewer role', async () => {
    await request(app)
      .post('/api/templates')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        id: 'viewer-template',
        name: 'Viewer Template',
        compose: 'services:\n  v:\n    image: v:latest',
      })
      .expect(403);
  });
});

describe('PUT /api/templates/:id — update template', () => {
  // Update custom template
  it('should update a custom template', async () => {
    const res = await request(app)
      .put('/api/templates/my-custom-app')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Updated Custom App',
        compose: 'services:\n  app:\n    image: myapp:v2',
      })
      .expect(200);

    expect(res.body.ok).toBe(true);
  });

  // Override built-in template
  it('should create an override for a built-in template', async () => {
    const res = await request(app)
      .put('/api/templates/redis')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Custom Redis',
        category: 'Custom DB',
        compose: 'services:\n  redis:\n    image: redis:custom',
      })
      .expect(200);

    expect(res.body.ok).toBe(true);

    // Verify the override shows in list
    const listRes = await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const redis = listRes.body.templates.find(t => t.id === 'redis');
    expect(redis.isModified).toBe(true);
    expect(redis.isBuiltin).toBe(true);
    expect(redis.name).toBe('Custom Redis');
  });

  // 404 for nonexistent template
  it('should return 404 for nonexistent template', async () => {
    await request(app)
      .put('/api/templates/nonexistent-xyz')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'X', compose: 'services:\n  x:\n    image: x:1' })
      .expect(404);
  });
});

describe('POST /api/templates/:id/reset — reset built-in override', () => {
  it('should remove the built-in override', async () => {
    const res = await request(app)
      .post('/api/templates/redis/reset')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.ok).toBe(true);

    // Verify redis is back to original
    const listRes = await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const redis = listRes.body.templates.find(t => t.id === 'redis');
    expect(redis.isModified).toBeFalsy();
    expect(redis.isBuiltin).toBe(true);
  });

  // Non-built-in template returns 400
  it('should return 400 for non-built-in template', async () => {
    const res = await request(app)
      .post('/api/templates/my-custom-app/reset')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    expect(res.body.error).toContain('built-in');
  });
});

describe('DELETE /api/templates/:id — delete custom template', () => {
  // Delete custom template
  it('should delete a custom template', async () => {
    const res = await request(app)
      .delete('/api/templates/my-custom-app')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.ok).toBe(true);
  });

  // Cannot delete built-in
  it('should return 400 when deleting a built-in template', async () => {
    const res = await request(app)
      .delete('/api/templates/nginx')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    expect(res.body.error).toContain('built-in');
  });

  // 404 for nonexistent (not a built-in, so the delete query finds 0 rows)
  it('should return 404 for nonexistent custom template', async () => {
    await request(app)
      .delete('/api/templates/does-not-exist')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });
});

describe('SiteWatcher deployment through the templates API', () => {
  let docker, options, unhealthy;
  beforeEach(() => {
    options = [];
    unhealthy = false;
    docker = {
      createNetwork: jest.fn().mockResolvedValue({}),
      getContainer: jest.fn(() => ({ inspect: jest.fn().mockRejectedValue(Object.assign(new Error('not found'), { statusCode: 404 })) })),
      getImage: jest.fn(() => ({ inspect: async () => ({ Id: 'sha256:' + 'e'.repeat(64) }) })),
      createContainer: jest.fn(async config => {
        options.push(config);
        return { id: `test-${options.length}`, start: jest.fn().mockResolvedValue(), remove: jest.fn().mockResolvedValue(), inspect: jest.fn().mockResolvedValue({ State: { Running: true, Health: { Status: unhealthy ? 'unhealthy' : 'healthy' } } }) };
      }),
    };
    jest.spyOn(require('../services/docker'), 'getDocker').mockReturnValue(docker);
    jest.spyOn(require('../utils/docker-pull'), 'pullImage').mockResolvedValue();
  });
  afterEach(() => jest.restoreAllMocks());

  it('deploys explicit services, healthcheck, loopback and an isolated shared volume', async () => {
    await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', `Bearer ${adminToken}`).send({ name: 'test-monitor', acknowledgeSecurityNotice: true }).expect(200);
    expect(options.map(config => config.name)).toEqual(['test-monitor-web', 'test-monitor-worker']);
    expect(options[0].Healthcheck.Interval).toBe(15e9);
    expect(options[0].HostConfig.PortBindings['8080/tcp']).toEqual([{ HostIp: '127.0.0.1', HostPort: '18080' }]);
    for (const config of options) {
      expect(config.Image).toBe('sha256:' + 'e'.repeat(64));
      expect(config.Env).toContain('DATABASE_PATH=/data/sitewatcher.db');
      expect(config.HostConfig.Binds).toEqual(['test-monitor_sitewatcher-data:/data']);
    }
    await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', `Bearer ${adminToken}`).send({ name: 'other-monitor', acknowledgeSecurityNotice: true }).expect(200);
    expect(options[2].HostConfig.Binds).toEqual(['other-monitor_sitewatcher-data:/data']);
  });

  it('requires explicit image-risk acknowledgement before any resource changes', async () => {
    await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', `Bearer ${adminToken}`).send({ name: 'review-first' }).expect(400);
    expect(docker.createNetwork).not.toHaveBeenCalled();
  });

  it('does not start the worker when web health fails', async () => {
    unhealthy = true;
    const res = await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', `Bearer ${adminToken}`).send({ name: 'failed-monitor', acknowledgeSecurityNotice: true }).expect(503);
    expect(res.body.error).toContain('failed its healthcheck');
    expect(res.body.rollback).toBe('completed');
    expect(res.body.partial).toHaveLength(0);
    expect(options).toHaveLength(1);
  });

  it('brings the previous container back when its replacement fails readiness', async () => {
    const stack = 'rollback-monitor';
    const old = {
      inspect: jest.fn().mockResolvedValue({ Id: 'prior-id', Config: { Labels: { 'com.docker.compose.project': stack } }, State: { Running: true } }),
      rename: jest.fn().mockResolvedValue(), stop: jest.fn().mockResolvedValue(), start: jest.fn().mockResolvedValue(),
      remove: jest.fn(),
    };
    const lookup = docker.getContainer.getMockImplementation();
    docker.getContainer.mockImplementation(name => name === stack + '-web' || name === 'prior-id' ? old : lookup());
    unhealthy = true;
    const result = await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', 'Bearer ' + adminToken)
      .send({ name: stack, acknowledgeSecurityNotice: true }).expect(503);
    expect(result.body.rollback).toBe('completed');
    expect(old.rename).toHaveBeenNthCalledWith(1, { name: expect.stringMatching(/^dd-recovery-template-/) });
    expect(old.rename).toHaveBeenNthCalledWith(2, { name: stack + '-web' });
    expect(old.start).toHaveBeenCalledTimes(1);
    expect(old.remove).not.toHaveBeenCalled();
  });

  it('rejects dependency errors before creating resources', async () => {
    await request(app).post('/api/templates/sitewatcher/deploy').set('Authorization', `Bearer ${adminToken}`).send({ acknowledgeSecurityNotice: true, compose: 'services:\n  web:\n    image: nginx\n    depends_on: [missing]' }).expect(400);
    expect(docker.createNetwork).not.toHaveBeenCalled();
    expect(docker.createContainer).not.toHaveBeenCalled();
  });

  it('keeps existing template volume names and RBAC intact', async () => {
    await request(app).post('/api/templates/nginx/deploy').set('Authorization', `Bearer ${viewerToken}`).send({ name: 'no-access' }).expect(403);
    expect(docker.createContainer).not.toHaveBeenCalled();
    await request(app).post('/api/templates/redis/deploy').set('Authorization', `Bearer ${adminToken}`).send({ name: 'legacy' }).expect(200);
    expect(options[0].HostConfig.Binds).toContain('redis-data:/data');
  });
});

describe('Templates RBAC enforcement', () => {
  it('should allow viewer to GET templates', async () => {
    await request(app)
      .get('/api/templates')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);
  });

  it('should block viewer from PUT', async () => {
    await request(app)
      .put('/api/templates/nginx')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Hacked', compose: 'services:\n  h:\n    image: h:1' })
      .expect(403);
  });

  it('should block viewer from DELETE', async () => {
    await request(app)
      .delete('/api/templates/nginx')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(403);
  });

  it('should block viewer from POST reset', async () => {
    await request(app)
      .post('/api/templates/nginx/reset')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(403);
  });
});
