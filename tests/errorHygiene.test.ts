import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  createSafeLogger,
  redactSensitive,
  redactString,
  safeSerializeError,
  type SafeLogEntry,
} from '../src/utils/safeLogger.ts';
import {
  classifyFirestoreError,
  getSafeAuthUserMessage,
  getSafeFirestoreUserMessage,
  installGlobalErrorHandlers,
  resetGlobalErrorHandlersForTest,
  SafeAppError,
  sanitizeFirestorePath,
  toUserFacingError,
} from '../src/utils/safeErrors.ts';
import {
  correlationIdMiddleware,
  createApiNotFoundHandler,
  createFinalErrorHandler,
  sendApiError,
} from '../src/utils/apiErrorMiddleware.ts';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { handleFirestoreError, OperationType } from '../src/firebase.ts';
import { extractUrlMetadata, uploadMediaFile } from '../src/services/wishloopService.ts';
import { createInitialDemoState } from '../src/data/demoSeed.ts';

const FAKE_JWT =
  'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyMTIzIiwiZW1haWwiOiJzZWNyZXRAZXhhbXBsZS5jb20ifQ.signature123456';

test('redacts sensitive keys including tokens, auth headers, cookies, passwords, email, phone, and private bodies', () => {
  const redacted = redactSensitive(
    {
      authorization: `Bearer ${FAKE_JWT}`,
      cookie: 'session=abc123secret',
      password: 'super-secret-password',
      idToken: FAKE_JWT,
      email: 'alice@example.com',
      phoneNumber: '+1-415-555-0199',
      inviteCode: 'wl_abc123def456',
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
      messageBody: 'Private DM text',
      safeOperation: 'media.upload',
      status: 200,
    },
    { isProd: true }
  ) as Record<string, unknown>;

  assert.equal(redacted.authorization, '[REDACTED]');
  assert.equal(redacted.cookie, '[REDACTED]');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.idToken, '[REDACTED]');
  assert.equal(redacted.email, '[REDACTED]');
  assert.equal(redacted.phoneNumber, '[REDACTED]');
  assert.equal(redacted.inviteCode, '[REDACTED]');
  assert.equal(redacted.dataUrl, '[REDACTED]');
  assert.equal(redacted.messageBody, '[REDACTED]');
  assert.equal(redacted.safeOperation, 'media.upload');
  assert.equal(redacted.status, 200);
});

test('redacts sensitive inline strings while preserving ISO timestamps', () => {
  const raw = `at=2026-12-21T06:48:10.000Z Auth Bearer ${FAKE_JWT} key=AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234 user=bob@test.org tel=+91 98765 43210 us=+1 (415) 555-0199 invite=wl_998877aabb path=/app/uploads/secret.png`;
  const prodClean = redactString(raw, { isProd: true });
  assert.ok(prodClean.includes('2026-12-21T06:48:10.000Z'));
  assert.ok(!prodClean.includes(FAKE_JWT));
  assert.ok(!prodClean.includes('AIzaSy'));
  assert.ok(!prodClean.includes('bob@test.org'));
  assert.ok(!prodClean.includes('98765 43210'));
  assert.ok(!prodClean.includes('555-0199'));
  assert.ok(!prodClean.includes('wl_998877aabb'));
  assert.ok(!prodClean.includes('/app/uploads/secret.png'));
  assert.ok(prodClean.includes('[REDACTED_EMAIL]'));
  assert.ok(prodClean.includes('[REDACTED_INVITE]'));
  assert.ok(prodClean.includes('[REDACTED_PATH]'));
  assert.ok(prodClean.includes('[REDACTED_PHONE]'));
});

test('redacts nested objects and arrays containing sensitive records', () => {
  const payload = {
    context: {
      users: [
        { email: 'one@example.com', note: `token ${FAKE_JWT}` },
        { nested: { cookie: 'sid=xyz', phone: '415-555-0123' } },
      ],
    },
  };
  const out = JSON.stringify(redactSensitive(payload, { isProd: true }));
  assert.ok(!out.includes('one@example.com'));
  assert.ok(!out.includes(FAKE_JWT));
  assert.ok(!out.includes('sid=xyz'));
  assert.ok(!out.includes('415-555-0123'));
});

test('handles circular references safely without throwing', () => {
  const circular: Record<string, unknown> = { label: 'node', password: 'pw' };
  circular.self = circular;
  const result = redactSensitive(circular, { isProd: true }) as Record<string, unknown>;
  assert.equal(result.label, 'node');
  assert.equal(result.password, '[REDACTED]');
  assert.equal(result.self, '[Circular]');
});

test('suppresses DEBUG and stack traces in production while retaining redacted stacks in development', () => {
  const prodEntries: SafeLogEntry[] = [];
  const devEntries: SafeLogEntry[] = [];
  const prodLogger = createSafeLogger('test', { isProd: true, sink: (e) => prodEntries.push(e) });
  const devLogger = createSafeLogger('test', { isProd: false, sink: (e) => devEntries.push(e) });

  const err = new Error(`Boom for alice@example.com with Bearer ${FAKE_JWT}`);
  prodLogger.debug('prod debug ignored');
  prodLogger.error('prod failure', { error: safeSerializeError(err, { isProd: true }) });

  devLogger.debug('dev debug kept');
  devLogger.error('dev failure', { error: safeSerializeError(err, { isProd: false }) });

  assert.equal(prodEntries.length, 1);
  assert.equal(prodEntries[0].level, 'ERROR');
  const prodSerialized = JSON.stringify(prodEntries[0]);
  assert.ok(!prodSerialized.includes('"stack"'));
  assert.ok(!prodSerialized.includes('alice@example.com'));
  assert.ok(!prodSerialized.includes(FAKE_JWT));

  assert.equal(devEntries.length, 2);
  assert.equal(devEntries[0].level, 'DEBUG');
  const devErrMeta = devEntries[1].meta?.error as Record<string, unknown>;
  assert.equal(typeof devErrMeta.stack, 'string');
  assert.ok(!String(devErrMeta.stack).includes('alice@example.com'));
  assert.ok(!String(devErrMeta.stack).includes(FAKE_JWT));
});

test('classifies Firestore errors and returns safe non-leaking user messages', () => {
  assert.equal(
    classifyFirestoreError({ code: 'permission-denied', message: 'Missing or insufficient permissions' }),
    'permission-denied'
  );
  assert.equal(
    classifyFirestoreError(new Error('Failed to get document because the client is offline.')),
    'unavailable'
  );
  assert.equal(classifyFirestoreError(new Error('TypeError: Failed to fetch')), 'network');
  assert.equal(
    classifyFirestoreError({ code: 'resource-exhausted', message: 'Quota exceeded' }),
    'resource-exhausted'
  );

  const permMsg = getSafeFirestoreUserMessage('permission-denied');
  assert.ok(!permMsg.toLowerCase().includes('exists'));
  assert.ok(!permMsg.toLowerCase().includes('firestore'));
});

test('sanitizes Firestore document paths to strip private IDs', () => {
  assert.equal(
    sanitizeFirestorePath('spaces/sp_secret123/nodes/nd_456/messages/msg_789'),
    'spaces/:id/nodes/:id/messages/:id'
  );
  assert.equal(sanitizeFirestorePath('users/uid_abc/private/profile'), 'users/:id/private/:id');
  assert.equal(sanitizeFirestorePath(null), 'unknown');
});

test('maps known Auth error codes and hides unknown raw Auth messages', () => {
  assert.equal(
    getSafeAuthUserMessage({ code: 'auth/wrong-password', message: 'Firebase: Error (auth/wrong-password).' }),
    'Incorrect email or password.'
  );
  assert.equal(
    getSafeAuthUserMessage(new Error('Firebase internal auth detail /app/keys secret=abc')),
    'Authentication failed. Please try again.'
  );
});

test('prevents raw JSON, stack traces, internal paths, and tokens from surfacing in UI and ErrorBoundary', () => {
  assert.equal(toUserFacingError(new Error('{"authInfo":{"email":"a@b.com"}}'), 'Fallback'), 'Fallback');
  assert.equal(toUserFacingError(new Error('Error at /app/server.ts:12\n    at fn (/app/a.ts:1)'), 'Fallback'), 'Fallback');
  assert.equal(toUserFacingError(new Error('Missing or insufficient permissions for spaces/secret'), 'Fallback'), 'Fallback');
  assert.equal(toUserFacingError(new Error(`Token expired ${FAKE_JWT}`), 'Fallback'), 'Fallback');
  assert.equal(
    toUserFacingError(
      new SafeAppError({
        category: 'firestore',
        code: 'permission-denied',
        userMessage: 'You do not have permission to perform this action.',
      }),
      'Fallback'
    ),
    'You do not have permission to perform this action.'
  );

  const state = ErrorBoundary.getDerivedStateFromError(
    new Error('{"authInfo":{"email":"secret@example.com"}}')
  );
  assert.equal(state.hasError, true);
  assert.ok(!state.message.includes('secret@example.com'));
  assert.ok(!state.message.includes('authInfo'));
});

test('installGlobalErrorHandlers attaches listeners once and safely handles unhandledrejection', () => {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const origConsoleError = console.error;
  const logged: string[] = [];

  (globalThis as Record<string, unknown>).window = {
    addEventListener: (name: string, fn: (e: unknown) => void) => {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
  };
  console.error = (...args: unknown[]) => {
    logged.push(args.map((a) => String(a)).join(' '));
  };

  try {
    resetGlobalErrorHandlersForTest();
    installGlobalErrorHandlers();
    installGlobalErrorHandlers(); // idempotent check

    assert.equal(listeners.get('unhandledrejection')?.length, 1);
    assert.equal(listeners.get('error')?.length, 1);

    const handler = listeners.get('unhandledrejection')![0];
    handler({ reason: new Error(`Async fail email=user@example.com Bearer ${FAKE_JWT}`) });

    assert.equal(logged.length, 1);
    assert.ok(!logged[0].includes('user@example.com'));
    assert.ok(!logged[0].includes(FAKE_JWT));
  } finally {
    console.error = origConsoleError;
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
    resetGlobalErrorHandlersForTest();
  }
});

test('Express API error middleware handles 400, 413, 404, 401, 403, 429, and 500 safely without leaks', async () => {
  const capturedLogs: SafeLogEntry[] = [];
  const testLogger = createSafeLogger('test-api', {
    isProd: true,
    sink: (e) => capturedLogs.push(e),
  });

  const app = express();
  app.use(correlationIdMiddleware);
  app.use(express.json({ limit: '1kb' }));

  app.post('/api/echo', (req, res) => {
    res.json({ ok: true, hasUrl: Boolean(req.body?.url) });
  });
  app.get('/api/auth-fail', (_req, res) => {
    sendApiError(res, 401, 'Authentication required.', 'auth_required');
  });
  app.get('/api/forbidden', (_req, res) => {
    sendApiError(res, 403, 'You do not have permission to access this resource.', 'forbidden');
  });
  app.get('/api/rate-limit', (_req, res) => {
    sendApiError(res, 429, 'Too many requests. Please wait a moment.', 'rate_limited');
  });
  app.get('/api/boom', () => {
    throw new Error(`DB crash at /app/secret/config.json email=admin@example.com Bearer ${FAKE_JWT}`);
  });

  app.use('/api', createApiNotFoundHandler());
  app.use(createFinalErrorHandler({ isProd: true, logger: testLogger }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Malformed JSON -> 400 + correlation ID passthrough
    const badJsonRes = await fetch(`${base}/api/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'req_valid_123456' },
      body: '{invalid-json',
    });
    const badJson = (await badJsonRes.json()) as { error: string; code: string; requestId: string };
    assert.equal(badJsonRes.status, 400);
    assert.equal(badJson.code, 'invalid_json');
    assert.equal(badJson.requestId, 'req_valid_123456');
    assert.equal(badJsonRes.headers.get('X-Request-Id'), 'req_valid_123456');

    // 2. Oversized JSON payload -> 413
    const bigRes = await fetch(`${base}/api/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(2048) }),
    });
    const bigJson = (await bigRes.json()) as { code: string; requestId: string };
    assert.equal(bigRes.status, 413);
    assert.equal(bigJson.code, 'payload_too_large');
    assert.ok(bigJson.requestId.length >= 8);

    // 3. Unknown /api route -> 404 JSON
    const notFoundRes = await fetch(`${base}/api/does-not-exist`);
    const notFoundJson = (await notFoundRes.json()) as { code: string };
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundJson.code, 'not_found');

    // 4. Standardized 401 / 403 / 429
    assert.equal((await fetch(`${base}/api/auth-fail`)).status, 401);
    assert.equal((await fetch(`${base}/api/forbidden`)).status, 403);
    assert.equal((await fetch(`${base}/api/rate-limit`)).status, 429);

    // 5. Unexpected exception -> 500 generic message, zero stack/path/PII leak
    const boomRes = await fetch(`${base}/api/boom`);
    const boomText = await boomRes.text();
    const boomJson = JSON.parse(boomText) as { error: string; code: string; requestId: string };
    assert.equal(boomRes.status, 500);
    assert.equal(boomJson.error, 'An unexpected server error occurred.');
    assert.equal(boomJson.code, 'internal_error');
    assert.ok(!boomText.includes('/app/secret'));
    assert.ok(!boomText.includes('admin@example.com'));
    assert.ok(!boomText.includes(FAKE_JWT));
    assert.ok(!boomText.includes('stack'));

    // 6. Verify production logs redacted all secrets & omitted stack traces
    const logDump = JSON.stringify(capturedLogs);
    assert.ok(!logDump.includes('/app/secret/config.json'));
    assert.ok(!logDump.includes('admin@example.com'));
    assert.ok(!logDump.includes(FAKE_JWT));
    assert.ok(!logDump.includes('"stack"'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('ErrorBoundary.componentDidCatch logs sanitized error metadata without leaking componentStack or PII', () => {
  const origConsoleError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args.map((a) => String(a)).join(' '));
  };
  try {
    const boundary = new ErrorBoundary({ children: null });
    boundary.componentDidCatch(
      new Error(`Render crash for secret@example.com Bearer ${FAKE_JWT}`),
      { componentStack: '\n    at SecretComponent (/app/src/Secret.tsx:12:4)' }
    );
    assert.equal(logged.length, 1);
    assert.ok(!logged[0].includes('secret@example.com'));
    assert.ok(!logged[0].includes(FAKE_JWT));
    assert.ok(!logged[0].includes('SecretComponent'));
    assert.ok(logged[0].includes('"hasComponentStack":true'));
  } finally {
    console.error = origConsoleError;
  }
});

test('Express error middleware differentiates dev vs prod logging while keeping 500 HTTP responses generic', async () => {
  const devLogs: SafeLogEntry[] = [];
  const devLogger = createSafeLogger('test-dev-api', {
    isProd: false,
    sink: (e) => devLogs.push(e),
  });
  const app = express();
  app.use(correlationIdMiddleware);
  app.get('/api/fail', () => {
    throw new Error(`Dev boom for bob@example.com Bearer ${FAKE_JWT}`);
  });
  app.use(createFinalErrorHandler({ isProd: false, logger: devLogger }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/fail`);
    const body = (await res.json()) as { error: string; code: string; requestId: string };
    assert.equal(res.status, 500);
    assert.equal(body.error, 'An unexpected server error occurred.');
    assert.equal(body.code, 'internal_error');
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(devLogs.length, 1);
    const devErr = devLogs[0].meta?.error as Record<string, unknown>;
    assert.equal(typeof devErr.stack, 'string');
    assert.ok(!String(devErr.stack).includes('bob@example.com'));
    assert.ok(!String(devErr.stack).includes(FAKE_JWT));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('handleFirestoreError classifies permission and network failures, sanitizes paths, and omits PII from logs', () => {
  const origConsoleError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args.map((a) => String(a)).join(' '));
  };

  try {
    assert.throws(
      () =>
        handleFirestoreError(
          {
            code: 'permission-denied',
            message: `Missing or insufficient permissions for user alice@example.com token ${FAKE_JWT}`,
          },
          OperationType.GET,
          'spaces/sp_secret_123/nodes/nd_secret_456'
        ),
      (err: unknown) => {
        assert.ok(err instanceof SafeAppError);
        assert.equal(err.category, 'firestore');
        assert.equal(err.code, 'permission-denied');
        assert.equal(err.retryable, false);
        assert.equal(err.userMessage, 'You do not have permission to perform this action.');
        assert.ok(!err.message.includes('sp_secret_123'));
        return true;
      }
    );

    assert.throws(
      () =>
        handleFirestoreError(
          new Error('Failed to get document because the client is offline.'),
          OperationType.LIST,
          'users/uid_private/friends'
        ),
      (err: unknown) => {
        assert.ok(err instanceof SafeAppError);
        assert.equal(err.code, 'unavailable');
        assert.equal(err.retryable, true);
        return true;
      }
    );

    const dump = logged.join('\n');
    assert.ok(dump.includes('spaces/:id/nodes/:id'));
    assert.ok(dump.includes('users/:id/friends'));
    assert.ok(!dump.includes('sp_secret_123'));
    assert.ok(!dump.includes('nd_secret_456'));
    assert.ok(!dump.includes('uid_private'));
    assert.ok(!dump.includes('alice@example.com'));
    assert.ok(!dump.includes(FAKE_JWT));
    assert.ok(!dump.includes('providerInfo'));
  } finally {
    console.error = origConsoleError;
  }
});

test('extractUrlMetadata and uploadMediaFile produce SafeAppError without leaking raw server/HTML/auth internals', async () => {
  const origFetch = globalThis.fetch;
  try {
    // 1. 429 rate-limit JSON response preserves correlationId and retryable flag
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: 'Too many link preview requests. Please wait a moment and try again.',
          code: 'rate_limited',
          requestId: 'req_rate_limit_123',
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    await assert.rejects(
      () => extractUrlMetadata('https://example.com/item'),
      (err: unknown) => {
        assert.ok(err instanceof SafeAppError);
        assert.equal(err.category, 'api');
        assert.equal(err.code, 'rate_limited');
        assert.equal(err.correlationId, 'req_rate_limit_123');
        assert.equal(err.retryable, true);
        return true;
      }
    );

    // 2. Non-JSON HTML error page falls back cleanly without surfacing raw HTML
    globalThis.fetch = (async () =>
      new Response('<html><body>502 Bad Gateway /app/internal</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html', 'X-Request-Id': 'req_html_502_id' },
      })) as typeof fetch;

    await assert.rejects(
      () => extractUrlMetadata('https://example.com/item'),
      (err: unknown) => {
        assert.ok(err instanceof SafeAppError);
        assert.equal(err.correlationId, 'req_html_502_id');
        assert.equal(err.userMessage, 'Could not inspect this link.');
        assert.equal(err.retryable, true);
        return true;
      }
    );

    // 3. Network failure becomes retryable SafeAppError
    globalThis.fetch = (async () => {
      throw new Error('TypeError: Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => extractUrlMetadata('https://example.com/item'),
      (err: unknown) => {
        assert.ok(err instanceof SafeAppError);
        assert.equal(err.category, 'network');
        assert.equal(err.retryable, true);
        return true;
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. uploadMediaFile validates size limit and unauthenticated state safely
  const oversized = { size: 11 * 1024 * 1024, name: 'big.png', type: 'image/png' } as File;
  await assert.rejects(
    () => uploadMediaFile(oversized),
    (err: unknown) => {
      assert.ok(err instanceof SafeAppError);
      assert.equal(err.category, 'upload');
      assert.equal(err.code, 'invalid_file_size');
      return true;
    }
  );

  const validTiny = { size: 128, name: 'tiny.png', type: 'image/png' } as File;
  await assert.rejects(
    () => uploadMediaFile(validTiny),
    (err: unknown) => {
      assert.ok(err instanceof SafeAppError);
      assert.equal(err.category, 'auth');
      assert.equal(err.code, 'auth_required');
      return true;
    }
  );
});

test('regression: Auth error mappings and Demo workspace seed remain intact', () => {
  assert.equal(
    getSafeAuthUserMessage({ code: 'auth/email-already-in-use' }),
    'An account with this email already exists.'
  );
  assert.equal(
    getSafeAuthUserMessage({ code: 'auth/popup-closed-by-user' }),
    'Sign-in popup was closed.'
  );
  assert.equal(
    getSafeAuthUserMessage({ code: 'auth/too-many-requests' }),
    'Too many attempts. Please wait a moment and try again.'
  );
  assert.equal(
    getSafeAuthUserMessage({ code: 'auth/network-request-failed' }),
    'Network connection error. Please check your connection and try again.'
  );

  const demo = createInitialDemoState();
  assert.ok(demo.memberships.length > 0);
  assert.ok(Object.keys(demo.spaces).length > 0);
});
