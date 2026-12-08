import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { ApiError } from '../utils/ApiError.js';

export async function optionalAuth(req, res, next) {
  const header = req.get('authorization');
  if (!header) return next();
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new ApiError(401, 'Use a valid Bearer token.'));
  try {
    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).select('_id name email role');
    if (user) req.user = user;
    return next();
  } catch {
    return next(new ApiError(401, 'Invalid or expired access token.'));
  }
}

export async function requireAuth(req, res, next) {
  return optionalAuth(req, res, (error) => {
    if (error) return next(error);
    if (!req.user) return next(new ApiError(401, 'Authentication is required.'));
    return next();
  });
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication is required.'));
    if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to perform this action.'));
    return next();
  };
}
