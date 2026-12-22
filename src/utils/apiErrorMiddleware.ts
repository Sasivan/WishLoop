import express from 'express';
import { createCorrelationId, createSafeLogger, safeSerializeError, type SafeLogger } from './safeLogger.ts';

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export interface ApiErrorPayload {
  error: string;
  code: string;
  requestId: string;
}

export function getCorrelationId(res: express.Response): string {
  const existing = res.locals?.correlationId;
  if (typeof existing === 'string' && existing) return existing;
  const generated = createCorrelationId();
  if (res.locals) res.locals.correlationId = generated;
  return generated;
}

export function correlationIdMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const headerVal = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
  const id = SAFE_REQUEST_ID_RE.test(headerVal) ? headerVal : createCorrelationId();
  res.locals.correlationId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

export function sendApiError(
  res: express.Response,
  status: number,
  message: string,
  code: string
): void {
  const requestId = getCorrelationId(res);
  res.setHeader('Cache-Control', 'no-store');
  const payload: ApiErrorPayload = {
    error: message,
    code,
    requestId,
  };
  res.status(status).json(payload);
}

export function createApiNotFoundHandler(): express.RequestHandler {
  return (_req, res) => {
    sendApiError(res, 404, 'API route not found.', 'not_found');
  };
}

export function createFinalErrorHandler(options: {
  isProd?: boolean;
  logger?: SafeLogger;
} = {}): express.ErrorRequestHandler {
  const log = options.logger ?? createSafeLogger('api-error', { isProd: options.isProd });
  const isProd = options.isProd;

  return (err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    const requestId = getCorrelationId(res);
    const errObj = err as { type?: string; status?: number; code?: string } | null;

    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      log.warn('Request payload exceeded limit', {
        operation: 'http.error',
        correlationId: requestId,
        status: 413,
        errorCode: 'payload_too_large',
        method: req.method,
        route: req.path,
      });
      sendApiError(res, 413, 'Request payload is too large.', 'payload_too_large');
      return;
    }

    if (err instanceof SyntaxError && errObj?.status === 400) {
      log.warn('Malformed JSON request body', {
        operation: 'http.error',
        correlationId: requestId,
        status: 400,
        errorCode: 'invalid_json',
        method: req.method,
        route: req.path,
      });
      sendApiError(res, 400, 'Malformed JSON request body.', 'invalid_json');
      return;
    }

    // Never log request bodies, auth headers, or cookies; never return stacks or internal paths
    log.error('Unhandled API exception', {
      operation: 'http.error',
      correlationId: requestId,
      status: 500,
      errorCode: 'internal_error',
      method: req.method,
      route: req.path,
      error: safeSerializeError(err, { isProd }),
    });
    sendApiError(res, 500, 'An unexpected server error occurred.', 'internal_error');
  };
}
