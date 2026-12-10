// Token transparency (Miggy 2026-12-10): "Every mod that uses the API should be transparent about its token cost...
// a note, not exactly a warning, saying that it uses tokens" and "shows the actual token usage after it runs".
// Every mod that calls the model reports what the call spent, in one plain line.

export type Usage = {
  input_tokens?: number | null
  output_tokens?: number | null
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}

const n = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** Every token the call used: input, output, and cache reads and writes. */
export function tokensOf(u: Usage | null | undefined): number {
  return u ? n(u.input_tokens) + n(u.output_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens) : 0
}

/** "haiku" → "Haiku"; a full id like "claude-sonnet-4-5" → "Sonnet". */
export function modelName(id: string): string {
  const m = /(haiku|sonnet|opus|fable)/i.exec(id)
  const w = m ? m[1]! : id
  return w ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : 'the model'
}

/** "Polish used 412 tokens (Haiku)." — '' when nothing was spent. */
export function spentLine(what: string, tokens: number, models: string[]): string {
  if (tokens <= 0) return ''
  const names = [...new Set(models.map(modelName))].join(' + ')
  return `${what} used ${tokens.toLocaleString('en-US')} tokens${names ? ` (${names})` : ''}.`
}
