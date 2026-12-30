import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { BadRequestError } from '../../domain/errors.js';

type ValidationTarget = 'body' | 'query' | 'params';

export function validate<T extends ZodTypeAny>(
  schema: T,
  target: ValidationTarget = 'body',
): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      return next(
        new BadRequestError('Validation failed', result.error.flatten().fieldErrors),
      );
    }

    if (target === 'body') {
      req.body = result.data;
    } else if (target === 'query') {
      req.query = result.data;
    } else {
      req.params = result.data;
    }
    return next();
  };
}

export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
