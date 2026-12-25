/**
 * One long invented WhatsApp conversation on ten full screenshots (FA-A.37), for the live test of the
 * reading: about ten messages on each, and each repeats the last two of the one before it, as a person
 * who scrolls and takes screenshots does. Drawn by apps/admin/e2e/make-screens.mjs into long-01.jpg …
 * long-10.jpg. The local stand-in for the AI does not know these.
 */
type From = 'client' | 'us'
interface LongMessage { from: From; day: number; time: string; text: string }

export const LONG_CONTACT = { title: 'Erik Invented', sub: '+44 7700 900155' }
/** All in December 2026, dates without a year; the screenshots are taken on the 23rd. */
export const LONG_TAKEN_ON = '2026-12-23'

/** "c 18:02 text" or "u 18:02 text", under the day of December. */
const DAYS: [number, string][] = [
  [2, `
c 18:02 Hello, I got your number from a friend who fished in Iceland with you two years ago.
c 18:03 We are four and would like to try brown trout in early June.
u 18:20 Hi Erik, thanks for writing! June is a lovely time for that.
u 18:21 How many days do you have in mind?
c 18:34 Four days of fishing, maybe five if the price is not crazy.
u 18:40 Got it. Fly only, or do some of you spin?
c 18:41 Fly only
c 18:42 One of us is a beginner though. Is that a problem?
u 18:50 Not at all, the guide can spend the first morning on casting.
c 18:51 Perfect
u 18:55 Do you need rods and waders, or do you bring your own?
c 19:10 Three of us have everything. My brother needs waders, size 46, and boots.
u 19:12 Noted, that is easy.
c 19:13 Great, thank you!`],
  [3, `
u 09:15 Good morning Erik! I have a guide in mind who knows that river very well.
u 09:16 He has 6 to 10 June and 13 to 17 June open.
c 10:02 The first one is better for us.
c 10:03 Is there a place to stay nearby?
u 10:20 Yes, a small lodge ten minutes from the water. Two rooms with two beds.
c 10:22 That works. Does it have a kitchen?
u 10:25 It does, and dinner can be ordered the day before.
c 10:31 One of us does not eat fish, funny as it sounds.
u 10:32 Ha, noted!
c 10:33 [photo] This is the crew last summer
u 10:40 Nice fish! What fly was that?
c 10:44 A black woolly bugger, size 8. It always works for me.
u 10:45 It will work there too.
c 10:46 Ok`],
  [7, `
c 20:11 Hi again. We talked about it at dinner and have some questions.
c 20:12 What happens if the river is too high?
u 20:30 Then the guide moves you to one of two lakes. He decides in the morning.
c 20:31 And the licences?
u 20:33 They are in the price, for all five days.
c 20:35 What about flights, do you arrange them?
u 20:36 No, you book them yourselves. Fly to Reykjavik, and tell me the time you land.
c 20:38 There is one that lands at 15:40 on 5 June.
u 20:41 That is fine, it is about two hours by car from there.
c 20:42 Do we need a 4x4?
u 20:44 A normal car is enough in June. The guide drives you on the rough part.
c 20:45 Ok
c 20:46 And how cold is it?
u 20:50 Between 5 and 12 degrees. Take layers and a good rain jacket.`],
  [11, `
u 11:05 Hi Erik, the guide confirmed that he holds 6 to 10 June for you until the end of next week.
c 11:30 Very good news!
c 11:31 What would it cost for the four of us?
u 11:45 I am putting it together now, with the lodge and without.
c 11:46 Please also add the waders for my brother.
u 11:47 Already in.
u 16:10 With the lodge it is 5,400 euros for all four, without it 4,300.
c 16:32 Hmm, that is a bit more than we thought.
c 16:33 Can we do four days instead of five?
u 16:50 Sure. Four days with the lodge would be 4,500 euros.
c 16:52 That is better. Let me ask the others.
u 16:53 Take your time.
c 21:14 Two said yes, one is still thinking.
u 21:20 No rush, we have until Friday.`],
  [15, `
c 08:05 Good morning, all four are in!
u 08:30 Great! So 6 to 9 June, four days, with the lodge.
c 08:31 Yes
c 08:32 How do we pay?
u 08:45 A deposit now through a link, the rest straight to the guide on the first day.
c 08:47 Can the guide take cards?
u 08:55 Cash or bank transfer, he has no card reader.
c 08:56 Ok
c 08:58 My wife asks if she could join without fishing. Is there something to do around?
u 09:10 Of course. There are hot springs close by and a horse farm.
c 09:12 She will love the horses.
u 09:13 Then you would be five in the lodge, so one extra bed. I will check it.
c 09:14 Thank you!
u 12:40 The extra bed is no problem, 60 euros a night.`],
  [21, `
c 17:22 [voice message]
c 17:23 Sorry, I was driving. In short: we take it, with the extra bed.
u 17:40 Wonderful. Which name and address should be on the booking?
c 17:44 Erik Invented, 1 Example Street, Testville.
u 17:45 Thank you!
c 17:50 When do we get the link?
u 17:52 Tomorrow morning at the latest.
c 17:53 Perfect
c 17:59 One more thing, my brother asks if he can keep a fish for dinner.
u 18:05 On the lake yes, one a day. On the river everything goes back.
c 18:06 Fair enough.
u 18:07 The guide will show you how to release them well.`],
]

const LINE = /^([cu]) (\d\d:\d\d) (.+)$/
export const LONG_MESSAGES: LongMessage[] = DAYS.flatMap(([day, block]) => block.trim().split('\n').map(line => {
  const [, who, time, text] = LINE.exec(line) ?? []
  if (who == null) throw new Error(`not a message: ${line}`)
  return { from: who === 'c' ? 'client' as const : 'us' as const, day, time, text }
}))

const ON_EACH = 10
const REPEATED = 2
/** The messages of each of the ten screenshots. */
export const LONG_SCREENS: LongMessage[][] = Array.from({ length: 10 }, (_, i) =>
  LONG_MESSAGES.slice(i * (ON_EACH - REPEATED), i * (ON_EACH - REPEATED) + ON_EACH))
export const longName = (i: number) => `long-${String(i + 1).padStart(2, '0')}`
