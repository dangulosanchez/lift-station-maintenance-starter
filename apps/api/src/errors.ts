import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

export const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: { code: 'invalid_input', message: error.issues[0].message } });
    return;
  }
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    const tooLarge = error.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 400).json({
      error: { code: 'invalid_request', message: tooLarge ? 'Request is too large.' : 'Send valid JSON.' },
    });
    return;
  }
  if (error?.code === 11000) {
    res.status(409).json({ error: { code: 'conflict', message: 'That record already exists.' } });
    return;
  }
  console.error('Unexpected API error', error instanceof Error ? error.name : 'Unknown error');
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong. Try again.' } });
};
