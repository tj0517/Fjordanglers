/**
 * Whose move an inquiry waits for (FA-A.47). The AI says it with every summary (`details.whose_move`).
 * Summaries from before that hold only a next step in Polish: moveFromText() reads the clear cases out of
 * it and says null for the rest. Pure.
 */

export const MOVES = ['us', 'client', 'guide', 'nobody'] as const
export type Move = typeof MOVES[number]

export const isMove = (value: unknown): value is Move => MOVES.some(move => move === value)

const CLIENT = '(?<!\\p{L})klient(?:a|k\\p{L}*|em|owi|ce)?(?!\\p{L})'
const GUIDE = 'przewodni|outfitter'
const SEND = '(?<!\\p{L})(?:wysłać|przesłać|przekazać|podać|odpisać|odpowiedzieć|napisać)(?!\\p{L})'
const WAIT = '(?<!\\p{L})(?:po|za)?czeka(?:ć|j|my|jmy)(?!\\p{L})'

/** "Czekać na odpowiedź klienta…", "Poczekać, aż klientka…"; not "Czekać na przewodnika i wysłać klientowi cenę". */
const WAIT_FOR_CLIENT = new RegExp(`${WAIT}(?:(?!${GUIDE}|${SEND})[^.;])*?${CLIENT}`, 'iu')
/** "…zapytać klienta o daty i czekać na jego odpowiedź": "his" is the client's only when no guide is named. */
const WAIT_FOR_THEM = new RegExp(`${WAIT}[^.;]*?(?:jego|jej|ich) (?:odpowied|decyzj)`, 'iu')
/** "Klient ma podać datę…", "Klientka powinna odpowiedzieć…" */
const CLIENT_HAS_TO = /^\s*klient(?:ka)?\s+(?:ma|musi|powin\p{L}+)(?!\p{L})/iu
/** "…wysłać klientowi cenę", "…odpisać klientce", "jak obiecaliśmy" */
const WE_OWE = new RegExp(`${SEND}[^.;]*?${CLIENT}|(?<!\\p{L})obieca\\p{L}+`, 'iu')
const NAMES_GUIDE = new RegExp(GUIDE, 'iu')

/** True for a next step that only says to wait for the client. */
export const isWaitingText = (nextStep: string) =>
  WAIT_FOR_CLIENT.test(nextStep) || CLIENT_HAS_TO.test(nextStep) || (WAIT_FOR_THEM.test(nextStep) && !NAMES_GUIDE.test(nextStep))

/** The move a Polish next step tells of; null when it is not clear. Waiting goes first: what follows it is for later. */
export function moveFromText(nextStep: string | null): Move | null {
  if (nextStep == null) return null
  if (isWaitingText(nextStep)) return 'client'
  return WE_OWE.test(nextStep) ? 'us' : null
}
