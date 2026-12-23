/**
 * Conversations with guides, read for one location (FA-A.17): what each conversation has named up to and
 * including each message. The run checks the model's proposals with it, and the site tells the model with
 * it which messages may leave the name out. SERVER-ONLY; the caller has checked who is asking.
 */
import { ANY_GUIDE, readGuideMessages, readTalks, type TalkMessage } from '@fa/db/archive/guide-messages'
import { NOTHING_NAMED, bothNamed, isAboutLocation, namesFor, standsTwice, type LocationName, type Named } from '@fa/db/shared/locations/naming'
import { ownWords, writtenByGuides, type LocationMessage } from '../ai/read-location-facts'

export interface AboutLocation { location: LocationName; known: LocationName[] }

export interface ReadMessage {
  id:         string
  occurredAt: string
  /** A guide wrote it and it may hold a fact about the location. */
  worthReading: boolean
  /** Named in the conversation up to and including this message, by whoever wrote it. */
  soFar:      Named
}

/** A message names the location with its subject and its own words. Another one stands in the way in the mails quoted under it too. */
function namedIn(m: TalkMessage, read: (text: string) => Named): Named {
  const subject = m.subject ?? ''
  const own = read(`${subject}\n${ownWords(m)}`)
  return m.channel === 'email' ? { ...own, other: read(`${subject}\n${m.body}`).other } : own
}

/** Every message of these conversations. */
export async function readTalksAbout(conversationIds: string[], { location, known }: AboutLocation): Promise<ReadMessage[]> {
  const read = namesFor(location, known)
  const twice = standsTwice(location, known)
  const soFar = new Map<string, Named>()
  return (await readTalks(conversationIds)).map((m) => {
    const named = bothNamed(soFar.get(m.conversationId) ?? NOTHING_NAMED, namedIn(m, read))
    soFar.set(m.conversationId, named)
    const text = ownWords(m)
    return {
      id: m.id, occurredAt: m.occurredAt, soFar: named,
      worthReading: m.direction === 'inbound' && text.trim() !== '' && (read(text).own || isAboutLocation(NOTHING_NAMED, named, twice)),
    }
  })
}

/** What the model reads of these messages: only what guides wrote, marked where the conversation says which location it is about. */
export async function messagesForModel(messageIds: string[], about: AboutLocation): Promise<LocationMessage[]> {
  const messages = (await readGuideMessages(ANY_GUIDE, messageIds)).filter(m => m.direction === 'inbound')
  const talks = await readTalksAbout([...new Set(messages.map(m => m.conversationId))], about)
  const twice = standsTwice(about.location, about.known)
  const marked = new Set(talks.filter(m => isAboutLocation(NOTHING_NAMED, m.soFar, twice)).map(m => m.id))
  return writtenByGuides(messages).map(m => ({ ...m, conversation_is_about_it: marked.has(m.id) }))
}
