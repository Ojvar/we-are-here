#!/usr/bin/env node
/**
 * Reproducible WeAreHere load/performance probe.
 * Measures HTTP latency, Socket.IO delivery latency, a 50-member tour group,
 * and a concurrent connection ceiling against a running API.
 *
 * Usage:
 *   API_BASE_URL=http://127.0.0.1:3000 node infra/scripts/load-test/run.mjs
 */
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const require = createRequire(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/api/package.json'),
);
const { io } = require('socket.io-client');

const API_BASE_URL = process.env.API_BASE_URL ?? 'http://127.0.0.1:3000';
const HTTP_SAMPLES = Number(process.env.LOAD_HTTP_SAMPLES ?? '200');
const HTTP_CONCURRENCY = Number(process.env.LOAD_HTTP_CONCURRENCY ?? '10');
const GROUP_MEMBERS = Number(process.env.LOAD_GROUP_MEMBERS ?? '50');
const CONNECTION_TARGET = Number(process.env.LOAD_CONNECTION_TARGET ?? '1000');
const PASSWORD = 'correct-horse-battery';

function percentile(sorted, p) {
  if (sorted.length === 0) {
    return null;
  }
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    count: sorted.length,
    minMs: sorted[0] ?? null,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted[sorted.length - 1] ?? null,
    avgMs: sorted.length === 0 ? null : sum / sorted.length,
  };
}

async function request(path, options = {}) {
  const started = performance.now();
  const response = await fetch(`${API_BASE_URL}${path}`, options);
  const elapsedMs = performance.now() - started;
  const text = await response.text();
  let body = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: response.status, body, elapsedMs, headers: response.headers };
}

async function jsonRequest(path, options = {}) {
  const headers = {
    'content-type': 'application/json',
    ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers ?? {}),
  };
  return request(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function expectOk(path, options, allowed = [200, 201]) {
  const result = await jsonRequest(path, options);
  if (!allowed.includes(result.status)) {
    throw new Error(
      `${options.method ?? 'GET'} ${path} failed: ${result.status} ${JSON.stringify(result.body)}`,
    );
  }
  return result;
}

async function register(email, displayName) {
  const result = await expectOk('/api/v1/auth/register', {
    method: 'POST',
    body: { email, password: PASSWORD, displayName },
  });
  return result.body;
}

async function login(email) {
  const result = await expectOk(
    '/api/v1/auth/login',
    {
      method: 'POST',
      body: { email, password: PASSWORD },
    },
    [200],
  );
  return result.body;
}

function connect(namespace, token) {
  return new Promise((resolve, reject) => {
    const socket = io(`${API_BASE_URL}${namespace}`, {
      transports: ['websocket'],
      forceNew: true,
      auth: { token },
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`socket connect timeout for ${namespace}`));
    }, 10000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 8000);
    socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function measureHttpLatency() {
  const samples = [];
  let failures = 0;
  const paths = ['/api/v1/health', '/api/v1/health/ready', '/api/v1/plans', '/api/v1/tours'];
  let index = 0;

  async function worker() {
    while (index < HTTP_SAMPLES) {
      const current = index;
      index += 1;
      const path = paths[current % paths.length];
      const result = await request(path);
      if (result.status >= 400) {
        failures += 1;
      } else {
        samples.push(result.elapsedMs);
      }
    }
  }

  const started = performance.now();
  await Promise.all(Array.from({ length: HTTP_CONCURRENCY }, () => worker()));
  const durationMs = performance.now() - started;
  return {
    samples: HTTP_SAMPLES,
    concurrency: HTTP_CONCURRENCY,
    failures,
    durationMs,
    throughputRps: HTTP_SAMPLES / (durationMs / 1000),
    latency: summarize(samples),
    targetP95Ms: 500,
    targetMet: (summarize(samples).p95Ms ?? Number.POSITIVE_INFINITY) < 500,
  };
}

async function seedActors(suffix) {
  const adminEmail = `load-admin-${suffix}@example.com`;
  const leaderEmail = `load-leader-${suffix}@example.com`;
  await register(adminEmail, 'Load Admin');
  await register(leaderEmail, 'Load Leader');

  const adminLogin = await login(adminEmail);
  // Role assignment is not exposed as a public bootstrap besides privileged APIs.
  // The load harness grants roles through a follow-up login after the API test DB helper is unavailable,
  // so the seed admin from prisma/seed.ts is used when present.
  return { adminEmail, leaderEmail, adminLogin };
}

async function bootstrapAdmin() {
  const seededEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@wearehere.local';
  const seededPassword = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe-Admin-Local-Only-32';
  const loginResult = await jsonRequest('/api/v1/auth/login', {
    method: 'POST',
    body: { email: seededEmail, password: seededPassword },
  });
  if (loginResult.status === 200) {
    return loginResult.body.accessToken;
  }
  return null;
}

async function grantRoleViaAdmin(adminToken, userId, role) {
  await expectOk(`/api/v1/users/${userId}/roles`, {
    method: 'POST',
    token: adminToken,
    body: { role },
  });
}

async function currentUser(token) {
  const result = await expectOk('/api/v1/users/me', { token }, [200]);
  return result.body;
}

async function prepareGroupScenario(memberCount) {
  const suffix = `${Date.now()}`;
  let adminToken = await bootstrapAdmin();
  if (!adminToken) {
    const fallback = await seedActors(suffix);
    throw new Error(
      `Seeded platform admin login failed for load test. Register fallback ${fallback.adminEmail} cannot assign PLATFORM_ADMIN without an existing admin.`,
    );
  }

  const leaderEmail = `load-leader-${suffix}@example.com`;
  await register(leaderEmail, 'Load Leader');
  const leaderUser = await currentUser((await login(leaderEmail)).accessToken);
  await grantRoleViaAdmin(adminToken, leaderUser.id, 'TOUR_LEADER');
  const leaderToken = (await login(leaderEmail)).accessToken;

  const plans = await expectOk('/api/v1/plans', {}, [200]);
  let plan = (plans.body.items ?? []).find((item) => item.code === 'leader-starter');
  if (!plan) {
    const created = await expectOk('/api/v1/plans', {
      method: 'POST',
      token: adminToken,
      body: {
        code: `load-plan-${suffix}`,
        name: 'Load Plan',
        audience: 'BOTH',
        billingInterval: 'MONTHLY',
        priceMinorUnits: '0',
        currency: 'IRR',
        status: 'ACTIVE',
      },
    });
    plan = created.body;
    for (const feature of [
      { featureKey: 'max_published_tours', valueType: 'INTEGER', integerValue: '20' },
      { featureKey: 'max_group_capacity', valueType: 'INTEGER', integerValue: String(memberCount) },
    ]) {
      await expectOk(`/api/v1/plans/${plan.id}/features`, {
        method: 'PUT',
        token: adminToken,
        body: feature,
      });
    }
  }

  await expectOk('/api/v1/subscriptions', {
    method: 'POST',
    token: leaderToken,
    body: { planId: plan.id, subscriberType: 'TOUR_LEADER' },
  });

  const categories = await expectOk('/api/v1/tour-categories', {}, [200]);
  let categoryId = categories.body.items?.[0]?.id;
  if (!categoryId) {
    const created = await expectOk('/api/v1/tour-categories', {
      method: 'POST',
      token: adminToken,
      body: { slug: `load-hike-${suffix}`, name: 'Hiking' },
    });
    categoryId = created.body.id;
  }

  const startsAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const endsAt = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const tour = await expectOk('/api/v1/tours', {
    method: 'POST',
    token: leaderToken,
    body: {
      categoryId,
      title: `Load tour ${suffix}`,
      summary: 'Load test ridge walk',
      description: 'Used only by the Phase 9 load harness.',
      timezone: 'Asia/Tehran',
      durationMinutes: 180,
      priceMinorUnits: '0',
      currency: 'IRR',
      defaultCapacity: memberCount,
      meetingLatitude: 35.6892,
      meetingLongitude: 51.389,
      meetingAddress: 'Darband trailhead, Tehran',
      stops: [{ sortOrder: 0, name: 'Trailhead', latitude: 35.6892, longitude: 51.389 }],
      schedules: [{ startsAt, endsAt, timezone: 'Asia/Tehran', capacity: memberCount }],
    },
  });
  await expectOk(`/api/v1/tours/${tour.body.id}/publish`, { method: 'POST', token: leaderToken });
  const group = await expectOk(`/api/v1/tours/${tour.body.id}/groups`, {
    method: 'POST',
    token: leaderToken,
    body: {
      title: 'Load departure',
      scheduleId: tour.body.schedules[0].id,
      capacity: memberCount,
      timezone: 'Asia/Tehran',
      startsAt,
      endsAt,
    },
  });
  await expectOk(`/api/v1/tour-groups/${group.body.id}`, {
    method: 'PATCH',
    token: leaderToken,
    body: { status: 'OPEN' },
  });

  const members = [];
  for (let i = 0; i < memberCount; i += 1) {
    const email = `load-member-${suffix}-${i}@example.com`;
    await register(email, `Member ${i}`);
    const tokens = await login(email);
    await expectOk(`/api/v1/tour-groups/${group.body.id}/bookings`, {
      method: 'POST',
      token: tokens.accessToken,
      body: {
        idempotencyKey: `load-booking-${suffix}-${i}`,
        participants: [{ displayName: `Member ${i}` }],
      },
    });
    members.push({ email, token: tokens.accessToken });
  }

  await expectOk(`/api/v1/tour-groups/${group.body.id}/operations/start`, {
    method: 'POST',
    token: leaderToken,
  });

  for (const member of members) {
    await expectOk(`/api/v1/tour-groups/${group.body.id}/location-consent/grant`, {
      method: 'POST',
      token: member.token,
    });
  }

  const conversation = await expectOk(`/api/v1/tour-groups/${group.body.id}/chat`, {
    method: 'POST',
    token: leaderToken,
  });

  return {
    suffix,
    leaderToken,
    groupId: group.body.id,
    conversationId: conversation.body.id,
    members,
  };
}

async function measureGroupAndSockets(memberCount) {
  const scenario = await prepareGroupScenario(memberCount);
  const locationSockets = [];
  const chatSockets = [];
  const connectStarted = performance.now();

  const leaderLocation = await connect('/location', scenario.leaderToken);
  const leaderChat = await connect('/chat', scenario.leaderToken);
  locationSockets.push(leaderLocation);
  chatSockets.push(leaderChat);
  await emitAck(leaderLocation, 'group:join', { groupId: scenario.groupId });
  await emitAck(leaderChat, 'conversation:join', { conversationId: scenario.conversationId });

  for (const member of scenario.members) {
    const location = await connect('/location', member.token);
    const chat = await connect('/chat', member.token);
    locationSockets.push(location);
    chatSockets.push(chat);
    const locationJoin = await emitAck(location, 'group:join', { groupId: scenario.groupId });
    const chatJoin = await emitAck(chat, 'conversation:join', {
      conversationId: scenario.conversationId,
    });
    if (!locationJoin.ok || !chatJoin.ok) {
      throw new Error('Member failed to join location or chat rooms');
    }
  }
  const connectDurationMs = performance.now() - connectStarted;

  const chatLatencies = [];
  const locationLatencies = [];
  const chatReceives = [];
  const locationReceives = [];

  for (const socket of chatSockets) {
    socket.on('message:created', (payload) => {
      if (payload && typeof payload.createdAt === 'string') {
        chatReceives.push(performance.now());
      } else {
        chatReceives.push(performance.now());
      }
    });
  }
  for (const socket of locationSockets) {
    socket.on('location:updated', () => {
      locationReceives.push(performance.now());
    });
  }

  const sender = chatSockets[1] ?? chatSockets[0];
  for (let i = 0; i < 10; i += 1) {
    const started = performance.now();
    const before = chatReceives.length;
    const ack = await emitAck(sender, 'message:send', {
      conversationId: scenario.conversationId,
      clientMessageId: `load-chat-${scenario.suffix}-${i}`,
      body: `Load message ${i}`,
    });
    if (!ack.ok) {
      throw new Error(`chat send failed: ${JSON.stringify(ack)}`);
    }
    const deadline = Date.now() + 2000;
    while (chatReceives.length < before + memberCount && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    chatLatencies.push(performance.now() - started);
  }

  const locationSender = locationSockets[1] ?? locationSockets[0];
  for (let i = 0; i < 10; i += 1) {
    const started = performance.now();
    const before = locationReceives.length;
    const ack = await emitAck(locationSender, 'location:update', {
      groupId: scenario.groupId,
      latitude: 35.6892 + i * 0.0001,
      longitude: 51.389,
      recordedAt: new Date().toISOString(),
      clientEventId: `load-loc-${scenario.suffix}-${i}`,
      sequence: i + 1,
    });
    if (!ack.ok) {
      throw new Error(`location update failed: ${JSON.stringify(ack)}`);
    }
    const deadline = Date.now() + 2000;
    while (locationReceives.length < before + 1 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    locationLatencies.push(performance.now() - started);
  }

  for (const socket of [...locationSockets, ...chatSockets]) {
    socket.close();
  }

  const chatSummary = summarize(chatLatencies);
  const locationSummary = summarize(locationLatencies);
  return {
    members: memberCount,
    socketsOpened: locationSockets.length + chatSockets.length,
    connectDurationMs,
    chatDelivery: chatSummary,
    locationDelivery: locationSummary,
    chatTargetMs: 2000,
    locationTargetMs: 2000,
    chatTargetMet: (chatSummary.p95Ms ?? Number.POSITIVE_INFINITY) < 2000,
    locationTargetMet: (locationSummary.p95Ms ?? Number.POSITIVE_INFINITY) < 2000,
  };
}

async function probeConnections(target) {
  const healthSockets = [];
  let opened = 0;
  let firstError = null;
  const started = performance.now();
  const batchSize = 50;

  try {
    while (opened < target) {
      const batch = Math.min(batchSize, target - opened);
      const pending = [];
      for (let i = 0; i < batch; i += 1) {
        pending.push(
          request('/api/v1/health').then((result) => {
            if (result.status !== 200) {
              throw new Error(`health status ${result.status}`);
            }
          }),
        );
      }
      await Promise.all(pending);
      opened += batch;
    }
  } catch (error) {
    firstError = error instanceof Error ? error.message : String(error);
  }

  const http = {
    target,
    opened,
    durationMs: performance.now() - started,
    error: firstError,
  };

  const socketTarget = Math.min(target, 1000);
  let socketsOpened = 0;
  let socketError = null;
  const socketStarted = performance.now();
  const tokens = [];
  try {
    const suffix = `${Date.now()}`;
    for (let i = 0; i < Math.min(20, socketTarget); i += 1) {
      const email = `load-conn-${suffix}-${i}@example.com`;
      await register(email, `Conn ${i}`);
      tokens.push((await login(email)).accessToken);
    }
    while (socketsOpened < socketTarget) {
      const token = tokens[socketsOpened % tokens.length];
      const socket = await connect('/chat', token);
      healthSockets.push(socket);
      socketsOpened += 1;
    }
  } catch (error) {
    socketError = error instanceof Error ? error.message : String(error);
  }

  for (const socket of healthSockets) {
    socket.close();
  }

  return {
    http,
    sockets: {
      target: socketTarget,
      opened: socketsOpened,
      durationMs: performance.now() - socketStarted,
      error: socketError,
      reusedTokens: tokens.length,
    },
  };
}

async function main() {
  const ready = await request('/api/v1/health/ready');
  if (ready.status !== 200) {
    throw new Error(`API is not ready: ${ready.status} ${JSON.stringify(ready.body)}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    apiBaseUrl: API_BASE_URL,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    http: await measureHttpLatency(),
    group: await measureGroupAndSockets(GROUP_MEMBERS),
    connections: await probeConnections(CONNECTION_TARGET),
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
