import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

export function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let statusCode = error.statusCode ?? 500;
  let message = error.message ?? 'Internal server error.';
  let details = error.details;

  if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = 'Validation failed.';
    details = Object.values(error.errors).map((item) => item.message);
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = 'A supplied resource ID is invalid.';
  } else if (error?.code === 11000) {
    statusCode = 409;
    message = 'A record with that unique value already exists.';
  }

  if (statusCode >= 500) console.error(error);
  return res.status(statusCode).json({
    success: false,
    error: {
      message: statusCode >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error.' : message,
      ...(details ? { details } : {})
    }
  });
}
