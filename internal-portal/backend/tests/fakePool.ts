/** In-memory stand-in for a `pg` Pool — returns canned rows per call, in order, and records what was queried. */
export class FakePool {
  calls: { text: string; values?: unknown[] }[] = [];
  private responses: unknown[][];
  private errors: (Error & { code?: string })[];
  private i = 0;

  constructor(responses: unknown[][] = [], errors: (Error & { code?: string })[] = []) {
    this.responses = responses;
    this.errors = errors;
  }

  async query(text: string, values?: unknown[]) {
    this.calls.push({ text, values });
    const err = this.errors[this.i];
    const rows = this.responses[this.i] ?? [];
    this.i++;
    if (err) throw err;
    return { rows, rowCount: rows.length };
  }
}

export function pgError(code: string): Error & { code: string } {
  const e = new Error(`pg error ${code}`) as Error & { code: string };
  e.code = code;
  return e;
}
