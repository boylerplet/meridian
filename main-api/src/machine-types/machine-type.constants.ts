// Assembled via explicit imports + a useFactory array (see
// machine-type-registry.module.ts), not DiscoveryService metadata-scanning —
// for a handful of machine types, a forgotten import should be a visible
// compile/wiring gap, not a silent runtime no-op.
export const MACHINE_TYPE_EXTENSIONS = Symbol('MACHINE_TYPE_EXTENSIONS');
export const TEA_WITHERING_EXTENSION = Symbol('TEA_WITHERING_EXTENSION');
export const BLAST_FURNACE_EXTENSION = Symbol('BLAST_FURNACE_EXTENSION');
