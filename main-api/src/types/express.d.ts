import type { AuthenticatedUser, ResourceScopeChain } from '../auth/types';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      resourceScope?: ResourceScopeChain;
    }
  }
}
