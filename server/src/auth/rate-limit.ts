import { rateLimit } from "express-rate-limit";

interface LimiterOptions {
  windowMs: number;
  limit: number;
  message: string;
  /** Sign-in only: do not count successful attempts against the limit. */
  skipSuccessfulRequests?: boolean;
}

function createLimiter({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
}: LimiterOptions) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (_req, res) => {
      res.status(429).json({ error: message });
    },
  });
}

const MINUTE = 60 * 1000;

export const signInLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 5,
  message: "Too many sign-in attempts. Try again in a few minutes.",
  skipSuccessfulRequests: true,
});

export const signUpLimiter = createLimiter({
  windowMs: 60 * MINUTE,
  limit: 10,
  message: "Too many accounts created from this address. Try again later.",
});

export const googleStartLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 20,
  message: "Too many Google sign-in attempts. Try again in a few minutes.",
});

export const ticketLimiter = createLimiter({
  windowMs: MINUTE,
  limit: 60,
  message: "Too many game connections. Slow down and try again.",
});

export const friendRequestLimiter = createLimiter({
  windowMs: 60 * MINUTE,
  limit: 20,
  message: "Too many friend requests. Try again in a while.",
});
