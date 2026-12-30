import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorResponse } from '@sliqdesk/shared';
import { AppError, NotFoundError } from '../../domain/errors.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError('Route not found'));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    const payload: ApiErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  // Invalid JSON body from express.json()
  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    const payload: ApiErrorResponse = {
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON',
      },
    };
    res.status(400).json(payload);
    return;
  }

  console.error('[error]', err);
  const payload: ApiErrorResponse = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  };
  res.status(500).json(payload);
};
