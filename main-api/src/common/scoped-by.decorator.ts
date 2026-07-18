import { SetMetadata } from '@nestjs/common';

export const SCOPED_BY_KEY = 'scopedBy';

export type ScopeKind = 'tenant' | 'region' | 'site' | 'device' | 'process_run' | 'alarm';

export interface ScopedByMeta {
  kind: ScopeKind;
  param: string;
}

// Tells TenancyGuard which route param identifies the resource being
// accessed and what kind it is, so it can resolve that resource's
// tenant/region/site chain once and check it against the caller's grants —
// e.g. @ScopedBy('device', 'id') on a `GET /devices/:id` handler.
export const ScopedBy = (kind: ScopeKind, param = 'id') =>
  SetMetadata(SCOPED_BY_KEY, { kind, param } satisfies ScopedByMeta);
