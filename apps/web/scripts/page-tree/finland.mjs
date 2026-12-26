/** FA-7.25 — `/finland/trips` and its four trip pages (hidden). Rules and blocks: nordic-parts.mjs. */
import { booking, card, choose, faq, form, hubPage, month, more, notSure, people, photo, priceBox, species, suggestion, trip, tripPage, when } from './nordic-parts.mjs'
import { stableId } from './sql.mjs'

/** Tomi has no public guide profile, so there is no card for him. */
const GUIDE = {
  janne: { guide_id: '30e804b6-368b-4dbc-947d-7eb3d4650a21', name: 'Janne' },
  ville: { guide_id: '58241085-3e41-4e55-a581-5f5cd57fc97d', name: 'Ville' },
}
const LAPLAND = 'experience/c430bb25-ae77-4b25-9b09-b73e7ea32a3d'
const GULF = 'experience/044d4b9d-7a7e-495f-9874-6e47249b94c1'
const SAIMAA = 'experience/739f21c0-de42-41a4-842b-d0398729a339'
const cal = file => `finland/_calendar/${file}`

const FINLAND = stableId('calendar finland')
const LAPLAND_DAY = stableId('calendar finland lapland day')
const LAPLAND_MULTI = stableId('calendar finland lapland multi')
const PREDATORS = stableId('calendar finland predators')
const SEA_TROUT_SEASON = stableId('calendar finland sea trout')

const SALMON = cal('a07b7765-8839-42dc-b2c3-9d04f1ab59aa.jpg')
const GRAYLING = cal('6c671298-2a2f-4978-a47a-863b5601a92b.png')
const BROWN = cal('1f7dca5d-e42d-43ed-8e6b-1c5d84eff981.jpg')
const KEMI_PIKE = cal('41bb17af-4860-4b3a-b056-16e004dca1b3.jpg')
const PIKE = cal('085631c5-4201-4c71-980b-c251bb47b984.jpg')
const ZANDER = cal('b6b0a910-e4cc-475f-a362-8997e9f9e4c3.jpg')
const PERCH = cal('2751a4e6-c144-4194-888c-c0d141e05ceb.jpg')
const SEA_TROUT = cal('3335fce9-4afe-4050-9ab2-ee8fc19ab28d.jpg')
const RAINBOW = cal('feef5b61-7401-4d89-99ca-210682094b01.jpg')
const WHITEFISH = cal('6329c093-f911-4ccc-af4f-f2e7be20358c.jpg')
const BURBOT = cal('d593d42d-35cd-4ca6-9983-ab4eb50462b8.jpg')

const ALL_YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

export const calendars = [
  {
    id: FINLAND, hub_slug: 'finland', name: 'Finland — all trips', is_default: false,
    months: [
      month(1, 'Ice fishing in Lapland and near Helsinki.'),
      month(2, 'Ice fishing in Lapland and near Helsinki.'),
      month(3, 'Spring sunshine on the ice is the most popular time in Lapland. Sea trout from ice-out in the Gulf of Finland.'),
      month(4, 'The last month on the ice in Lapland. Sea trout in the outer archipelago.'),
      month(5, 'Guided trips start on Lake Saimaa. Late May is a great time for river pike in Lapland.'),
      month(6, 'The salmon season opens on the Tornio on 8 June, and the best fishing at Pello is around midsummer.'),
      month(7, 'Salmon on the Tornio, and pike, perch and zander on Lake Saimaa and near Helsinki.'),
      month(8, 'The salmon season closes on 25 August. River pike pick up again on the Kemi as the water cools.'),
      month(9, 'Autumn pike on the Kemi. Sea trout return to the outer archipelago from mid-September.'),
      month(10, 'The best sea trout months begin. Grayling on the Ounas until 31 October.'),
      month(11, 'Sea trout in the Gulf of Finland, and the last month on Lake Saimaa.'),
      month(12, 'Sea trout until the ice comes. Ice fishing starts in Lapland once the ice is thick and safe.'),
    ],
    species: [
      species('Atlantic salmon', SALMON, [6], [7, 8]),
      species('Pike', PIKE, [], ALL_YEAR),
      species('Perch', PERCH, [], ALL_YEAR),
      species('Zander', ZANDER, [], ALL_YEAR),
      species('Sea trout', SEA_TROUT, [10, 11, 12], [1, 3, 4, 5, 6, 9]),
      species('Grayling', GRAYLING, [], [1, 2, 3, 5, 6, 7, 8, 9, 10]),
      species('Brown trout', BROWN, [], [5, 6, 7, 8, 9]),
      species('Burbot', BURBOT, [], [1, 2, 3, 12]),
    ],
  },
  {
    id: LAPLAND_DAY, hub_slug: 'finland', name: 'Finland — Lapland day trips', is_default: false,
    months: [
      month(1, 'Ice fishing, with a fire, hot drinks and the chance of northern lights.'),
      month(2, 'Ice fishing, with a fire, hot drinks and the chance of northern lights.'),
      month(3, 'Ice fishing in the spring sunshine, the most popular time on the ice.'),
      month(4, 'Ice fishing in the spring sunshine, the most popular time on the ice.'),
      month(5, 'Late May is a great time for river pike. Grayling are protected until 31 May, so they are released.'),
      month(6, 'The salmon season opens on the Tornio on 8 June, and the best fishing is around midsummer.'),
      month(7, 'Salmon on the Tornio. In the hottest weeks the fish get a rest.'),
      month(8, 'The salmon season closes on 25 August. The pike fishing picks up again as the water cools.'),
      month(9, 'A good time for big pike on the Kemi, and grayling on the Ounas. Trout in rivers and streams are released.'),
      month(10, 'Big pike on the Kemi, and grayling on the Ounas until 31 October.'),
      month(11, 'Ice fishing starts in late November, once the ice is thick and safe.'),
      month(12, 'Ice fishing, with a fire, hot drinks and the chance of northern lights.'),
    ],
    species: [
      species('Atlantic salmon', SALMON, [6], [7, 8]),
      species('Grayling', GRAYLING, [], [1, 2, 3, 5, 6, 7, 8, 9, 10]),
      species('Brown trout', BROWN, [], [5, 6, 7, 8, 9]),
      species('Pike', KEMI_PIKE, [], [5, 6, 7, 8, 9, 10]),
    ],
  },
  {
    id: LAPLAND_MULTI, hub_slug: 'finland', name: 'Finland — Lapland multi-day trips', is_default: false,
    months: [
      month(5, 'The Ounas island base opens on 15 May. Grayling are protected until 31 May, so they are released.'),
      month(6, 'The salmon season opens on the Tornio on 8 June, and the best fishing at the Pello base is around midsummer.'),
      month(7, 'Salmon on the Tornio, trout and grayling on the rivers. In the hottest weeks the fish get a rest.'),
      month(8, 'The salmon season closes on 25 August. Trout and grayling fishing is still at its best.'),
      month(9, 'Grayling on the Ounas, and a good time for big pike on the Kemi. Trout in rivers and streams are released.'),
      month(10, 'Grayling on the Ounas until the base closes on 31 October.'),
    ],
    species: [
      species('Atlantic salmon', SALMON, [6], [7, 8]),
      species('Grayling', GRAYLING, [], [5, 6, 7, 8, 9, 10]),
      species('Brown trout', BROWN, [], [5, 6, 7, 8, 9]),
      species('Pike', KEMI_PIKE, [], [5, 6, 7, 8, 9, 10]),
    ],
  },
  {
    id: PREDATORS, hub_slug: 'finland', name: 'Finland — pike, perch and zander', is_default: false,
    months: [
      month(1, 'Ice fishing for perch, zander and pike near Helsinki.'),
      month(2, 'Ice fishing for perch, zander and pike near Helsinki.'),
      month(3, 'Ice fishing for perch, zander and pike near Helsinki.'),
      month(4, 'Pike, zander and perch on the Gulf of Finland and the lakes near Helsinki.'),
      month(5, 'Guided trips start on Lake Saimaa. Pike, zander and perch near Helsinki.'),
      month(6, 'Pike, perch and zander on Lake Saimaa and near Helsinki.'),
      month(7, 'Pike, perch and zander on Lake Saimaa and near Helsinki.'),
      month(8, 'Pike, perch and zander on Lake Saimaa and near Helsinki.'),
      month(9, 'Perch are at their best in autumn near Helsinki, when large schools feed before winter.'),
      month(10, 'Perch are at their best in autumn near Helsinki. The last month for zander on Lake Saimaa.'),
      month(11, 'The late-autumn sea is one of the best times for a big pike. The last month on Lake Saimaa.'),
      month(12, 'Pike, zander and perch near Helsinki, from the ice in winter.'),
    ],
    species: [
      species('Pike', PIKE, [], ALL_YEAR),
      species('Perch', PERCH, [9, 10, 11], [1, 2, 3, 4, 5, 6, 7, 8, 12]),
      species('Zander', ZANDER, [], ALL_YEAR),
      species('Rainbow trout', RAINBOW, [], [1, 2, 3, 12]),
      species('Whitefish', WHITEFISH, [], [1, 2, 3, 12]),
      species('Burbot', BURBOT, [], [1, 2, 3, 12]),
    ],
  },
  {
    id: SEA_TROUT_SEASON, hub_slug: 'finland', name: 'Finland — sea trout', is_default: false,
    months: [
      month(1, 'In mild winters sea trout can be fished from the boat into January.'),
      month(3, 'Sea trout from ice-out in the outer archipelago.'),
      month(4, 'Spring sea trout in the outer archipelago.'),
      month(5, 'Spring sea trout in the outer archipelago.'),
      month(6, 'The last month of the spring season for sea trout.'),
      month(9, 'Sea trout fishing starts again in mid-September.'),
      month(10, 'The best months for sea trout begin.'),
      month(11, 'One of the best months for sea trout.'),
      month(12, 'One of the best months for sea trout, until the ice comes.'),
    ],
    species: [species('Sea trout', SEA_TROUT, [10, 11, 12], [1, 3, 4, 5, 6, 9])],
  },
]

const CARDS = {
  day: card({
    title: 'Lapland Day Trips', tags: ['Nov – Oct', 'Finnish Lapland'], species: 'Salmon, grayling, brown trout, pike',
    text: 'Salmon from a traditional riverboat on the Tornio, grayling and trout on the Ounas, big pike on the Kemi, or ice fishing from Rovaniemi.',
    photo: photo(`${LAPLAND}/567db375-03aa-4743-bc20-a7a66e3ea5bb.png`, 'Traditional salmon fishing from a riverboat'),
    link_href: '/finland/lapland-day-trips', cta_label: 'View trip',
  }),
  multi: card({
    title: 'Lapland Multi-Day Trips', tags: ['3 or 7 days', 'Finnish Lapland'], species: 'Salmon, trout, grayling, pike, perch',
    text: 'Three days at several spots, or a full week across the rivers of Finnish Lapland, with guiding, accommodation, meals and gear.',
    photo: photo(`${LAPLAND}/4dbef454-1f13-44a4-bb38-2844f0e1696d.png`, 'Multi-day fishing in Finnish Lapland'),
    link_href: '/finland/lapland-multi-day', cta_label: 'View trip',
  }),
  predators: card({
    title: 'Pike, Perch & Zander', tags: ['All year', 'Helsinki & Saimaa'], species: 'Pike, perch, zander',
    text: 'Boat fishing on the Gulf of Finland and the lakes near Helsinki, or on Lake Saimaa, with live sonar, and ice fishing in winter.',
    photo: photo(`${SAIMAA}/ffd15ef5-47f9-43ec-b63e-9cf0b5c8c351.jpg`, 'Fishing on Lake Saimaa'),
    link_href: '/finland/pike-perch-zander', cta_label: 'View trip',
  }),
  seaTrout: card({
    title: 'Sea Trout in the Gulf of Finland', tags: ['Mar – Jun', 'Sep – Dec'], species: 'Sea trout',
    text: 'Casting for a hard-fighting fish in the outer archipelago near Helsinki, from a fast boat built for casting. Best from October to December.',
    photo: photo(`${GULF}/57d4172c-f6f0-41f2-b97e-a12e1bdf7da8.jpg`, 'Sea trout casting in the outer archipelago'),
    link_href: '/finland/sea-trout-gulf-of-finland', cta_label: 'View trip',
  }),
}

export const pages = [
  hubPage('finland', {
    season_calendar_id: FINLAND,
    h1: 'Fishing in Finland with local guides',
    meta_title: 'Guided Fishing in Finland with Local Guides',
    meta_description: 'Salmon, grayling, sea trout, pike, perch and zander, with independent guides who fish these waters.',
    hero_description: 'Salmon and grayling in Finnish Lapland, pike, perch and zander near Helsinki and on Lake Saimaa, and sea trout in the Gulf of Finland, with independent local guides. Choose the trip that works for you.',
    hero_gallery: [
      photo(`${LAPLAND}/a07b7765-8839-42dc-b2c3-9d04f1ab59aa.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${SAIMAA}/ffd15ef5-47f9-43ec-b63e-9cf0b5c8c351.jpg`, 'Fishing on Lake Saimaa'),
      photo(`${GULF}/5740f384-e30b-4ed6-ba25-ddc69874e23b.png`, 'Fishing in the Gulf of Finland'),
      photo(`${LAPLAND}/b6453bb9-04d3-4981-b7ec-f30919fe3a92.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${SAIMAA}/662dbfc9-f5e5-439f-bcf3-0cfa643440df.jpg`, 'Fishing on Lake Saimaa'),
    ],
    sources: ['/finland', '/experiences/fishing-finnish-lapland-janne', '/experiences/southeast-fishing-finland', '/experiences/fishing-gulf-of-finland-tomi'],
    sections: [
      choose('What are you looking for?', Object.values(CARDS)),
      suggestion,
      when(6),
      people(GUIDE.ville, GUIDE.janne),
      booking,
      // The public hub's own questions, less "How do I book": it promises two business days, and Booking answers it.
      faq([
        ['When is the fishing season in Finland?', 'Lapland Fishing LTD fishes from May to October, with salmon best in June, July and August, and ice fishing in March and April. SouthEast Fishing Finland runs from May to November, best from May to October. The Helsinki offer is listed as open all year.'],
        ['What fish can I catch in Finland?', 'Atlantic salmon, grayling, arctic char, pike and whitefish around the River Kemi and in Lapland. Pike, perch and zander on Lake Saimaa. Pike, zander, perch, sea trout and burbot near Helsinki.'],
        ['Do I need a fishing permit in Finland?', 'Lapland Fishing LTD explains on its offer page that Finland has a national fishing permit and, on top of it, local permits for the water. Ask your guide which ones your trip needs.'],
        ['Is fishing gear included?', 'SouthEast Fishing Finland provides all gear and tackle for the day. The Helsinki offer includes all fishing gear, the guide boat and fuel, and thermal coveralls and boots if you ask in advance. Lapland Fishing LTD sells all-inclusive packages from half a day to seven days.'],
      ]),
      notSure,
    ],
  }),
  tripPage('finland', 'lapland-day-trips', {
    season_calendar_id: LAPLAND_DAY,
    h1: 'Guided Fishing Day Trips in Finnish Lapland',
    meta_title: 'Guided Fishing Day Trips in Finnish Lapland',
    meta_description: 'Salmon from a riverboat on the Tornio, grayling and trout on the Ounas, big pike on the Kemi, and ice fishing from Rovaniemi.',
    hero_description: 'A day or half a day with Janne and his small team around the Arctic Circle near Rovaniemi and along the Tornio valley: salmon from a traditional riverboat, grayling and trout, big river pike, and ice fishing.',
    hero_gallery: [
      photo(`${LAPLAND}/a07b7765-8839-42dc-b2c3-9d04f1ab59aa.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/b6453bb9-04d3-4981-b7ec-f30919fe3a92.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/15450368-7009-4584-bb47-5857b31c114d.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/965578a5-e966-453c-b0b9-99dce1e59fb6.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/f7cf4df2-367f-4f08-bc87-5936252da26d.jpg`, 'Fishing in Finnish Lapland'),
    ],
    sources: ['/experiences/fishing-finnish-lapland-janne'],
    sections: [
      priceBox,
      trip(
        "Every trip is built around the fish you want and the way you like to fish. You can try Suomi fishing, the traditional Finnish way of fishing for salmon from a wooden riverboat on the Tornio, Europe's largest free-flowing salmon river. You can fly fish or cast for grayling and trout on the Ounas, or cast from a boat for big pike on the Kemi, Finland's biggest river.",
        'From late November to April the lakes and rivers are fished through the ice, a family favourite in Lapland.',
        'The fishing here is about more than the catch: the midnight sun over the river in summer, coffee by an open fire and a salmon lunch at the base. The boats, gear and permits are taken care of.',
      ),
      choose('What kind of day?', [
        card({
          title: 'Salmon on the Tornio', tags: ['Jun – Aug', 'About 8 hours'], species: 'Atlantic salmon', guide_id: GUIDE.janne.guide_id,
          text: 'The guide rows and lets the boat drift over the spots where salmon rest, and you handle the rods and fight the fish. With a coffee break by the fire and a salmon lunch at the Pello base.',
          photo: photo(`${LAPLAND}/567db375-03aa-4743-bc20-a7a66e3ea5bb.png`, 'Traditional salmon fishing from a riverboat'),
        }),
        card({
          title: 'Grayling and trout', tags: ['May – Oct', '8 hours'], species: 'Grayling, brown trout', guide_id: GUIDE.janne.guide_id,
          text: 'A guided day of fly fishing or spinning on the Ounas, with permits and equipment. An open-fire meal or a restaurant meal can be added.',
          photo: photo(`${LAPLAND}/aad3102a-c1fc-4313-9661-9b31a685b6bc.png`, 'Grayling and trout fishing in Finnish Lapland'),
        }),
        card({
          title: 'Big pike on the Kemi', tags: ['May – Oct', '4 or 8 hours'], species: 'Pike', guide_id: GUIDE.janne.guide_id,
          text: 'Casting from a boat for big river pike, for up to 4 anglers. Choose 4 hours with a snack pack and coffee, or 8 hours with cooking on an open fire.',
          photo: photo(`${LAPLAND}/41bb17af-4860-4b3a-b056-16e004dca1b3.jpg`, 'Big pike fishing on the Kemi'),
        }),
        card({
          title: 'Ice fishing', tags: ['Late Nov – Apr', '4 hours'], species: 'Trout, Arctic char, whitefish, perch, pike', guide_id: GUIDE.janne.guide_id,
          text: 'A family-friendly trip from Rovaniemi. Ice drills, rods, lures and guiding are included, with coffee or tea and a fire on the ice where you can grill your catch.',
          photo: photo(`${LAPLAND}/c40638ba-a144-4924-a816-f409f0f0eb8f.png`, 'Ice fishing in Finnish Lapland'),
        }),
      ]),
      when(6),
      people(GUIDE.janne),
      booking,
      faq([
        ['Can beginners fish with Janne?', 'Yes. Both novice and experienced anglers are welcome. Casting suits beginners well, and in the salmon boat the guide finds the fish while you fight it, with strong currents avoided for first-timers.'],
        ['Can I bring children?', "Yes. The 4-hour ice fishing trip is family-friendly, and children can join safely with the guide's help."],
        ['What is Suomi fishing?', 'It is the traditional Finnish way of fishing for salmon from a wooden riverboat. The guide rows and drifts the boat over the resting spots while you handle the rods and fight the fish.'],
        ['Can I keep the fish?', 'The rules of the water decide. Janne is not purely catch and release: when the rules allow, a fish is kept and cooked. Sea trout in the Tornio are protected for now, grayling are protected from 1 April to 31 May south of latitude 67°N, and trout in streams from 1 September to 30 November.'],
        ['How big are the fish?', 'Salmon over 25 kg are caught in the Tornio every year, pike reach 18 kg in the Kemi, and the biggest grayling reach about 60 cm.'],
        ['How many anglers can join?', 'A one-day tour is for 1 to 8 anglers, the pike trips for up to 4, and a salmon riverboat carries up to three adults including the guide.'],
        ['Are permits included?', 'Yes, fishing permits are included on the salmon, pike and trout trips.'],
        ['How do I get to Lapland?', 'Rovaniemi has more than 30 direct flights from European cities, and trains and buses run to Lapland. Trains are reliable and good value, especially in summer. Pick-up from hotels and the airport in Rovaniemi is included on many trips.'],
        ['Is it safe?', "The guides know first aid, life jackets are provided in the boats, and the fishing spots are chosen with safety in mind. Lapland's main hospital is in Rovaniemi, with helicopter transport from the wilderness when needed."],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates, group size and the fish you want to catch.'],
      ]),
      form(['Salmon on the Tornio', 'Grayling and trout', 'Big pike on the Kemi', 'Ice fishing']),
      more('Finland', [CARDS.multi, CARDS.predators, CARDS.seaTrout]),
    ],
  }),
  tripPage('finland', 'lapland-multi-day', {
    multi: true, season_calendar_id: LAPLAND_MULTI,
    h1: 'Multi-Day Fishing Trips in Finnish Lapland',
    meta_title: 'Multi-Day Fishing Trips in Finnish Lapland',
    meta_description: 'Three or seven days of guided fishing in Finnish Lapland, with accommodation, meals and gear. Salmon, trout, grayling and pike.',
    hero_description: 'Three days at several spots, or a full week across the rivers of Finnish Lapland, with Janne and his small team. Accommodation, meals and fishing gear are part of the trip.',
    hero_gallery: [
      photo(`${LAPLAND}/4dbef454-1f13-44a4-bb38-2844f0e1696d.png`, 'Multi-day fishing in Finnish Lapland'),
      photo(`${LAPLAND}/b6453bb9-04d3-4981-b7ec-f30919fe3a92.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/15450368-7009-4584-bb47-5857b31c114d.jpg`, 'Fishing in Finnish Lapland'),
      photo(`${LAPLAND}/e196d0f0-94f0-48cf-9b10-685091296555.png`, 'A lake in Finnish Lapland'),
      photo(`${LAPLAND}/965578a5-e966-453c-b0b9-99dce1e59fb6.jpg`, 'Fishing in Finnish Lapland'),
    ],
    sources: ['/experiences/fishing-finnish-lapland-janne'],
    sections: [
      priceBox,
      trip(
        'Janne works from two riverside bases: a cosy house with a wooden sauna in Pello on the Tornio, and an off-grid cabin on an island in the Ounas near Rovaniemi. From there you fish for salmon, grayling, migratory trout and pike.',
        'A week across several rivers gives the best chance of a big salmon. In the Kuusamo region the wild Oulanka, Kitka and Kuusinki rivers hold big migratory trout and fine grayling, and Lake Koutus is a small, deep wilderness lake with big brown trout.',
        'Every trip is built around the fish you want and the way you like to fish.',
      ),
      choose('Three days or a week?', [
        card({
          title: '3-day trip', tags: ['3 days'], species: 'Salmon, grayling, trout, pike', guide_id: GUIDE.janne.guide_id,
          text: 'Three days of guided fishing at several spots, with accommodation, meals and fishing gear.',
          photo: photo(`${LAPLAND}/4dbef454-1f13-44a4-bb38-2844f0e1696d.png`, 'Multi-day fishing in Finnish Lapland'),
        }),
        card({
          title: '7-day trip', tags: ['7 days'], species: 'Salmon, trout, grayling, pike, perch', guide_id: GUIDE.janne.guide_id,
          text: 'A personal itinerary with guiding, accommodation, meals, gear and transport: trout and grayling across Finnish Lapland, or a week at the Ounas island base with a motorboat.',
          photo: photo(`${LAPLAND}/aad3102a-c1fc-4313-9661-9b31a685b6bc.png`, 'Grayling and trout fishing in Finnish Lapland'),
        }),
      ]),
      when(6),
      people(GUIDE.janne),
      booking,
      faq([
        ['Where do I stay?', 'At the Pello base on the Tornio, a cosy house with a wooden sauna for up to four (ideal for two), or at the off-grid island cabin on the Ounas, best for two. Other accommodation, including a higher standard, can be arranged.'],
        ['Is there a phone signal?', 'Not everywhere. Lake Koutus has no phone connection, and the Ounas cabin is off-grid with solar power and a charging station.'],
        ['Can beginners fish with Janne?', 'Yes. Both novice and experienced anglers are welcome. Casting suits beginners well, and in the salmon boat the guide finds the fish while you fight it, with strong currents avoided for first-timers.'],
        ['Can I keep the fish?', 'The rules of the water decide. Janne is not purely catch and release: when the rules allow, a fish is kept and cooked. Sea trout in the Tornio are protected for now, grayling are protected from 1 April to 31 May south of latitude 67°N, and trout in streams from 1 September to 30 November.'],
        ['How big are the fish?', 'Salmon over 25 kg are caught in the Tornio every year, pike reach 18 kg in the Kemi, Lake Koutus holds trout of 5 to 10 kg, Kitka trout average about 3.5 kg, and the biggest grayling reach about 60 cm.'],
        ['Are permits included?', 'Yes, fishing permits are included on the salmon, pike and trout trips.'],
        ['How do I get to Lapland?', 'Rovaniemi has more than 30 direct flights from European cities, and trains and buses run to Lapland. Trains are reliable and good value, especially in summer. Pick-up from hotels and the airport in Rovaniemi is included on many trips.'],
        ['Is it safe?', "The guides know first aid, life jackets are provided in the boats, and the fishing spots are chosen with safety in mind. Lapland's main hospital is in Rovaniemi, with helicopter transport from the wilderness when needed."],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates, group size and the fish you want to catch.'],
      ]),
      form(['3-day trip', '7-day trip']),
      more('Finland', [CARDS.day, CARDS.predators, CARDS.seaTrout]),
    ],
  }),
  tripPage('finland', 'pike-perch-zander', {
    season_calendar_id: PREDATORS,
    h1: 'Guided Pike, Perch & Zander Fishing in Finland',
    meta_title: 'Guided Pike, Perch & Zander Fishing in Finland',
    meta_description: 'Boat fishing on the Gulf of Finland, the lakes near Helsinki and Lake Saimaa, with live sonar, and ice fishing in winter.',
    hero_description: 'Pike, perch and zander from a modern boat with an independent local guide: on the Gulf of Finland and the lakes near Helsinki, or on Lake Saimaa in South Karelia. Beginners and experienced anglers fish side by side.',
    hero_gallery: [
      photo(`${SAIMAA}/ffd15ef5-47f9-43ec-b63e-9cf0b5c8c351.jpg`, 'Fishing on Lake Saimaa'),
      photo(`${GULF}/3b21ce45-9a11-4ce4-bb1a-13d74ec2abb4.webp`, 'Fishing in the Gulf of Finland'),
      photo(`${SAIMAA}/662dbfc9-f5e5-439f-bcf3-0cfa643440df.jpg`, 'Fishing on Lake Saimaa'),
      photo(`${GULF}/52b33a33-bbdb-4811-912e-d0446fdb6e6f.webp`, 'Fishing in the Gulf of Finland'),
      photo(`${SAIMAA}/c89ec8f5-1e8c-4ac2-b0ef-bf76870cc0b6.jpg`, 'Fishing on Lake Saimaa'),
    ],
    sources: ['/experiences/fishing-gulf-of-finland-tomi', '/experiences/southeast-fishing-finland'],
    sections: [
      priceBox,
      trip(
        'Near Helsinki you fish with Tomi, who spends more than 200 days a year on the water. Pike, zander and perch are fished on the sea and on the lakes all year, from a fast, spacious boat built for casting, with live sonar that shows the fish in real time.',
        'On Lake Saimaa you fish with Ville, from a boat for up to four guests with casting decks at the bow and stern. Saimaa is known for its perch, and it also holds pike and zander. Trips run on Saimaa itself or on one of the smaller lakes of South Karelia.',
        'Both guides explain each technique as you go, so a first-timer and a seasoned angler can share the boat.',
      ),
      choose('Which water, which way?', [
        card({
          title: 'Gulf of Finland and lakes near Helsinki', tags: ['All year', 'Helsinki'], species: 'Pike, perch, zander',
          text: 'With Tomi, casting for pike all year or jig fishing for perch, pike and zander through all water layers. On many days lunch is taken on an island.',
          photo: photo(`${GULF}/0ce1fd95-360f-4639-871f-5db8a32184c3.jpg`, 'Pike casting in the Gulf of Finland'),
        }),
        card({
          title: 'Lake Saimaa', tags: ['May – Nov', 'South Karelia'], species: 'Pike, perch, zander', guide_id: GUIDE.ville.guide_id,
          text: 'Casting for pike and perch from shallow weed beds to deep drop-offs. Trips last about 4, 6 or 8 hours, with coffee and soft drinks on board.',
          photo: photo(`${SAIMAA}/9945b2b0-de49-4044-9ceb-da3c01b12e81.png`, 'Lake Saimaa'),
        }),
        card({
          title: 'Live sonar fishing', tags: ['Helsinki', 'Lake Saimaa'], species: 'Zander, pike, perch',
          text: 'Precision fishing: the guide finds single fish on the screen and you cast to them. Long quiet spells are part of it, but the fish can be very large.',
          photo: photo(`${GULF}/44004a46-dd0b-4ce7-96c1-901f861a52f4.jpg`, 'The boat with live sonar'),
        }),
        card({
          title: 'Ice fishing', tags: ['Winter', 'Helsinki'], species: 'Perch, zander, pike, rainbow trout, burbot, whitefish',
          text: 'Winter fishing on the ice with Tomi. The guide drills the holes, sets up the rods and teaches the basics.',
          photo: photo(`${GULF}/2751a4e6-c144-4194-888c-c0d141e05ceb.jpg`, 'Perch'),
        }),
      ]),
      when(9),
      people(GUIDE.ville),
      booking,
      faq([
        ['How many people fit in the boat?', 'One to four, with both guides. Near Helsinki larger groups fish from several boats with trained guides.'],
        ['Is it suitable for beginners and children?', 'Yes. Trips suit all ages and levels, and the guide explains every technique.'],
        ['How long are the trips on Lake Saimaa?', 'About 4, 6 or 8 hours.'],
        ['Do I need a fishing licence on Lake Saimaa?', 'You must pay the state fisheries management fee before fishing starts. The guide supplies the fishing gear.'],
        ['Can I keep my catch?', 'Near Helsinki you can take suitable food fish home in moderate numbers, filleted at the end of the day. On Lake Saimaa the quotas are zander 42–60 cm (2 per person), pike 60–80 cm (2 per person) and perch under 37 cm (5 per person). Large fish are released on both waters.'],
        ['What is live sonar fishing?', 'The guide locates single large fish on the screen and guides each cast. It is aimed at trophy zander, pike and perch.'],
        ['Can we fish at night?', 'On Lake Saimaa precision fishing in the dark hours is available, when predators are often more aggressive.'],
        ['Do you fish in winter?', 'Yes, on the ice near Helsinki.'],
        ['What happens in bad weather?', 'The guide checks the conditions before every trip and can cancel for safety. A new date is offered first.'],
      ]),
      form(['Gulf of Finland and Helsinki lakes', 'Lake Saimaa', 'Live sonar fishing', 'Ice fishing']),
      more('Finland', [CARDS.seaTrout, CARDS.day, CARDS.multi]),
    ],
  }),
  tripPage('finland', 'sea-trout-gulf-of-finland', {
    season_calendar_id: SEA_TROUT_SEASON,
    h1: 'Sea Trout Fishing in the Gulf of Finland',
    meta_title: 'Sea Trout Fishing in the Gulf of Finland',
    meta_description: 'Casting for sea trout in the outer archipelago near Helsinki with a local guide. Best from October to December.',
    hero_description: 'Casting for sea trout in the outer archipelago of the Gulf of Finland, with a guide who spends more than 200 days a year on the water. In spring and autumn, best from October to December.',
    hero_gallery: [
      photo(`${GULF}/57d4172c-f6f0-41f2-b97e-a12e1bdf7da8.jpg`, 'Sea trout casting in the outer archipelago'),
      photo(`${GULF}/5740f384-e30b-4ed6-ba25-ddc69874e23b.png`, 'Fishing in the Gulf of Finland'),
      photo(`${GULF}/3335fce9-4afe-4050-9ab2-ee8fc19ab28d.jpg`, 'Sea trout'),
      photo(`${GULF}/44004a46-dd0b-4ce7-96c1-901f861a52f4.jpg`, 'The guide boat'),
    ],
    sources: ['/experiences/fishing-gulf-of-finland-tomi'],
    sections: [
      priceBox,
      trip(
        'In spring and autumn Tomi hunts sea trout in the outer archipelago of the Gulf of Finland, a hard-fighting fish that often jumps after the take. Recent catches include fish of 65 cm.',
        'You fish from a fast, spacious boat built for casting. Tomi explains each technique, so a first-timer and a seasoned angler can share the boat. Larger groups fish from several boats.',
        'On many days lunch is taken on an island. Large fish are released to keep the stocks healthy.',
      ),
      choose('One fish, many casts', [
        card({
          title: 'Sea trout casting', tags: ['Mar – Jun', 'Sep – Dec'], species: 'Sea trout',
          text: 'Casting in the outer archipelago with spoons, coastal wobblers and other lures. A demanding fish, but with good chances when the guide picks the spots, and many guests catch their first sea trout here.',
          photo: photo(`${GULF}/57d4172c-f6f0-41f2-b97e-a12e1bdf7da8.jpg`, 'Sea trout casting in the outer archipelago'),
        }),
      ]),
      when(10),
      booking,
      faq([
        ['How many people fit in the boat?', 'One to four. Larger groups fish from several boats with trained guides.'],
        ['Is it suitable for beginners and children?', 'Yes. Trips suit all ages and levels, and the guide explains every technique.'],
        ['Can I take fish home?', 'Yes, suitable food fish in moderate numbers, filleted at the end of the day. Large fish are released.'],
        ['Do you fish in winter?', 'In mild winters sea trout can be fished from the boat into January.'],
        ['What happens in bad weather?', 'The guide checks conditions before every trip and cancels for strong wind, thunder, ice in the harbour, severe frost or weak ice. A new date is offered first.'],
        ['Can I stay overnight?', 'Accommodation can be arranged. There is also a cabin about 10 km out in the Kotka archipelago, with beds for 6+2, electricity and a sea-view sauna.'],
      ]),
      form(['Sea trout casting']),
      more('Finland', [CARDS.predators, CARDS.day, CARDS.multi]),
    ],
  }),
]
