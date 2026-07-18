import { SetMetadata } from '@nestjs/common';

import type { UserRole } from './types';

export const ROLES_KEY = 'roles';

// Pure role gate — independent of TenancyGuard's resource-scope check. Used
// for routes with no single scoped resource (e.g. `GET /tenants`, the
// cross-tenant list only platform_admin can see).
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
