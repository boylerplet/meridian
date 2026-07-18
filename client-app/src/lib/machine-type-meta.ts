// batch vs continuous-monitoring isn't a DB column — it's a frontend-only
// concept (frontend-requirements.md's device taxonomy table) that decides
// Process Runs vs Maintenance Windows. Gas Detection (continuous) isn't in
// mock-data-generator yet, so there's nothing to add here for it either.
export const MACHINE_TYPE_CATEGORY: Record<string, 'batch' | 'continuous'> = {
  tea_withering: 'batch',
  blast_furnace: 'batch',
}

export function isBatchOriented(machineTypeKey: string): boolean {
  return MACHINE_TYPE_CATEGORY[machineTypeKey] === 'batch'
}
