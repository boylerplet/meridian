import { SetMetadata } from '@nestjs/common';

import { IS_PUBLIC_KEY } from './auth.constants';

// Escape hatch for the global JwtAuthGuard/TenancyGuard pair — mirrors
// internal-portal's "every route except health/auth/registry" carve-out,
// done via route metadata instead of route-grouping since Nest's guards
// are global here.
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
