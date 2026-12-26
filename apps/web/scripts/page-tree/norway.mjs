/** FA-7.25 — `/norway/trips` and its five trip pages (hidden). Rules and blocks: nordic-parts.mjs. */
import { booking, card, choose, faq, form, hubPage, month, more, notSure, people, photo, priceBox, species, suggestion, trip, tripPage, when } from './nordic-parts.mjs'
import { stableId } from './sql.mjs'

const GUIDE = {
  inge: { guide_id: '6c60e7d3-312e-4a8c-8f28-72da25603ae1' },
  toni: { guide_id: '5a1ae028-e348-49e4-b23d-5bf873c6423b' },
  marcin: { guide_id: '3af2c7a2-9d2a-4d4c-b8c9-90db93e7f70f', name: 'Marcin' },
  oystein: { guide_id: '64802cf6-db00-4712-878e-19c7250511eb' },
}
const MISTRA = 'experience/2667feb0-8bd5-43b6-8722-087aea4395fe'
const ALTA = 'experience/365e7a7a-e47f-4699-a157-958efc1696cc'
const KRISTIANSAND = 'experience/5b2f8be7-f3a4-4ade-b275-19fd9a40ed8e'
const EGERSUND = 'experience/45afe744-a2ca-4111-a6c3-7803a5f85456'
const cal = file => `norway/_calendar/${file}`

const NORWAY = stableId('calendar norway')
const NORWAY_SEA = stableId('calendar norway sea')
const MISTRA_SEASON = stableId('calendar norway mistra')
const NORWAY_PIKE = stableId('calendar norway pike')
const NORWAY_MULTI = stableId('calendar norway multi')
/** The calendar the public Alta page shows today. */
const ALTA_SEASON = 'd2f84a68-a30f-4b2e-9aa2-060cb7fd1c2f'

export const calendars = [
  {
    id: NORWAY, hub_slug: 'norway', name: 'Norway — all trips', is_default: false,
    months: [
      month(1, 'Cold-night shore fishing around Egersund: whiting, haddock and dogfish, plus sea trout.'),
      month(2, 'Cold-night shore fishing around Egersund: whiting, haddock and dogfish, plus sea trout.'),
      month(3, 'Ice fishing for brown trout and Arctic char starts around Alta.'),
      month(4, 'Ice fishing continues around Alta. The season near Kristiansand opens.'),
      month(5, 'Big trout start to run into the Mistra in late May. Sea trout on the coast around Alta.'),
      month(6, 'The trout run on the Mistra. Trout and char in the lakes around Alta.'),
      month(7, 'Salmon on the rivers of Finnmark. Mackerel peaks near Kristiansand.'),
      month(8, 'Salmon fishing continues in Finnmark. Last month on the Mistra.'),
      month(9, 'Trout and char in the lakes around Alta. Sea bass joins the list in Egersund.'),
      month(10, 'Trout and char around Alta before winter. Night fishing starts in Egersund.'),
      month(11, 'Sea trout from the shore in Egersund. Last month near Kristiansand.'),
      month(12, 'Cold-night shore fishing around Egersund. Pollack and sea bass are still possible.'),
    ],
    species: [
      species('Brown trout', cal('9a547723-428e-4161-879e-8a7da1719aa4.jpg'), [3, 4, 5, 6, 9], [7, 8, 10]),
      species('Sea trout', cal('f04ea53b-0630-4b02-a436-73ba1d8ad435.jpg'), [5], [1, 2, 3, 4, 6, 11, 12]),
      species('Arctic char', cal('2de0971e-c3a8-4038-940e-8c8750142b2f.png'), [3, 4, 6, 9], [5, 8, 10]),
      species('Pike', cal('c8b9f781-7109-4e82-bdbf-512d351251fb.jpg'), [], [5, 6, 7, 8, 9, 10, 11]),
      species('Cod', cal('0af404a7-bfec-41cb-827c-eb2899fead3d.png'), [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Pollack', cal('8f258b05-fbdd-439f-963c-468f3509092b.png'), [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Mackerel', cal('848e8777-53af-4e26-8e07-faed47aa0dfe.png'), [7, 8], [5, 6, 9, 10, 11]),
      species('Sea bass', cal('97b8c808-93dc-46f7-97c8-71e25d2e9c44.jpg'), [], [10, 11, 12]),
    ],
  },
  {
    id: NORWAY_SEA, hub_slug: 'norway', name: 'Norway — sea fishing', is_default: false,
    months: [
      month(1, 'Cold nights from the shore in Egersund: whiting, haddock and dogfish, plus sea trout.'),
      month(2, 'Cold nights from the shore in Egersund: whiting, haddock and dogfish, plus sea trout.'),
      month(3, 'Turbot are in the shallows around Egersund. Sea trout fishing runs until April.'),
      month(4, 'Pollack, plaice and dab from the shore. The season near Kristiansand opens.'),
      month(5, 'Mackerel and garfish begin in Egersund. Garfish peaks on the fjords.'),
      month(6, 'Mackerel arrives on the fjords, and garfish is still at its peak.'),
      month(7, 'Mackerel peaks on the fjords. Pollack, mackerel and garfish from the shore on warm days.'),
      month(8, 'Mackerel peaks on the fjords. Pollack, mackerel and garfish from the shore on warm days.'),
      month(9, 'Sea bass, wrasse, turbot, plaice and dab join the list in Egersund.'),
      month(10, 'Night fishing for whiting, haddock and dogfish starts in Egersund.'),
      month(11, 'Sea trout from the shore starts again. Last month of the season near Kristiansand.'),
      month(12, 'Cold nights with bait on the bottom. Pollack and sea bass are still possible.'),
    ],
    species: [
      species('Cod', cal('0af404a7-bfec-41cb-827c-eb2899fead3d.png'), [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Pollack', cal('8f258b05-fbdd-439f-963c-468f3509092b.png'), [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Mackerel', cal('848e8777-53af-4e26-8e07-faed47aa0dfe.png'), [7, 8], [5, 6, 9, 10, 11]),
      species('Sea bass', cal('97b8c808-93dc-46f7-97c8-71e25d2e9c44.jpg'), [], [10, 11, 12]),
      species('Garfish', cal('1d916aea-2fad-4689-812b-72e1880ebb85.jpg'), [5, 6], [7, 8, 9, 10]),
      species('Sea trout', cal('55641c4b-3741-4818-bbc5-e35a13500ce8.png'), [], [1, 2, 3, 4, 11, 12]),
      species('Haddock', cal('7e8ef72c-58a1-4ad2-8706-ec4f1400c749.jpg'), [], [1, 2, 10, 11, 12]),
      species('Spiny dogfish', cal('b742c91a-0824-4c68-a888-cbf5e00665d9.jpg'), [], [1, 2, 10, 11, 12]),
    ],
  },
  {
    id: MISTRA_SEASON, hub_slug: 'norway', name: 'Norway — Mistra brown trout', is_default: false,
    months: [
      month(5, 'Big trout start to run up from Lake Storsjøen in late May. Early season is often the best time for large fish.'),
      month(6, 'The peak season continues. Cold water can make the feeding windows short.'),
      month(7, 'The river is still open for guided fishing. Water levels decide where the trout hold.'),
      month(8, 'The last month on the Mistra. Later summer can also give a good chance of a big trout.'),
    ],
    species: [species('Brown trout', cal('9a547723-428e-4161-879e-8a7da1719aa4.jpg'), [5, 6], [7, 8])],
  },
  {
    id: NORWAY_PIKE, hub_slug: 'norway', name: 'Norway — pike and perch', is_default: false,
    months: [
      month(5, 'The season for pike and perch opens on the lakes.'),
      month(6, 'Pike and perch on the lakes. One of the best months with Marcin.'),
      month(7, 'Pike and perch on the lakes. One of the best months with Marcin.'),
      month(8, 'Pike and perch on the lakes. One of the best months with Marcin.'),
      month(9, 'Pike and perch are still open on the lakes.'),
      month(10, 'Pike and perch are still open on the lakes.'),
      month(11, 'The last month for pike and perch.'),
    ],
    species: [species('Pike', cal('c8b9f781-7109-4e82-bdbf-512d351251fb.jpg'), [], [5, 6, 7, 8, 9, 10, 11])],
  },
  {
    id: NORWAY_MULTI, hub_slug: 'norway', name: 'Norway — multi-day trips', is_default: false,
    months: [
      month(3, 'Ice fishing for brown trout and Arctic char starts around Alta.'),
      month(4, 'Ice fishing continues around Alta. The wilderness trips near Kristiansand start.'),
      month(5, 'Pike and perch open on the lakes near Kristiansand, and garfish peak on the fjords.'),
      month(6, 'Mackerel arrives on the fjords near Kristiansand, and garfish are still at their peak.'),
      month(7, 'Mackerel peaks on the fjords near Kristiansand. Pike and perch on the lakes.'),
      month(8, 'Mackerel peaks on the fjords near Kristiansand. Pike and perch on the lakes.'),
      month(9, 'Pike and perch on the lakes near Kristiansand, cod and saithe on the fjords.'),
      month(10, 'Pike and perch on the lakes near Kristiansand, cod and saithe on the fjords.'),
      month(11, 'The last month of the season near Kristiansand.'),
    ],
    species: [
      species('Brown trout', cal('ddf61cec-b6fb-4bc0-96f3-c7b36511b693.png'), [3, 4], []),
      species('Arctic char', cal('2de0971e-c3a8-4038-940e-8c8750142b2f.png'), [3, 4], []),
      species('Pike', cal('c8b9f781-7109-4e82-bdbf-512d351251fb.jpg'), [], [5, 6, 7, 8, 9, 10, 11]),
      species('Cod', cal('0af404a7-bfec-41cb-827c-eb2899fead3d.png'), [], [4, 5, 6, 7, 8, 9, 10, 11]),
      species('Mackerel', cal('848e8777-53af-4e26-8e07-faed47aa0dfe.png'), [7, 8], [6, 9]),
    ],
  },
]

const CARDS = {
  mistra: card({
    title: 'Trophy Brown Trout on the Mistra', tags: ['May – Aug', 'Eastern Norway'], species: 'Brown trout',
    text: 'A 6-hour guided session for the big brown trout that run up from Lake Storsjøen. Fishing for quality, not numbers. Every level is welcome.',
    photo: photo(`${MISTRA}/7e634f3a-5661-4b10-99a9-59635fe450d7.png`, 'Brown trout fishing on the Mistra'),
    link_href: '/norway/mistra-brown-trout', cta_label: 'View trip',
  }),
  alta: card({
    title: 'Alta Day Trips', tags: ['Mar – Oct', 'Finnmark'], species: 'Salmon, sea trout, brown trout, Arctic char',
    text: 'Salmon rivers, the Arctic coast, mountain lakes and ice fishing around Alta. Your guide plans each day around the water, the tides and the season.',
    photo: photo(`${ALTA}/09259b0e-7d4b-4e57-b978-5f15df975828.png`, 'Sea trout fishing on the coast around Alta'),
    link_href: '/norway/alta-day-trips', cta_label: 'View trip',
  }),
  sea: card({
    title: 'Sea Fishing', tags: ['All year', 'Southern Norway'], species: 'Cod, pollack, mackerel, sea bass, garfish',
    text: 'Five hours from the shore in Egersund, or from a boat in the fjords near Kristiansand. All tackle is provided.',
    photo: photo(`${KRISTIANSAND}/5eea71eb-a864-4e8a-8b1c-988a154485c4.png`, 'Sea fishing in the fjords near Kristiansand'),
    link_href: '/norway/sea-fishing', cta_label: 'View trip',
  }),
  pike: card({
    title: 'Pike & Perch by Belly Boat', tags: ['May – Nov', 'Kristiansand'], species: 'Pike, perch',
    text: 'Up to four anglers on a lake together: two from a motorboat and two from belly boats at water level. For beginners and families too.',
    photo: photo(`${KRISTIANSAND}/ae46fea1-740f-4d6e-9c50-91043091baa8.png`, 'Belly boat fishing for pike and perch'),
    link_href: '/norway/pike-perch-belly-boat', cta_label: 'View trip',
  }),
  multi: card({
    title: 'Multi-Day Trips', tags: ['Kristiansand', 'Alta'], species: 'Pike, sea fish, trout, Arctic char',
    text: 'A wilderness trip that mixes sea and lake fishing with nights outdoors or in a cabin, or a five-day ice fishing camp.',
    photo: photo(`${KRISTIANSAND}/e55d39eb-1b50-4f4f-a236-8903572c43a9.png`, 'Multi-day wilderness expedition in Southern Norway'),
    link_href: '/norway/multi-day', cta_label: 'View trip',
  }),
}

export const pages = [
  hubPage('norway', {
    season_calendar_id: NORWAY,
    h1: 'Fishing in Norway with local guides',
    meta_title: 'Guided Fishing in Norway with Local Guides',
    meta_description: 'Trophy brown trout, salmon, sea trout, pike and sea fish, with independent guides who fish these waters.',
    hero_description: 'Brown trout on the Mistra, salmon and sea trout around Alta, sea fish from the shore or a boat, and pike from a belly boat, with independent local guides. Choose the trip that works for you.',
    hero_gallery: [
      photo(`${KRISTIANSAND}/bd1160e1-f89e-4ba0-8065-bd6337705139.jpg`, 'Fishing in Southern Norway'),
      photo(`${MISTRA}/8f6bcf57-6343-4a6f-a1a0-ef5ece45ccc9.png`, 'The Mistra River'),
      photo(`${ALTA}/c03dcfa9-6862-4666-af11-c8e87d608549.png`, 'Fishing around Alta in Finnmark'),
      photo(`${EGERSUND}/e53a497f-86f4-4060-bd7d-f4f62856942f.jpg`, 'Shore fishing in Egersund'),
      photo(`${KRISTIANSAND}/2db2cee4-f79b-4cda-89bb-84bf97278935.jpg`, 'Fishing near Kristiansand'),
    ],
    sources: ['/norway', '/experiences/brown-trout-fishing-mistra-norway-inge', '/experiences/fishing-alta-norway-toni', '/experiences/url-fishing-egersund-norway-oystein', '/experiences/fishing-kristiansand-norway-marcin'],
    sections: [
      choose('What are you looking for?', Object.values(CARDS)),
      suggestion,
      when(6),
      people(GUIDE.inge, GUIDE.toni, GUIDE.marcin, GUIDE.oystein),
      booking,
      // The public hub's own questions, less "How do I book": it promises two business days, and Booking answers it.
      faq([
        ['When is the fishing season in Norway?', 'It depends on the guide and the water. Inge Rønning guides the Mistra River from May to August, and the trout run is in May and June. Toni Corenius fishes Finnmark in May–June and September–October, best in May, June, September and October. Go Fishing Norway runs from April to November, best from June to August. Øystein Davidsen guides shore fishing around Egersund all year, best from May to September.'],
        ['Do I need a fishing licence in Norway?', "Not for sea fishing from the shore or a boat. Freshwater fishing needs a local fiskekort for the lake or river, sold online through Inatur and locally. Salmon and sea trout in rivers need the national fiskeravgift on top, a local fiskekort for the beat, and disinfected gear. Toni Corenius's offer lists the fishing licence where applicable; ask the other guides what their price covers."],
        ['What fish can I catch in Norway?', 'Brown trout on the Mistra. Salmon, sea trout, arctic char, grayling and cod in Finnmark. Pike, perch, cod, saithe and wolffish around Kristiansand. Pollock, sea bass, haddock, mackerel and sea trout around Egersund.'],
        ['Is fishing gear included?', 'On all four offers the guide provides it: rods, reels and lures with Go Fishing Norway, rods, reels and baits with Inge Rønning, all gear and tackle with Øystein Davidsen, and all fishing gear with Toni Corenius. Each offer page lists what else is included.'],
      ]),
      notSure,
      { type: 'blog_cards', background: 'cream', eyebrow: 'Read before you go', heading: 'From the journal', items: [{ post_id: 'c6d2f6f4-d328-4480-8d48-717d64ea7b7a' }] },
    ],
  }),
  tripPage('norway', 'sea-fishing', {
    season_calendar_id: NORWAY_SEA,
    h1: 'Guided Sea Fishing in Norway',
    meta_title: 'Guided Sea Fishing in Norway: Shore or Boat',
    meta_description: 'Five hours with a local guide: from the shore in Egersund or from a boat in the fjords near Kristiansand. All tackle provided.',
    hero_description: 'Five hours on the sea with an independent local guide: from the shore in Egersund, or from a boat in the open fjords near Kristiansand. All tackle is provided, and no experience is needed on the boat.',
    hero_gallery: [
      photo(`${KRISTIANSAND}/5eea71eb-a864-4e8a-8b1c-988a154485c4.png`, 'Sea fishing in the fjords near Kristiansand'),
      photo(`${EGERSUND}/4a6369ae-1f91-4c7d-a4cc-6e9a14a4e0eb.jpg`, 'Shore fishing in Egersund'),
      photo(`${EGERSUND}/588a204c-b752-4bfc-a657-78ef6d92e605.jpg`, 'Shore fishing in Egersund'),
      photo(`${KRISTIANSAND}/f24f7c00-d357-4470-8b21-e653082469da.jpg`, 'A catch from the fjords near Kristiansand'),
      photo(`${EGERSUND}/64063036-bee2-436d-9989-a9a3f09bc69d.jpg`, 'Shore fishing in Egersund'),
    ],
    sources: ['/experiences/url-fishing-egersund-norway-oystein', '/experiences/fishing-kristiansand-norway-marcin'],
    sections: [
      priceBox,
      trip(
        'There are two ways to fish the sea in Southern Norway, each with its own guide.',
        'In Egersund you fish on foot. Øystein guides five-hour trips from the shore, walking out with a rod in hand and a light backpack, and the spot is chosen by the weather on the day. Rods, reels and tackle are provided. You bring good clothes, sturdy footwear, water and perhaps something to eat.',
        'Near Kristiansand you fish from a boat. Marcin takes you out on the open fjords for five hours, and the trip can be extended by arrangement. He provides the tackle, the boat and the technical help, so no experience is needed.',
        'You can keep the catch. Øystein can cook it on the spot, and Marcin can grill it over an open fire on the shore.',
      ),
      choose('From the shore or from a boat?', [
        card({
          title: 'From the shore in Egersund', tags: ['All year', 'Egersund'], species: 'Pollack, sea bass, mackerel, garfish, sea trout',
          text: 'Five hours on foot along the coast, with lures, float, fly or bait on the bottom. On winter nights: whiting, haddock and even small sharks.',
          photo: photo(`${EGERSUND}/5cc01514-f922-4f8f-90a9-da90fb7e2e06.png`, 'Fly and lure fishing from the shore'), guide_id: GUIDE.oystein.guide_id,
        }),
        card({
          title: 'From a boat near Kristiansand', tags: ['Apr – Nov', 'Kristiansand'], species: 'Cod, saithe, pollack, mackerel, garfish',
          text: 'Five hours on a marine boat in the open fjords, longer by arrangement. Spinning, trolling and bottom fishing, with full technical support.',
          photo: photo(`${KRISTIANSAND}/0af404a7-bfec-41cb-827c-eb2899fead3d.png`, 'Cod from the fjords near Kristiansand'), guide_id: GUIDE.marcin.guide_id,
        }),
      ]),
      when(7),
      people(GUIDE.oystein, GUIDE.marcin),
      booking,
      faq([
        ['Do I need a fishing licence?', 'No. Sea fishing in Norway is free of charge.'],
        ['How long is a trip?', 'Five hours, both from the shore and on the fjord. The fjord trip can be extended by arrangement.'],
        ['Do I need my own gear?', 'No. All equipment is provided on both trips.'],
        ['Is it suitable for beginners and families?', 'The fjord trips suit all levels and are family-friendly, and the guide gives full technical support.'],
        ['Can fly anglers join?', 'Yes, in Egersund. Pollack, sea bass and mackerel are good fly targets.'],
        ['Is sea bass easy?', 'No. It is hard to catch and you could end up with none, but it is an exciting challenge.'],
        ['Can I eat what I catch?', 'Yes. In Egersund the guide can cook the catch on the spot, or you can take it home. Near Kristiansand the guide can grill it over an open fire on the shore.'],
        ['Where do the trips start?', 'In Egersund or around Kristiansand, with the meeting point confirmed after booking. For the Kristiansand trips, pickup from Sandefjord-Torp or Stavanger airport can be arranged at extra cost.'],
        ['Which languages do the guides speak?', 'Øystein speaks English and Norwegian. Marcin speaks English, Polish and Norwegian.'],
      ]),
      form(['From the shore in Egersund', 'From a boat near Kristiansand']),
      more('Norway', [CARDS.pike, CARDS.mistra, CARDS.alta]),
    ],
  }),
  tripPage('norway', 'mistra-brown-trout', {
    season_calendar_id: MISTRA_SEASON,
    h1: 'Trophy Brown Trout on the Mistra',
    meta_title: 'Trophy Brown Trout Fishing on the Mistra, Norway',
    meta_description: 'A 6-hour guided session for big lake-run brown trout on the Mistra River in eastern Norway. All gear provided, every level welcome.',
    hero_description: 'A guided session for trophy brown trout on the Mistra River in Rendalen, eastern Norway, with Inge, a local guide who has fished these pools for years. All gear is provided, and every level is welcome.',
    hero_gallery: [
      photo(`${MISTRA}/7e634f3a-5661-4b10-99a9-59635fe450d7.png`, 'Brown trout fishing on the Mistra'),
      photo(`${MISTRA}/8f6bcf57-6343-4a6f-a1a0-ef5ece45ccc9.png`, 'The Mistra River'),
      photo(`${MISTRA}/045f47a8-4378-4f05-b271-5428a84c3003.png`, 'Trout fishing on the Mistra River'),
      photo(`${MISTRA}/9a547723-428e-4161-879e-8a7da1719aa4.jpg`, 'Brown trout from the Mistra'),
    ],
    sources: ['/experiences/brown-trout-fishing-mistra-norway-inge'],
    sections: [
      priceBox,
      trip(
        'The Mistra is famous among Norwegian anglers for one thing: big brown trout that run up from Lake Storsjøen into the river. The largest ever documented weighed 9.8 kg. On this guided session Inge takes you to the pools and runs where these fish hold, and shows you how to read the river and when to change tactics.',
        'The main method is lure fishing with wobblers that imitate small fish, the way Inge has caught most of his biggest trout. Fly fishing with streamers is also possible. All gear is provided, so you only need to bring yourself and the right clothing. Beginners are welcome, as Inge chooses spots that are easy to reach.',
        'This is fishing for quality, not numbers. You may not catch many fish, but you have a real chance of the trout of a lifetime.',
      ),
      choose('One session, one big trout', [
        card({
          title: 'Guided trophy trout session', tags: ['May – Aug', '6 hours'], species: 'Brown trout',
          text: 'Six hours on the Mistra for big lake-run brown trout, mainly with wobblers and spinning gear, or with fly and streamers if you prefer. All fish are released.',
          photo: photo(`${MISTRA}/fb5b1a6f-03af-4a37-8ee0-9ead60a4f85a.png`, 'Guided trophy trout session on the Mistra'), guide_id: GUIDE.inge.guide_id,
        }),
      ]),
      when(6),
      people(GUIDE.inge),
      booking,
      faq([
        ['Can beginners fish for trophy trout with Inge?', 'Yes. All levels are welcome, and Inge chooses spots that are easy to reach for beginners. The effort is medium.'],
        ['What gear do I need?', 'None. All rods, lures and wobblers are provided.'],
        ['What methods are used?', 'Mainly wobbler fishing with spinning gear, which imitates small fish and suits big trout best. Fly fishing with streamers is also possible.'],
        ['How big are the trout in the Mistra?', 'Lake-run brown trout of several kilos are possible. Inge has caught fish of 5.4 kg in the Mistra, and the river record is 9.8 kg.'],
        ['Can I keep the fish?', 'No. All fish are released, so that the big trout can spawn again.'],
        ['Will I catch many fish?', 'Probably not. This is fishing for one big trout, not for numbers, and it takes patience.'],
        ['Where can I stay?', 'There is a hotel within walking distance of the river, camping and cabins at the north end of Lake Storsjøen, and a simple old cabin close to the river.'],
        ['What languages does Inge speak?', 'English and Norwegian.'],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates and the number of anglers.'],
      ]),
      form(['Guided trophy trout session']),
      more('Norway', [CARDS.alta, CARDS.pike, CARDS.sea]),
    ],
  }),
  tripPage('norway', 'alta-day-trips', {
    season_calendar_id: ALTA_SEASON,
    h1: 'Guided Fishing Day Trips in Alta',
    meta_title: 'Guided Fishing Day Trips in Alta, Norway',
    meta_description: 'Salmon rivers, sea trout on the Arctic coast, mountain lakes and ice fishing around Alta in Finnmark, with a local guide.',
    hero_description: 'Guided fishing around Alta in Finnmark: salmon in July and August, sea trout on the Arctic coast in spring, trout and char in the mountain lakes, and ice fishing in March and April. Fly fishing comes first, with spinning, kayak and sea fishing too, for every level.',
    hero_gallery: [
      photo(`${ALTA}/e9550626-75dd-40ea-a7c0-17e7dad315eb.png`, 'Fishing in Alta, Norway'),
      photo(`${ALTA}/c03dcfa9-6862-4666-af11-c8e87d608549.png`, 'Fishing around Alta in Finnmark'),
      photo(`${ALTA}/296e0195-87f7-4140-ad86-02a924f309eb.png`, 'Fishing around Alta in Finnmark'),
      photo(`${ALTA}/f27d8f2b-f77f-49e9-926b-80f321e36e4e.png`, 'Fishing around Alta in Finnmark'),
      photo(`${ALTA}/73108f1b-903e-4531-879c-b938d4849fd6.jpg`, 'Fishing around Alta in Finnmark'),
    ],
    sources: ['/experiences/fishing-alta-norway-toni'],
    sections: [
      priceBox,
      trip(
        'Your guide fishes from remote mountain lakes to the rivers and the Arctic coast around Alta. Each day is planned around the water, the tides and the season, so you fish where the fish are.',
        'Rods, flies and casting lessons are provided, including two-handed casting. Beginners and families are welcome, and you can book one day or several, in the long light days of the Arctic spring and summer.',
      ),
      choose('What kind of day?', [
        card({
          title: 'Atlantic salmon on the rivers', tags: ['Jul – Aug'], species: 'Atlantic salmon', guide_id: GUIDE.toni.guide_id,
          text: 'Fly fishing for salmon on Finnmark rivers in July and August, with help on two-handed casting if you want it. There are only a few guiding weeks each season, so book early.',
        }),
        card({
          title: 'Sea trout on the coast', tags: ['May – early Jun'], species: 'Sea trout', guide_id: GUIDE.toni.guide_id,
          text: 'Wild sea trout from the shoreline around Alta, with fly or small spoons and spinners. Best from May to early June.',
          photo: photo(`${ALTA}/09259b0e-7d4b-4e57-b978-5f15df975828.png`, 'Sea trout fishing on the coast around Alta'),
        }),
        card({
          title: 'Pink salmon summers', tags: ['Jun – Jul, odd years'], species: 'Pink salmon', guide_id: GUIDE.toni.guide_id,
          text: "In odd years (next: 2027), big runs of pink salmon reach the Finnmark coast in June and July. It's a short window and only where local rules allow, so plan early.",
        }),
        card({
          title: 'Brown trout and char in the mountain lakes', tags: ['May – Jun', 'Aug – Oct'], species: 'Brown trout, Arctic char', guide_id: GUIDE.toni.guide_id,
          text: 'Wild brown trout and Arctic char in remote mountain and tundra lakes, May to June and August to October. Some lakes are reached by electric mountain bike, for up to two anglers.',
          photo: photo(`${ALTA}/048006a3-ef54-4dd3-bb09-355180d55f65.png`, 'Brown trout and char in the mountain lakes'),
        }),
        card({
          title: 'Sea trout from a kayak', tags: ['May – early Jun'], species: 'Sea trout', guide_id: GUIDE.toni.guide_id,
          text: 'Sea trout from a fishing kayak along the Arctic coast, mainly May to early June, with a boat as the alternative.',
          photo: photo(`${ALTA}/6f5d1ea6-b64b-4ce4-b930-c24065b104c1.png`, 'Sea trout from a kayak'),
        }),
        card({
          title: 'Ice fishing on frozen lakes', tags: ['Mar – Apr'], species: 'Brown trout, Arctic char', guide_id: GUIDE.toni.guide_id,
          text: 'Trout and char through the ice in March and April. Choose a weekend for up to two anglers or a five-day camp for small groups, which can also be booked privately.',
          photo: photo(`${ALTA}/4ac565bf-0fa1-44a7-b167-be8eb43fdd16.png`, 'Ice fishing on frozen lakes'),
        }),
      ]),
      when(6),
      people(GUIDE.toni),
      booking,
      faq([
        ['Can beginners and children join?', 'Yes. Every level is welcome, and spinning is an easy start for kids.'],
        ['How many anglers can fish with one guide?', 'One or two. A bigger group gets a second guide.'],
        ['Do I need a fishing licence?', 'Licences are included on guided days. Sea fishing needs no licence in Norway.'],
        ['How big are the fish?', 'Sea trout, brown trout and Arctic char are usually 40 to 50 cm, and some are over 60 cm.'],
        ['Can I fish in the sea too?', 'Yes. Halibut, coalfish and mackerel are fished from May to September.'],
        ['Where can I stay?', 'You book your own accommodation in or around Alta, and your guide can help on request.'],
        ['How do I book?', "Send your dates, group size and the fish you want to catch, and you get your guide's offer. The deposit for the guided days is paid only after your guide confirms the dates, and the rest is paid directly to your guide."],
      ]),
      form(['Atlantic salmon', 'Sea trout on the coast', 'Pink salmon', 'Brown trout and char', 'Sea trout from a kayak', 'Ice fishing']),
      more('Norway', [CARDS.mistra, CARDS.sea, CARDS.multi]),
    ],
  }),
  tripPage('norway', 'pike-perch-belly-boat', {
    season_calendar_id: NORWAY_PIKE,
    h1: 'Pike & Perch Fishing by Belly Boat',
    meta_title: 'Belly Boat Fishing for Pike & Perch in Norway',
    meta_description: 'Pike and perch on clear lakes near Kristiansand in Southern Norway, from belly boats or a motorboat. For all levels and families.',
    hero_description: 'Pike and perch on clear lakes near Kristiansand in Southern Norway, from belly boats at water level or from a motorboat. Trips suit all levels, including families, and no experience is needed.',
    hero_gallery: [
      photo(`${KRISTIANSAND}/ae46fea1-740f-4d6e-9c50-91043091baa8.png`, 'Belly boat fishing for pike and perch'),
      photo(`${KRISTIANSAND}/c8b9f781-7109-4e82-bdbf-512d351251fb.jpg`, 'Pike from a lake in Southern Norway'),
      photo(`${KRISTIANSAND}/bd1160e1-f89e-4ba0-8065-bd6337705139.jpg`, 'Fishing in Southern Norway'),
      photo(`${KRISTIANSAND}/2db2cee4-f79b-4cda-89bb-84bf97278935.jpg`, 'Fishing near Kristiansand'),
    ],
    sources: ['/experiences/fishing-kristiansand-norway-marcin'],
    sections: [
      priceBox,
      trip(
        'Southern Norway is where fjords meet freshwater lakes, and pike thrive just minutes from the sea. Up to four anglers fish a lake together: two from a motorboat and two from belly boats at water level, a stealthy and very exciting way to approach pike and perch. Lakes around Kristiansand, Grimstad and Arendal are used.',
        'The focus is quiet, authentic time in nature rather than a busy charter. Trips suit solo anglers, friends and families with children, and no experience is needed: Marcin provides the tackle, the boats and the technical help.',
        'The catch can be kept and grilled over an open fire on the shore.',
      ),
      choose('Belly boat or motorboat?', [
        card({
          title: 'Belly boat', tags: ['May – Nov', 'Two anglers'], species: 'Pike, perch', guide_id: GUIDE.marcin.guide_id,
          text: 'You sit at water level, a stealthy and very exciting way to approach pike and perch. Two belly boats fish a lake together with the motorboat.',
          photo: photo(`${KRISTIANSAND}/ae46fea1-740f-4d6e-9c50-91043091baa8.png`, 'Belly boat fishing for pike and perch'),
        }),
        card({
          title: 'Motorboat', tags: ['May – Nov', 'Two anglers'], species: 'Pike, perch', guide_id: GUIDE.marcin.guide_id,
          text: 'Two anglers fish the same lake from the motorboat. The tackle, life jackets and safety gear are included.',
          photo: photo(`${KRISTIANSAND}/c8b9f781-7109-4e82-bdbf-512d351251fb.jpg`, 'Pike from a lake in Southern Norway'),
        }),
      ]),
      when(6),
      people(GUIDE.marcin),
      booking,
      faq([
        ['Do I need a fishing licence?', 'No licence is needed for the pre-selected lake spots.'],
        ['Is it suitable for beginners and families?', 'Yes. Trips are low effort, suit all levels and are family-friendly, and the guide gives full technical support.'],
        ['How many people can fish at once?', 'Up to four on the lake trips, two from the motorboat and two from belly boats.'],
        ['Which languages does the guide speak?', 'English, Polish and Norwegian.'],
        ['Can I keep my catch?', 'Yes. The guide can grill it over an open fire on the shore.'],
        ['Where do the trips start?', 'Around Kristiansand, with the meeting point confirmed after booking. Pickup from Sandefjord-Torp or Stavanger airport can be arranged at extra cost.'],
      ]),
      form(['Belly boat', 'Motorboat']),
      more('Norway', [CARDS.sea, CARDS.multi, CARDS.mistra]),
    ],
  }),
  tripPage('norway', 'multi-day', {
    multi: true, season_calendar_id: NORWAY_MULTI,
    h1: 'Multi-Day Fishing Trips in Norway',
    meta_title: 'Multi-Day Fishing Trips in Norway',
    meta_description: 'A made-to-measure wilderness trip near Kristiansand with sea and lake fishing, or a five-day ice fishing camp around Alta.',
    hero_description: 'Several days with one local guide: a made-to-measure wilderness trip near Kristiansand that mixes sea and lake fishing, or a five-day ice fishing camp around Alta.',
    hero_gallery: [
      photo(`${KRISTIANSAND}/e55d39eb-1b50-4f4f-a236-8903572c43a9.png`, 'Multi-day wilderness expedition in Southern Norway'),
      photo(`${ALTA}/4ac565bf-0fa1-44a7-b167-be8eb43fdd16.png`, 'Ice fishing on frozen lakes around Alta'),
      photo(`${KRISTIANSAND}/bd1160e1-f89e-4ba0-8065-bd6337705139.jpg`, 'Fishing in Southern Norway'),
      photo(`${KRISTIANSAND}/f24f7c00-d357-4470-8b21-e653082469da.jpg`, 'A catch from the fjords near Kristiansand'),
    ],
    sources: ['/experiences/fishing-kristiansand-norway-marcin', '/experiences/fishing-alta-norway-toni'],
    sections: [
      priceBox,
      trip(
        'Near Kristiansand, Marcin builds a made-to-measure itinerary that mixes sea and lake fishing with tent camping or cabins and outdoor cooking of the fresh catch. He handles the logistics, from the accommodation to cleaning and packing the catch to take home. Sightseeing to Norwegian landmarks such as Preikestolen is an optional extra.',
        'Around Alta, Toni runs a five-day ice fishing camp for small groups in March and April, for trout and char through the ice. It can also be booked privately.',
      ),
      choose('Wilderness trip or ice fishing camp?', [
        card({
          title: 'Multi-day wilderness expedition', tags: ['Apr – Nov', 'Kristiansand'], species: 'Pike, perch, cod, saithe', guide_id: GUIDE.marcin.guide_id,
          text: 'Sea and lake fishing with nights in a tent, a cabin or a hotel, and the fresh catch cooked outdoors. Basic camping equipment and all fishing tackle are included.',
          photo: photo(`${KRISTIANSAND}/e55d39eb-1b50-4f4f-a236-8903572c43a9.png`, 'Multi-day wilderness expedition in Southern Norway'),
        }),
        card({
          title: 'Five-day ice fishing camp', tags: ['Mar – Apr', 'Alta'], species: 'Brown trout, Arctic char', guide_id: GUIDE.toni.guide_id,
          text: 'Trout and char through the ice in March and April. A five-day camp for small groups, which can also be booked privately.',
          photo: photo(`${ALTA}/4ac565bf-0fa1-44a7-b167-be8eb43fdd16.png`, 'Ice fishing on frozen lakes around Alta'),
        }),
      ]),
      when(6),
      people(GUIDE.marcin, GUIDE.toni),
      booking,
      faq([
        ['Where can I stay on the trip near Kristiansand?', 'In a tent in the wilderness, in a Norwegian cabin or rental house, or in a hotel.'],
        ['Can I keep my catch?', 'Yes, near Kristiansand. On multi-day trips the guide cleans and packs the fish for you.'],
        ['Is it suitable for beginners and families?', 'Yes. Both guides welcome every level and families.'],
        ['Do I need a fishing licence?', 'Around Alta licences are included on guided days. Near Kristiansand no licence is needed for the sea or for the pre-selected lake spots.'],
        ['Where do the trips near Kristiansand start?', 'Around Kristiansand, with the meeting point confirmed after booking. Pickup from Sandefjord-Torp or Stavanger airport can be arranged at extra cost.'],
        ['Which languages do the guides speak?', 'Marcin speaks English, Polish and Norwegian. Toni speaks English and Finnish.'],
      ]),
      form(['Wilderness expedition', 'Five-day ice fishing camp']),
      more('Norway', [CARDS.alta, CARDS.sea, CARDS.pike]),
    ],
  }),
]
