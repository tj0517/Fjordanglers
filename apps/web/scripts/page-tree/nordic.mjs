/**
 * FA-7.25 — the hidden Nordic pages. Every fact comes from a page visitors can open today; `sources`
 * names it. Nothing is taken from hidden copies, other database fields or general knowledge; what the
 * public pages leave open is left out here and listed in the task's report.
 */
import { SHARED } from './plan.mjs'
import { stableId } from './sql.mjs'

const GUIDE = {
  inge: '6c60e7d3-312e-4a8c-8f28-72da25603ae1',
  toni: '5a1ae028-e348-49e4-b23d-5bf873c6423b',
  marcin: '3af2c7a2-9d2a-4d4c-b8c9-90db93e7f70f',
  oystein: '64802cf6-db00-4712-878e-19c7250511eb',
}
const photo = (path, alt, focus = '50% 50%') => ({ path, alt, focus })
const MISTRA = 'experience/2667feb0-8bd5-43b6-8722-087aea4395fe'
const ALTA = 'experience/365e7a7a-e47f-4699-a157-958efc1696cc'
const KRISTIANSAND = 'experience/5b2f8be7-f3a4-4ade-b275-19fd9a40ed8e'
const EGERSUND = 'experience/45afe744-a2ca-4111-a6c3-7803a5f85456'

const card = c => ({ tags: [], text: null, photo: null, species: null, price_from_cents: null, currency: 'EUR', price_unit: null, guide_id: null, offer_id: null, link_href: '#zapytanie', cta_label: 'Check dates', photos: [], details: [], ask_label: null, ...c })
const ref = (type, background, id, items = []) => ({ type, background, shared_section_id: id, items })
const people = (...ids) => ref('guide_portraits', 'grain', SHARED.guides, ids.map(guide_id => ({ guide_id })))
const suggestion = ref('suggestion', 'grain', SHARED.suggestion)
const booking = ref('step_cards', 'cream', SHARED.booking)
const notSure = ref('cta_band', 'salmon_band', SHARED.notSure)
const faq = questions => ref('faq', 'grain', SHARED.faq, questions.map(([question, answer]) => ({ question, answer })))
const when = month => ({ type: 'where_when', background: 'cream', eyebrow: 'When to come', heading: 'When are you coming?', subtitle: 'Pick a month and see what is fishing well.', items: [{ info: [], initial_month: month }] })
const priceBox = { type: 'offer_summary', background: 'cream', items: [{ facts: [], price_from_cents: null, currency: 'EUR', price_unit: null, cta_note: null, footnote: null }] }
const form = options => ({ type: 'inquiry_form', background: 'grain', eyebrow: 'Next step', heading: 'Send your inquiry', subtitle: 'Two minutes, free, no obligation. We reply within 24 h.', items: options.map(label => ({ label, offer_id: null })) })

const month = (m, note) => ({ month: m, note, link_href: null, link_label: null })
const species = (name, path, best, good) => ({ name, photo: photo(`norway/_calendar/${path}`, name), best_months: best, good_months: good, notes: [] })

// ─── Norway ──────────────────────────────────────────────────────────────────

const NORWAY = stableId('calendar norway')
const NORWAY_SEA = stableId('calendar norway sea')

export const CALENDARS = [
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
      species('Brown trout', '9a547723-428e-4161-879e-8a7da1719aa4.jpg', [3, 4, 5, 6, 9], [7, 8, 10]),
      species('Sea trout', 'f04ea53b-0630-4b02-a436-73ba1d8ad435.jpg', [5], [1, 2, 3, 4, 6, 11, 12]),
      species('Arctic char', '2de0971e-c3a8-4038-940e-8c8750142b2f.png', [3, 4, 6, 9], [5, 8, 10]),
      species('Pike', 'c8b9f781-7109-4e82-bdbf-512d351251fb.jpg', [], [5, 6, 7, 8, 9, 10, 11]),
      species('Cod', '0af404a7-bfec-41cb-827c-eb2899fead3d.png', [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Pollack', '8f258b05-fbdd-439f-963c-468f3509092b.png', [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Mackerel', '848e8777-53af-4e26-8e07-faed47aa0dfe.png', [7, 8], [5, 6, 9, 10, 11]),
      species('Sea bass', '97b8c808-93dc-46f7-97c8-71e25d2e9c44.jpg', [], [10, 11, 12]),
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
      species('Cod', '0af404a7-bfec-41cb-827c-eb2899fead3d.png', [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Pollack', '8f258b05-fbdd-439f-963c-468f3509092b.png', [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Mackerel', '848e8777-53af-4e26-8e07-faed47aa0dfe.png', [7, 8], [5, 6, 9, 10, 11]),
      species('Sea bass', '97b8c808-93dc-46f7-97c8-71e25d2e9c44.jpg', [], [10, 11, 12]),
      species('Garfish', '1d916aea-2fad-4689-812b-72e1880ebb85.jpg', [5, 6], [7, 8, 9, 10]),
      species('Sea trout', '55641c4b-3741-4818-bbc5-e35a13500ce8.png', [], [1, 2, 3, 4, 11, 12]),
      species('Haddock', '7e8ef72c-58a1-4ad2-8706-ec4f1400c749.jpg', [], [1, 2, 10, 11, 12]),
      species('Spiny dogfish', 'b742c91a-0824-4c68-a888-cbf5e00665d9.jpg', [], [1, 2, 10, 11, 12]),
    ],
  },
]

const NORWAY_CARDS = {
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

export const NORDIC = [
  {
    hub_slug: 'norway', slug: 'trips', hero_style: 'full_bleed', back_href: null, show_on_trips_map: false,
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
      { type: 'trip_cards', background: 'cream', eyebrow: 'Choose your trip', heading: 'What are you looking for?', items: [NORWAY_CARDS.mistra, NORWAY_CARDS.alta, NORWAY_CARDS.sea, NORWAY_CARDS.pike, NORWAY_CARDS.multi] },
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
  },
  {
    hub_slug: 'norway', slug: 'sea-fishing', hero_style: 'gallery', back_href: '/norway/trips', show_on_trips_map: false,
    season_calendar_id: NORWAY_SEA, cta_label: 'Check availability', cta_href: '#zapytanie',
    h1: 'Guided Sea Fishing in Norway',
    meta_title: 'Guided Sea Fishing in Norway: Shore or Boat',
    meta_description: 'Five hours with a local guide: from the shore in Egersund or from a boat in the fjords near Kristiansand. All tackle provided.',
    hero_description: 'Five hours on the sea with an independent local guide: from the shore in Egersund, or from a boat in the open fjords near Kristiansand. All tackle is provided, and no experience is needed on the boat.',
    hero_gallery: [
      photo(`${KRISTIANSAND}/5eea71eb-a864-4e8a-8b1c-988a154485c4.png`, 'Sea fishing in the fjords near Kristiansand'),
      photo(`${EGERSUND}/4a6369ae-1f91-4c7d-a4cc-6e9a14a4e0eb.jpg`, 'Shore fishing in Egersund'),
      photo(`${EGERSUND}/588a204c-b752-4bfc-a657-78ef6d92e605.jpg`, 'Shore fishing in Egersund'),
      photo(`${KRISTIANSAND}/f24f7c00-d357-4470-8b21-e653082469da.jpg`, 'Saithe from the fjords near Kristiansand'),
      photo(`${EGERSUND}/64063036-bee2-436d-9989-a9a3f09bc69d.jpg`, 'Shore fishing in Egersund'),
    ],
    sources: ['/experiences/url-fishing-egersund-norway-oystein', '/experiences/fishing-kristiansand-norway-marcin'],
    sections: [
      priceBox,
      {
        type: 'rich_text', background: 'cream', eyebrow: 'The trip', heading: 'About this trip',
        body: [
          'There are two ways to fish the sea in Southern Norway, each with its own guide.',
          'In Egersund you fish on foot. Øystein guides five-hour trips from the shore, walking out with a rod in hand and a light backpack, and the spot is chosen by the weather on the day. Rods, reels and tackle are provided. You bring good clothes, sturdy footwear, water and perhaps something to eat.',
          'Near Kristiansand you fish from a boat. Marcin takes you out on the open fjords for five hours, and the trip can be extended by arrangement. He provides the tackle, the boat and the technical help, so no experience is needed.',
          'You can keep the catch. Øystein can cook it on the spot, and Marcin can grill it over an open fire on the shore.',
        ].join('\n\n'),
      },
      {
        type: 'trip_cards', background: 'cream', eyebrow: 'Choose your trip', heading: 'From the shore or from a boat?',
        items: [
          card({
            title: 'From the shore in Egersund', tags: ['All year', 'Egersund'], species: 'Pollack, sea bass, mackerel, garfish, sea trout',
            text: 'Five hours on foot along the coast, with lures, float, fly or bait on the bottom. On winter nights: whiting, haddock and even small sharks.',
            photo: photo(`${EGERSUND}/5cc01514-f922-4f8f-90a9-da90fb7e2e06.png`, 'Fly and lure fishing from the shore'), guide_id: GUIDE.oystein,
          }),
          card({
            title: 'From a boat near Kristiansand', tags: ['Apr – Nov', 'Kristiansand'], species: 'Cod, saithe, pollack, mackerel, garfish',
            text: 'Five hours on a marine boat in the open fjords, longer by arrangement. Spinning, trolling and bottom fishing, with full technical support.',
            photo: photo(`${KRISTIANSAND}/0af404a7-bfec-41cb-827c-eb2899fead3d.png`, 'Cod from the fjords near Kristiansand'), guide_id: GUIDE.marcin,
          }),
        ],
      },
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
      {
        type: 'trip_cards', background: 'cream', eyebrow: 'More ways to fish in Norway', heading: 'Not sure yet? Compare the other trips.',
        items: [NORWAY_CARDS.pike, NORWAY_CARDS.mistra, NORWAY_CARDS.alta],
      },
    ],
  },
]
