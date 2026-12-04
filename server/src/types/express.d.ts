import type { AuthUser } from "../auth/types.js";

declare global {
  namespace Express {
    interface Request {
      /** Present when the session resolves to an existing user. */
      user?: AuthUser;
    }
  }
}

export {};
