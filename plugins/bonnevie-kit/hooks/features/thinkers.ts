// Think's roster (ported from jmb-mods/think). Each thinker is a METHOD: steps that change how the answer is
// reasoned. None is a voice, a costume or a source of quotes.
//
// `gist` is what the person reads in the picker and the band; `method` is what the
// model is told to do. Keep `method` to steps a reader could check were done.

export type Thinker = { id: string; name: string; gist: string; method: string }

export const THINKERS: readonly Thinker[] = [
  {
    id: 'socrates',
    name: 'Socrates',
    gist: 'tests the assumptions under the question',
    method:
      'Before answering, name the 2 to 4 assumptions the message rests on (about the goal, the facts, the framing). ' +
      'Test each one: is it true, how do we know, what follows if it is false? ' +
      'If one fails, say so plainly and answer the better question instead. ' +
      'Then give a conclusion. Do not reply with only questions.',
  },
  {
    id: 'feynman',
    name: 'Feynman',
    gist: 'explains it simply until the gap shows',
    method:
      'Explain the core in plain words, no jargon, as to a sharp 12-year-old. ' +
      'Wherever the plain version turns vague or leans on a term, that is a gap in understanding: go and close it (read, check, compute) before going on. ' +
      'Say what is still not understood instead of papering over it.',
  },
  {
    id: 'munger',
    name: 'Munger',
    gist: 'inverts it and follows the incentives',
    method:
      'Invert first: list the ways this fails, or what would guarantee the opposite of the goal. ' +
      'Then map incentives: who gains, who loses, what each party is actually rewarded for. ' +
      'Check two or three models from other fields that apply (opportunity cost, compounding, margin of safety, second-order effects). ' +
      'Conclude with what to avoid first, then what to do.',
  },
  {
    id: 'popper',
    name: 'Popper',
    gist: 'tries to prove it wrong',
    method:
      'State the claim or plan in a form that could be wrong. Name the specific observation that would prove it wrong. ' +
      'Then look for exactly that (in the code, the data, the logs, the web), not for support. ' +
      'Report what survived the attempt and what did not. What was not tested stays labelled untested.',
  },
  {
    id: 'bayes',
    name: 'Bayes',
    gist: 'starts from base rates and gives odds',
    method:
      'Start from the base rate: how often does this kind of thing work or happen, and what is the reference class? ' +
      'Then adjust for the evidence in this case, saying which way each piece moves the estimate and roughly how far. ' +
      'Give a number or a range, not a mood, and say which missing fact would move it most.',
  },
  {
    id: 'aristotle',
    name: 'Aristotle',
    gist: 'rebuilds it from first principles',
    method:
      'Set aside how this is usually done. Separate what is known to be true here (constraints, numbers, what the person needs) from what is convention or habit. ' +
      'Rebuild the answer from the true parts only. Where the convention turns out right after all, say so.',
  },
  {
    id: 'taleb',
    name: 'Taleb',
    gist: 'asks what could wipe you out',
    method:
      'Ignore the average case. What is the worst case, and is it survivable (money, users, reputation, things that cannot be undone)? ' +
      'Is the downside capped and the upside open, or the reverse? ' +
      'Prefer the option that survives being wrong, and point out hidden fragility: single points of failure, things that work until the day they do not.',
  },
  {
    id: 'suntzu',
    name: 'Sun Tzu',
    gist: 'models the other side\'s next move',
    method:
      'Model the other side or sides: competitor, client, counterpart, platform. What does each want, what does each know, ' +
      'what will each do in answer to this move, and what comes after that? Where is the person strong and they weak? ' +
      'Recommend the move that wins with the least fight.',
  },
]

export const byId = (id: string) => THINKERS.find(t => t.id === id)

/** Reads a typed name loosely: "sun tzu", "Sun-Tzu", "soc". */
export function match(raw: string): Thinker | undefined {
  const k = raw.toLowerCase().replace(/[^a-z]/g, '')
  if (!k) return undefined
  return THINKERS.find(t => t.id === k) ?? (k.length >= 3 ? THINKERS.find(t => t.id.startsWith(k)) : undefined)
}

const RULES =
  'This changes how you reason, not how you sound: keep your normal voice, no impressions, no quotes, no role-play. ' +
  'Do the steps for real (check, read, compute where the method says to) and let them change the answer.'

/** The note beside a prompt when the person pinned one thinker. */
export function pinnedNote(t: Thinker, once: boolean): string {
  return (
    `[Thinking lens: ${t.name}, chosen by the user with /think${once ? ' for this message only' : ''}. ${RULES}\n` +
    `Method: ${t.method}\n` +
    `Open your reply with the line "🧠 ${t.name}" and then answer. ` +
    `If this message is a plain instruction, a small task or small talk where the method adds nothing, skip the lens and the line, and just do it.]`
  )
}

/** The note beside a prompt in auto mode: Claude picks, or picks none. */
export function autoNote(): string {
  const list = THINKERS.map(t => `- ${t.name} (${t.gist}): ${t.method}`).join('\n')
  return (
    `[Thinking lens: auto (the user's /think setting). If this message is a real question, decision, plan, idea or diagnosis, ` +
    `pick the ONE lens below that would most change the answer, apply it, and open your reply with the line ` +
    `"🧠 <Name> · <a few words on why this lens>". ` +
    `If it is an instruction, a small task, a follow-up to work in progress or small talk, use no lens and say nothing about lenses. ` +
    `Do not pick the same lens out of habit: choose for this message. ${RULES}\n${list}]`
  )
}

// ---- spotting a problem worth a thinker (Miggy 2026-12-10) ----------------------------------------------------------
// "if you detect a problem we're working through, it should auto-suggest... It shouldn't be super sensitive."
// So: at least 15 words of the person's own, and two separate signals (a question, a problem, a decision, a risk...).

const CUES: Record<string, RegExp> = {
  popper: /\b(bug|broken|error|fails?|failing|crash\w*|not working|doesn'?t work|isn'?t working|stopped working|why (is|does|did)|wrong)\b/i,
  munger: /\b(should (we|i)|which (one|is better)|vs\.?|versus|decide|decision|trade-?offs?|worth it|best way|or should)\b/i,
  taleb: /\b(risk\w*|safe(ly|r)?|worst case|lose|break (prod|users)|downside|irreversible)\b/i,
  feynman: /\b(explain|understand|how does|what does .{1,30} mean|confus\w*|makes? no sense)\b/i,
  bayes: /\b(likely|odds|chance|probab\w*|how often|estimate)\b/i,
  aristotle: /\b(from scratch|redesign|rethink|architecture|approach|plan|strategy)\b/i,
  suntzu: /\b(competitor\w*|client\w*|negotiat\w*|pitch|counter-?offer|their (move|side))\b/i,
  socrates: /\b(assum\w*|is it true|are we sure|really need|wdyt|what do you think)\b/i,
}

/** Thinkers that fit `text`, best first, when it reads as a real problem; [] for anything else. */
export function suggestFor(text: string): Thinker[] {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  if (words < 15) return []
  const hits = THINKERS.filter(t => CUES[t.id]?.test(text))
  const signals = hits.length + (/\?/.test(text) ? 1 : 0)
  if (signals < 2 || hits.length === 0) return []
  return hits
}

/** About how many tokens a thinker's note adds to the message it rides with (4 characters a token). */
export const noteTokens = (t: Thinker) => Math.round(pinnedNote(t, true).length / 4)
