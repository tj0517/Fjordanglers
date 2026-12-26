/** FA-7.25 — `/sweden/trips` and its four trip pages (hidden). Rules and blocks: nordic-parts.mjs. */
import { booking, card, choose, faq, form, hubPage, month, more, notSure, people, photo, priceBox, species, suggestion, trip, tripPage, when } from './nordic-parts.mjs'
import { stableId } from './sql.mjs'

const GUIDE = {
  berra: { guide_id: '4efe9bf3-e9b5-4bf2-a4e8-cf8a8c4646ef' },
  dan: { guide_id: '23004f13-2281-4e62-a39b-52d620e93d36' },
  joakim: { guide_id: '64677705-bb33-46f5-bace-8075c39e19a5' },
  piotr: { guide_id: 'e055a87f-cbc9-4eb9-bcbf-3e71ea7814d6' },
  fredrik: { guide_id: '1947875e-a1bc-4fdf-a32a-8330346953ac' },
}
const BERRA = 'experience/edb56d1f-14cb-46ad-9d22-98293f50b341'
const DAN = 'experience/a9b9e069-ae44-4120-9b6e-838af38793aa'
const JOAKIM = 'experience/c769b11a-7375-43ea-84f0-9eb31a48a825'
const SOUTH = 'experience/ae09f38d-713e-4782-a3fd-87bfa93935f0'
const KALIX = 'experience/8d0a0d02-eb93-440d-9e5a-606c278f5b91'
const cal = file => `sweden/_calendar/${file}`

const SWEDEN = stableId('calendar sweden')
const PREDATORS = stableId('calendar sweden predators')
const SOUTH_SEASON = stableId('calendar sweden south')
const LAPLAND_DAY = stableId('calendar sweden lapland day')
const LAPLAND_MULTI = stableId('calendar sweden lapland multi')

const PIKE = cal('08cb96a1-17bc-4876-be78-d708cb670738.jpg')
const PERCH = cal('b4813460-f73f-43ee-a32d-78d3a2920344.jpg')
const ZANDER = cal('4f749fd2-a0a6-49a8-b7c0-c85eba966493.jpg')
const SEA_TROUT = cal('f8d27e93-7850-4bfc-ada9-ba1fa8ee95d4.jpg')
const RAINBOW = cal('238199d2-8f34-4cbe-b4ef-97d3659b521d.jpg')
const SALMON = cal('0879ac00-b5f5-48c1-9b13-34e940a10090.png')
const BROWN = cal('21f7bb7a-bfce-4e74-8541-673c69a52b26.png')
const CHAR = cal('f1124347-7d01-4e28-b42a-d1fd62026be8.png')
const GRAYLING = cal('dbae7404-0698-4427-98ec-ee93e084bf31.png')
const NORTHERN_PIKE = cal('5eaa5055-5e5c-4280-abd9-8bacfed9ec46.png')

const ALL_YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

export const calendars = [
  {
    id: SWEDEN, hub_slug: 'sweden', name: 'Sweden — all trips', is_default: false,
    months: [
      month(1, 'Sea trout with the fly on the Baltic coast of Blekinge and Skåne, from 1 January.'),
      month(2, 'Sea trout on the coast of Blekinge and Skåne, with pike and whitefish in the same bays.'),
      month(3, 'Sea trout on the southern coast. Pike fishing starts around Stockholm and on Lake Mälaren.'),
      month(4, 'The last month for sea trout on the southern coast. The season on the lakes near Gothenburg opens.'),
      month(5, 'Pike, perch and zander around Stockholm and Gothenburg. Pike fishing opens around Kalix.'),
      month(6, 'Wild Baltic salmon start to run up the rivers around Kalix. The main boat season starts in Blekinge.'),
      month(7, 'Salmon on the northern rivers, and Arctic char, grayling and brown trout in the mountains of Lapland.'),
      month(8, 'Salmon and mountain fishing in the north. Pike, perch and zander in the south.'),
      month(9, 'Pike, perch and zander on the lakes. The last month for brown trout and grayling in Lapland.'),
      month(10, 'Autumn is the best time for big pike in the lakes of Blekinge.'),
      month(11, 'Pike and perch around Stockholm, and fly fishing for pike along the southern coast.'),
      month(12, 'Pike and perch in the Stockholm area, and the last month on the lakes near Gothenburg.'),
    ],
    species: [
      species('Pike', PIKE, [], ALL_YEAR),
      species('Perch', PERCH, [], ALL_YEAR),
      species('Zander', ZANDER, [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
      species('Sea trout', SEA_TROUT, [1, 2, 3], [4, 5, 6]),
      species('Atlantic salmon', SALMON, [], [6, 7, 8]),
      species('Arctic char', CHAR, [], [6, 7, 8]),
      species('Brown trout', BROWN, [], [5, 6, 7, 8, 9]),
      species('Grayling', GRAYLING, [], [5, 6, 7, 8, 9]),
    ],
  },
  {
    id: PREDATORS, hub_slug: 'sweden', name: 'Sweden — pike, perch and zander', is_default: false,
    months: [
      month(1, 'Berra guides in the Stockholm area all year.'),
      month(2, 'Berra guides in the Stockholm area all year.'),
      month(3, "Dan's season starts, with pike and perch in the archipelago and on Lake Mälaren."),
      month(4, 'Zander joins pike and perch, and the season opens on the lakes near Gothenburg.'),
      month(5, 'Pike, perch and zander on all waters. One of the best months with all three guides.'),
      month(6, 'Pike, perch and zander on all waters. One of the best months with all three guides.'),
      month(7, 'Pike, perch and zander on all waters. One of the best months with all three guides.'),
      month(8, 'Pike, perch and zander on all waters. One of the best months with all three guides.'),
      month(9, 'Pike, perch and zander on all waters. The last of the best months near Gothenburg.'),
      month(10, 'Pike, perch and zander around Stockholm and near Gothenburg.'),
      month(11, 'Pike and perch around Stockholm, and all three fish near Gothenburg.'),
      month(12, 'The last month on the lakes near Gothenburg. Berra keeps guiding around Stockholm.'),
    ],
    species: [
      species('Pike', PIKE, [], ALL_YEAR),
      species('Perch', PERCH, [], ALL_YEAR),
      species('Zander', ZANDER, [], [4, 5, 6, 7, 8, 9, 10, 11, 12]),
    ],
  },
  {
    id: SOUTH_SEASON, hub_slug: 'sweden', name: 'Sweden — southern fly fishing', is_default: false,
    months: [
      month(1, 'The coastal season for sea trout starts on 1 January. Some early fish are thin after spawning.'),
      month(2, 'Sea trout with the fly on the coast, with pike and whitefish in the same bays.'),
      month(3, 'Sea trout on the coast. Pre-spawn pike fishing starts from about 15 March.'),
      month(4, 'The last month for sea trout on the coast. Pike in the sea bays until early April.'),
      month(5, 'Rainbow trout lakes. Spawning pike are left in peace in late April and May.'),
      month(6, 'The main boat season starts on 1 June, when pike and zander have finished spawning.'),
      month(7, 'Long, warm evenings and night sessions for pike and zander, with fly fishing from the casting deck.'),
      month(8, 'Long, warm evenings and night sessions for pike and zander, with fly fishing from the casting deck.'),
      month(9, 'Autumn is the best time for big pike in the lakes, with zander and perch.'),
      month(10, 'Big pike in the lakes, with zander and perch, and evening and night fishing.'),
      month(11, 'Fly fishing for pike along the coast. The season ends when the weather turns cold in December.'),
    ],
    species: [
      species('Sea trout', SEA_TROUT, [1, 2, 3], [4]),
      species('Pike', cal('554cb390-16e6-4809-92f0-bf8db404f75d.jpg'), [9, 10, 11], [1, 2, 3, 4, 6, 7, 8]),
      species('Rainbow trout', RAINBOW, [], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
      species('Zander', cal('215f6056-f319-489e-bd9d-f9a1dd12d142.jpg'), [], [6, 7, 8, 9, 10]),
    ],
  },
  {
    id: LAPLAND_DAY, hub_slug: 'sweden', name: 'Sweden — Lapland day trips', is_default: false,
    months: [
      month(5, 'Pike fishing opens on the lakes and rivers around Kalix.'),
      month(6, 'Baltic salmon start to run up from the sea. Pike around Kalix.'),
      month(7, 'Salmon on the big rivers, and pike around Kalix.'),
      month(8, 'Salmon on the big rivers, and pike around Kalix.'),
      month(9, 'The last month for pike around Kalix.'),
    ],
    species: [
      species('Atlantic salmon', SALMON, [], [6, 7, 8]),
      species('Pike', NORTHERN_PIKE, [], [5, 6, 7, 8, 9]),
    ],
  },
  {
    id: LAPLAND_MULTI, hub_slug: 'sweden', name: 'Sweden — Lapland wilderness trips', is_default: false,
    months: [
      month(5, 'Brown trout and grayling open in the mountains.'),
      month(6, 'Arctic char, brown trout and grayling in the mountain lakes and rivers.'),
      month(7, 'Arctic char, brown trout and grayling in the mountain lakes and rivers.'),
      month(8, 'Arctic char, brown trout and grayling in the mountain lakes and rivers.'),
      month(9, 'The last month for brown trout and grayling in the mountains.'),
    ],
    species: [
      species('Arctic char', CHAR, [], [6, 7, 8]),
      species('Brown trout', BROWN, [], [5, 6, 7, 8, 9]),
      species('Grayling', GRAYLING, [], [5, 6, 7, 8, 9]),
    ],
  },
]

const CARDS = {
  predators: card({
    title: 'Pike, Perch & Zander', tags: ['All year', 'Stockholm & Gothenburg'], species: 'Pike, perch, zander',
    text: 'Boat fishing in the Stockholm archipelago, on Lake Mälaren and on the lakes near Gothenburg, with big-pike weeks on Lake Vänern and a fishing camp on Mälaren.',
    photo: photo(`${DAN}/069ab884-83d1-43f1-8af5-909150b69af7.jpg`, 'Pike and zander fishing around Stockholm'),
    link_href: '/sweden/pike-perch-zander', cta_label: 'View trip',
  }),
  south: card({
    title: 'Fly Fishing in Southern Sweden', tags: ['Jan – Nov', 'Blekinge & Skåne'], species: 'Sea trout, pike, rainbow trout, zander, perch',
    text: 'Sea trout on the Baltic coast from January to April, pike on the fly from a casting-deck boat, and rainbow trout lakes for beginners.',
    photo: photo(`${SOUTH}/20cf2ef6-357b-4a12-a0b5-f09225952618.jpg`, 'Fly fishing in southern Sweden'),
    link_href: '/sweden/southern-sweden-fly-fishing', cta_label: 'View trip',
  }),
  day: card({
    title: 'Lapland Day Trips', tags: ['May – Sep', 'Kalix'], species: 'Atlantic salmon, pike',
    text: 'A guided day for wild Baltic salmon on free-flowing northern rivers, or for big northern pike from a fully equipped boat. Lunch is part of the day.',
    photo: photo(`${KALIX}/133c2ce7-d6e3-476c-9c7b-d0e8aca02308.png`, 'Pike fishing around Kalix'),
    link_href: '/sweden/lapland-day-trips', cta_label: 'View trip',
  }),
  multi: card({
    title: 'Lapland Wilderness Trips', tags: ['Swedish Lapland'], species: 'Arctic char, grayling, brown trout',
    text: 'By helicopter to a camp in the mountains for char, grayling and brown trout, or three winter days of ice fishing by snowmobile.',
    photo: photo(`${KALIX}/79c152b4-5f50-4e1c-8d05-0eb5c2d54def.png`, 'Helicopter fishing in the mountains'),
    link_href: '/sweden/lapland-multi-day', cta_label: 'View trip',
  }),
}

export const pages = [
  hubPage('sweden', {
    season_calendar_id: SWEDEN,
    h1: 'Fishing in Sweden with local guides',
    meta_title: 'Guided Fishing in Sweden with Local Guides',
    meta_description: 'Pike, perch, zander, sea trout and salmon, with independent guides who fish these waters.',
    hero_description: 'Pike, perch and zander around Stockholm and Gothenburg, sea trout on the Baltic coast, and salmon, char and trout in Swedish Lapland, with independent local guides. Choose the trip that works for you.',
    hero_gallery: [
      photo(`${KALIX}/dbae7404-0698-4427-98ec-ee93e084bf31.png`, 'Fishing in Swedish Lapland'),
      photo(`${BERRA}/7df53a7c-9d40-46fa-9f31-41937ee31d19.jpg`, 'Fishing in the Stockholm archipelago'),
      photo(`${SOUTH}/20cf2ef6-357b-4a12-a0b5-f09225952618.jpg`, 'Fly fishing in southern Sweden'),
      photo(`${JOAKIM}/f3710bfc-4539-4b31-89fe-f61ff3a6a03f.jpg`, 'Fishing on the lakes near Gothenburg'),
      photo(`${DAN}/069ab884-83d1-43f1-8af5-909150b69af7.jpg`, 'Fishing in Stockholm and on Lake Mälaren'),
    ],
    sources: ['/sweden', '/experiences/berra-mardh-stockholm-boat-fishing', '/experiences/fishing-stockholm-lake-malaren-dan', '/experiences/joakim-aberg-alingsas-fishing', '/experiences/fly-fishing-southern-sweden-peter', '/experiences/fishing-swedish-lapland-kalix'],
    sections: [
      choose('What are you looking for?', Object.values(CARDS)),
      suggestion,
      when(6),
      people(GUIDE.berra, GUIDE.piotr, GUIDE.dan, GUIDE.fredrik, GUIDE.joakim),
      booking,
      // The public hub's own questions, less "How do I book": it promises two business days, and Booking answers it.
      faq([
        ['When is the fishing season in Sweden?', 'It depends on the guide. Berra Mårdh guides all year, best from April to September. Dan Bjurshammar (FiskeDan) runs from March to November, best from April to August. Joakim Åberg runs from April to December, best from May to September. Pexfish fishes from January to October: sea trout from January to March, lake fishing from May to October. Kalix Jakt & Fisketurism (KJOFT) is best from June to August and also guides ice fishing.'],
        ['Is the fishing licence included?', "The offers of Dan Bjurshammar (FiskeDan), Joakim Åberg and KJOFT list the fishing licence as included. Berra Mårdh's and Pexfish's offers do not say, so ask when you send your inquiry."],
        ['What fish can I catch in Sweden?', 'Pike, perch and zander around Stockholm, Lake Mälaren, Alingsås and in Blekinge. Sea trout in the Stockholm archipelago and on the Baltic coast of Blekinge. Atlantic salmon, brown trout, arctic char and grayling around Kalix and in Swedish Lapland.'],
        ['Is a guided day in Sweden suitable for beginners?', "All five offers are listed for all levels. Joakim Åberg's profile says beginners, hobby anglers and professionals can book, and families with children are welcome aboard."],
      ]),
      notSure,
    ],
  }),
  tripPage('sweden', 'pike-perch-zander', {
    season_calendar_id: PREDATORS,
    h1: 'Guided Pike, Perch & Zander Fishing in Sweden',
    meta_title: 'Guided Pike, Perch & Zander Fishing in Sweden',
    meta_description: 'Boat fishing for pike, perch and zander around Stockholm, on Lake Mälaren and on the lakes near Gothenburg, with local guides.',
    hero_description: 'Boat fishing for pike, perch and zander with an independent local guide: in the Stockholm archipelago and on Lake Mälaren, on the lakes near Gothenburg, or for big pike on Lake Vänern.',
    hero_gallery: [
      photo(`${DAN}/069ab884-83d1-43f1-8af5-909150b69af7.jpg`, 'Fishing in Stockholm and on Lake Mälaren'),
      photo(`${JOAKIM}/f3710bfc-4539-4b31-89fe-f61ff3a6a03f.jpg`, 'Fishing on the lakes near Gothenburg'),
      photo(`${BERRA}/7df53a7c-9d40-46fa-9f31-41937ee31d19.jpg`, 'Fishing in the Stockholm archipelago'),
      photo(`${DAN}/1662771e-8e58-4489-a3db-88685103e692.jpg`, 'Fishing around Stockholm'),
      photo(`${JOAKIM}/213a6cb7-2fb1-40b2-bfb6-fd3548511768.jpg`, 'Fishing on the lakes near Gothenburg'),
    ],
    sources: ['/experiences/berra-mardh-stockholm-boat-fishing', '/experiences/fishing-stockholm-lake-malaren-dan', '/experiences/joakim-aberg-alingsas-fishing', '/sweden'],
    sections: [
      priceBox,
      trip(
        'Around Stockholm you fish with Berra or Dan. Berra has more than four decades of experience and guides all year in the archipelago and on the lakes Mälaren, Vättern and Vänern, for a full or a half day. Dan has guided in the Stockholm area since 2011. His all-inclusive full day covers the boat, rods, lures, life jackets, coffee and lunch ashore.',
        'Near Gothenburg you fish with Joakim, a trained biologist and professional angling instructor, on Lake Mjörn, Lake Anten and Lake Sävelången around Alingsås. He uses live sonar and shows guests how to read it. Families with children are welcome.',
        'For more than a day out, Dan runs big-pike weeks on Lake Vänern in spring and a fishing camp on Mälaren with an overnight stay.',
      ),
      choose('Which water?', [
        card({
          title: 'Stockholm and Lake Mälaren', tags: ['All year', 'Stockholm'], species: 'Pike, perch, zander',
          text: 'A full or half day with Berra, or an all-inclusive full day with Dan, by boat in the archipelago or on Lake Mälaren.',
          photo: photo(`${DAN}/eae7cf01-3c5e-4d7d-9a0b-2c579fc86313.png`, 'All-inclusive full-day fishing around Stockholm'),
          price_from_cents: 46000, price_unit: 'per trip with Berra',
        }),
        card({
          title: 'Lakes near Gothenburg', tags: ['Apr – Dec', 'Alingsås'], species: 'Zander, perch, pike',
          text: 'Zander on Mjörn and Anten with live sonar, perch over a kilo on smaller lakes, and pike over 100 cm on Lake Anten. A half day is €450.',
          photo: photo(`${JOAKIM}/5f47179d-85a6-4d42-9f6a-16c8781034fa.jpg`, 'Fishing on the lakes near Gothenburg'),
          price_from_cents: 65000, price_unit: 'per full-day trip', guide_id: GUIDE.joakim.guide_id,
        }),
        card({
          title: 'Big-pike weeks on Lake Vänern', tags: ['Spring', 'Lake Vänern'], species: 'Pike',
          text: 'Spring pike fishing that takes patience and aims for the bigger fish rather than the most fish, with a chance of a pike over 10 kg. A warm fishing overall is provided.',
          photo: photo(`${DAN}/08cb96a1-17bc-4876-be78-d708cb670738.jpg`, 'Pike'), guide_id: GUIDE.dan.guide_id,
        }),
        card({
          title: 'Fishing camp on Lake Mälaren', tags: ['Overnight stay', 'Lake Mälaren'], species: 'Pike, perch, zander',
          text: 'An overnight stay with a guided fishing day, lunch, bedding and a breakfast bag. There is a sauna, a restaurant and bar nearby and a grill place by the lake.',
          photo: photo(`${DAN}/c6f880b1-d57e-41f8-974a-5581ede237ef.png`, 'Fishing camp on Lake Mälaren'), guide_id: GUIDE.dan.guide_id,
        }),
      ]),
      when(6),
      people(GUIDE.berra, GUIDE.dan, GUIDE.joakim),
      booking,
      faq([
        ['How many people can fish in one boat with Dan?', 'The boat is approved for seven. Four or five fishing together works well, and larger groups get several boats and guides.'],
        ['Is there a minimum group size?', 'With Dan, private parties are charged for at least three guests. A smaller group is welcome, with the minimum charge for three.'],
        ['Is lunch included?', "Yes, with drinks, on Dan's all-inclusive day. The guide goes ashore for lunch when the group gets hungry. Lunch can be left out for a lower price."],
        ['What is a big-pike week?', 'A spring fishing week on Lake Vänern for anglers who want a big pike rather than many fish. It takes patience and offers a chance of a 10 kg fish.'],
        ['Can I stay overnight?', 'Yes, at the fishing camp on Mälaren, with sauna, restaurant and bar nearby, a grill place by the lake and free parking.'],
        ['Can I book a company event?', 'Yes. Dan takes groups of 3 to 80 people, with several boats and guides arranged for larger groups.'],
        ['Is the fishing licence included?', "The offers of Dan and Joakim list the fishing licence as included. Berra's offer does not say, so ask when you send your inquiry."],
        ['Is it suitable for beginners?', 'Yes. All three offers are listed for all levels, and families with children are welcome aboard with Joakim.'],
      ]),
      form(['Stockholm and Lake Mälaren', 'Lakes near Gothenburg', 'Big-pike week on Lake Vänern', 'Fishing camp on Lake Mälaren']),
      more('Sweden', [CARDS.south, CARDS.day, CARDS.multi]),
    ],
  }),
  tripPage('sweden', 'southern-sweden-fly-fishing', {
    season_calendar_id: SOUTH_SEASON,
    h1: 'Fly Fishing in Southern Sweden',
    meta_title: 'Fly Fishing in Southern Sweden: Sea Trout & Pike',
    meta_description: 'Sea trout on the Baltic coast, pike on the fly from a casting-deck boat, and rainbow trout lakes for beginners.',
    hero_description: 'Guided fly fishing in Blekinge and Skåne, southern Sweden: silver sea trout on the Baltic coast from January to April, pike on the fly from a casting-deck boat, and rainbow trout lakes for beginners.',
    hero_gallery: [
      photo(`${SOUTH}/20cf2ef6-357b-4a12-a0b5-f09225952618.jpg`, 'Fly fishing in southern Sweden'),
      photo(`${SOUTH}/454492de-990a-40ba-acb4-c0cfcde1b9b7.jpg`, 'Fly fishing in southern Sweden'),
      photo(`${SOUTH}/3b7f45e0-0c12-4515-9841-aa3a28cc7d84.jpg`, 'Fly fishing in southern Sweden'),
      photo(`${SOUTH}/5b14d54f-1ec2-4fb6-8fbe-0c706d4a3092.jpg`, 'Fly fishing in southern Sweden'),
      photo(`${SOUTH}/5cd2bae5-7031-4984-8f9d-c1cb54e35352.jpg`, 'Fly fishing in southern Sweden'),
    ],
    sources: ['/experiences/fly-fishing-southern-sweden-peter'],
    sections: [
      priceBox,
      trip(
        'Your guide fishes the Baltic coast of Blekinge and Skåne in winter and early spring, wading for sea trout with the fly, often with flies he ties himself. The same bays hold pike, whitefish and later in the season ide and garfish. It is not the easiest fishing, but a winter morning on an empty, snowy coast with a silver sea trout in the net is hard to beat.',
        'From spring to late autumn he moves to the lakes of Blekinge and Kronoberg, where his boat has a casting deck for fly fishing. Guests have taken pike of 106 and 114 cm on the fly here, some found with live sonar and covered with a sinking line. Pike, zander and perch can also be fished with vertical and casting methods, day and night.',
        'For beginners there are put-and-take lakes with rainbow trout, where he teaches fly or spin casting step by step. He is also a fishing photographer, so every guest goes home with a proper portrait of their fish.',
      ),
      choose('Coast, lake or boat?', [
        card({
          title: 'Sea trout on the coast', tags: ['Jan – Apr', 'About 8 hours'], species: 'Sea trout', guide_id: GUIDE.piotr.guide_id,
          text: 'Wading the Baltic coast with a fly rod; spinning is also possible. You learn where sea trout hold, how to read the water and which flies work in each part of the season.',
          photo: photo(`${SOUTH}/9767c18c-710a-46e8-a9a3-fb19efff32a8.png`, 'Fly fishing for sea trout on the coast'),
        }),
        card({
          title: 'Pike on the fly', tags: ['From a boat'], species: 'Pike', guide_id: GUIDE.piotr.guide_id,
          text: 'Pike on the fly from a boat with a casting deck, in shallow bays in spring and over deep water with a sinking line. Evening and night sessions are possible.',
          photo: photo(`${SOUTH}/66c0e424-df4a-44fb-b22c-9e5cf9c9f40d.png`, 'Fly fishing for pike from the boat'),
        }),
        card({
          title: 'Rainbow trout lakes', tags: ['About 8 hours'], species: 'Rainbow trout', guide_id: GUIDE.piotr.guide_id,
          text: 'A put-and-take lake with a short course in fly fishing or spinning, the lake rules, water reading and handling fish. One fish is hot-smoked on site for dinner.',
          photo: photo(`${SOUTH}/c017c9f3-1053-4aff-a8fe-b9aa6a2d2788.png`, 'Rainbow trout lakes'),
        }),
        card({
          title: 'Pike, zander and perch from the boat', tags: ['About 8 hours'], species: 'Pike, zander, perch', guide_id: GUIDE.piotr.guide_id,
          text: 'A day from the boat with vertical and casting gear and live sonar. Rods, lures, life jackets and the day licence are included.',
          photo: photo(`${SOUTH}/f0ee9877-a46c-42b5-a39c-d4a6e6f1aa4f.png`, 'Pike, zander and perch with vertical and casting methods'),
        }),
      ]),
      when(3),
      people(GUIDE.piotr),
      booking,
      faq([
        ['Can beginners fly fish here?', 'Yes. The rainbow trout lakes include a short fly fishing course, and on the coast the guide has fly rods and his own flies for guests.'],
        ['Can I catch pike on the fly?', "Yes. The guide's boat has a casting deck, and guests have caught pike of 106 and 114 cm on the fly in his lakes."],
        ['When is the best time for sea trout?', 'From January to April on the Baltic coast, depending on the weather.'],
        ['How many anglers fit in the boat?', 'The smaller boat takes 1 to 2 anglers and the bigger one 2 to 3, plus the guide.'],
        ['Can I keep the fish?', 'The guide follows careful catch and release. Most fish are released, and one fish may sometimes be kept for a meal where the rules allow.'],
        ['Are there rules on board?', "No alcohol or drugs during the trip; if this rule is broken the trip ends without a refund. Follow the skipper's instructions at all times."],
        ['Will I get photos of my fish?', 'Yes. The guide is a fishing photographer and takes a professional portrait of your catch.'],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates, group size and whether you want the coast, the lakes or both.'],
      ]),
      form(['Sea trout on the coast', 'Pike on the fly', 'Rainbow trout lakes', 'Pike, zander and perch from the boat']),
      more('Sweden', [CARDS.predators, CARDS.day, CARDS.multi]),
    ],
  }),
  tripPage('sweden', 'lapland-day-trips', {
    season_calendar_id: LAPLAND_DAY,
    h1: 'Guided Fishing Day Trips in Swedish Lapland',
    meta_title: 'Guided Fishing Day Trips in Swedish Lapland',
    meta_description: 'A guided day from Kalix for wild Baltic salmon on northern rivers, or for big pike from a fully equipped boat.',
    hero_description: 'A guided day around Kalix with a local team: wild Baltic salmon in free-flowing northern rivers, or big northern pike from a fully equipped boat. Groups are small, and beginners are welcome.',
    hero_gallery: [
      photo(`${KALIX}/275324f9-c13a-49fc-a362-6165ee53575b.png`, 'Fishing in Swedish Lapland'),
      photo(`${KALIX}/0879ac00-b5f5-48c1-9b13-34e940a10090.png`, 'Atlantic salmon'),
      photo(`${KALIX}/133c2ce7-d6e3-476c-9c7b-d0e8aca02308.png`, 'Pike fishing around Kalix'),
      photo(`${KALIX}/5eaa5055-5e5c-4280-abd9-8bacfed9ec46.png`, 'Northern pike'),
    ],
    sources: ['/experiences/fishing-swedish-lapland-kalix'],
    sections: [
      priceBox,
      trip(
        "Around Kalix there are guided days for wild Baltic salmon in free-flowing northern rivers, among Europe's last great wild salmon rivers, and for big northern pike from a fully equipped boat on selected lakes and rivers.",
        'The guide chooses the water by season, weather and conditions, and helps with technique and equipment. Groups are small, the guides speak Swedish and English, and beginners are welcome.',
      ),
      choose('Salmon or pike?', [
        card({
          title: 'Wild salmon fishing', tags: ['Jun – Aug', '8 hours'], species: 'Atlantic salmon', guide_id: GUIDE.fredrik.guide_id,
          text: 'A guided day for wild Baltic salmon on selected river stretches, moving between spots with techniques chosen for the conditions. A riverside meal is cooked by the fire.',
          photo: photo(`${KALIX}/0879ac00-b5f5-48c1-9b13-34e940a10090.png`, 'Atlantic salmon'),
        }),
        card({
          title: 'Pike fishing', tags: ['May – Sep', '8 hours'], species: 'Pike', guide_id: GUIDE.fredrik.guide_id,
          text: 'A guided day from a fully equipped boat with modern electronics and quality tackle, for big northern pike. Easy effort, suited to beginners, with lunch from local ingredients.',
          photo: photo(`${KALIX}/133c2ce7-d6e3-476c-9c7b-d0e8aca02308.png`, 'Pike fishing around Kalix'),
        }),
      ]),
      when(7),
      people(GUIDE.fredrik),
      booking,
      faq([
        ['Can beginners fly fish with Fredrik?', 'Yes. He offers fly-casting courses for beginners and experienced anglers alike.'],
        ['How do I get there?', 'Fly to Luleå Airport (Kallax), where Fredrik picks you up. From Stockholm you can be fishing within about 3 to 4 hours.'],
        ['Which rivers are fished for salmon?', 'The Kalix, Torne, Lainio and Ängesån, all within about 150 km.'],
        ['Can I fish for pike with a fly?', "Pike trips are tailored to you, and fly fishing is Fredrik's favourite method; ask when booking."],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates, group size and the fish you want to catch.'],
      ]),
      form(['Wild salmon fishing', 'Pike fishing']),
      more('Sweden', [CARDS.multi, CARDS.predators, CARDS.south]),
    ],
  }),
  tripPage('sweden', 'lapland-multi-day', {
    multi: true, season_calendar_id: LAPLAND_MULTI,
    h1: 'Wilderness Fishing Trips in Swedish Lapland',
    meta_title: 'Wilderness Fishing Trips in Swedish Lapland',
    meta_description: 'Fly in by helicopter for Arctic char, grayling and brown trout, or ice fish for char on a three-day snowmobile expedition.',
    hero_description: 'Complete wilderness trips in the mountains of Swedish Lapland: by helicopter for Arctic char, grayling and brown trout, or by snowmobile for three winter days of ice fishing.',
    hero_gallery: [
      photo(`${KALIX}/79c152b4-5f50-4e1c-8d05-0eb5c2d54def.png`, 'Helicopter fishing in the mountains'),
      photo(`${KALIX}/dbae7404-0698-4427-98ec-ee93e084bf31.png`, 'Fishing in Swedish Lapland'),
      photo(`${KALIX}/235903f7-c07b-4673-9752-39f8765079cb.png`, 'By snowmobile through the winter mountains'),
      photo(`${KALIX}/074b3fcb-2691-4c73-9ba2-af2dc38d892e.png`, 'Fishing in Swedish Lapland'),
      photo(`${KALIX}/f1124347-7d01-4e28-b42a-d1fd62026be8.png`, 'Arctic char'),
    ],
    sources: ['/experiences/fishing-swedish-lapland-kalix'],
    sections: [
      priceBox,
      trip(
        'In the open-water season a helicopter takes you far beyond the roads to a wilderness camp among lakes and rivers, where you fish for Arctic char, grayling and brown trout with the fly or spinning gear. In winter you travel by snowmobile to a frozen mountain lake and fish for char through the ice, with a wood-fired sauna and the chance of northern lights.',
        'Both expeditions are complete wilderness trips with insulated glamping tents and meals cooked from local ingredients. The guide chooses the water by season, weather and conditions, and helps with technique and equipment.',
      ),
      choose('Open water or ice?', [
        card({
          title: 'Helicopter fishing in the mountains', tags: ['Open-water season'], species: 'Arctic char, grayling, brown trout', guide_id: GUIDE.fredrik.guide_id,
          text: 'A helicopter flight to a wilderness camp, with fly fishing and spinning. You stay in insulated glamping tents, and meals are cooked from local ingredients in the wild.',
          photo: photo(`${KALIX}/79c152b4-5f50-4e1c-8d05-0eb5c2d54def.png`, 'Helicopter fishing in the mountains'),
        }),
        card({
          title: 'Arctic wilderness expedition', tags: ['Winter', '3 days'], species: 'Arctic char', guide_id: GUIDE.fredrik.guide_id,
          text: 'By snowmobile to a remote frozen lake for ice fishing for Arctic char. Heated glamping tents, a wood-fired sauna tent and the chance of northern lights. First-timers are welcome.',
          photo: photo(`${KALIX}/235903f7-c07b-4673-9752-39f8765079cb.png`, 'By snowmobile through the winter mountains'),
        }),
      ]),
      when(7),
      people(GUIDE.fredrik),
      booking,
      faq([
        ['How do we reach the mountain waters?', 'By helicopter in summer and by snowmobile in winter, from the end of the road.'],
        ['Where do I stay?', 'In a tipi tent camp on the mountain.'],
        ['Can beginners fly fish with Fredrik?', 'Yes. He offers fly-casting courses for beginners and experienced anglers alike.'],
        ['How do I get there?', 'Fly to Luleå Airport (Kallax), where Fredrik picks you up. From Stockholm you can be fishing within about 3 to 4 hours.'],
        ['How do I book?', 'Ask FjordAnglers with your preferred dates, group size and the fish you want to catch.'],
      ]),
      form(['Helicopter fishing in the mountains', 'Winter expedition, 3 days']),
      more('Sweden', [CARDS.day, CARDS.south, CARDS.predators]),
    ],
  }),
]
