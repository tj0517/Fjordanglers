/**
 * Answers to the invented offers (FA-A.36), in the shape the model answers in, so that CI walks the whole
 * way from the file to the checked fields without calling Claude. Written by hand: they show that our
 * code takes a right answer, and say nothing about how well a model reads.
 */
import type { OfferFileAnswer, OfferFileEntry } from '../ai/read-offer-file'
import { OFFER_FIELDS, type OfferFieldName } from '../offers/fields'

const is = (value: string, ...quotes: string[]): OfferFileEntry => ({ value, quotes })

const ANSWERS: Record<string, Partial<Record<OfferFieldName, OfferFileEntry[]>>> = {
  'complete': {
    dates:         [is('2027-05-06/2027-05-09', '6–9 May 2027')],
    fishing_days:  [is('4', 'four full days of fishing')],
    anglers:       [is('4 anglers', 'four anglers')],
    guides:        [is('2', 'two guides')],
    area:          [is('Húseyjarkvísl\nHéradsvötn\nVatnshlídarvatn\nSkagafjördur, in the north of Iceland',
      'Húseyjarkvísl, lower beats', 'Héradsvötn estuary', 'Lake Vatnshlídarvatn', 'Skagafjördur, in the north of the country', 'the north of Iceland')],
    plan:          [is('Thursday 6 May: Húseyjarkvísl, lower beats\nFriday 7 May: Héradsvötn estuary\nSaturday 8 May: Húseyjarkvísl, upper beats\nSunday 9 May: Lake Vatnshlídarvatn',
      'Thursday 6 May: Húseyjarkvísl, lower beats\nFriday 7 May: Héradsvötn estuary\nSaturday 8 May: Húseyjarkvísl, upper beats\nSunday 9 May: Lake Vatnshlídarvatn')],
    fish_method:   [is('Sea-run brown trout and Arctic char, streamers and small nymphs', 'Sea-run brown trout and Arctic char, on single-handed rods with streamers and small nymphs')],
    lodging:       [is('Birkihlíd farmhouse, three nights, booked by FjordAnglers', 'Three nights at Birkihlíd farmhouse', 'FjordAnglers books it for you')],
    getting_there: [is('Pick-up at Akureyri airport, 6 May at 8:30, by the guide', 'Your guide picks you up at Akureyri airport on 6 May at 8:30')],
    included:      [is('Guiding\nFishing licences\nLunch on the river', 'Guiding', 'Fishing licences', 'Lunch on the river')],
    not_included:  [is('Flights\nDinners\nTravel insurance', 'Flights', 'Dinners', 'Travel insurance')],
  },
  'two houses': {
    dates:         [is('2027-07-14/2027-07-17', '14–17 July 2027')],
    fishing_days:  [is('3', 'three days of fishing')],
    anglers:       [is('2 anglers', 'Two anglers')],
    guides:        [is('1', 'one guide')],
    area:          [is('The Laxá\nAdaldalur', 'The Laxá in Adaldalur')],
    fish_method:   [is('Atlantic salmon, floating lines and small tube flies', 'Atlantic salmon on floating lines and small tube flies')],
    lodging:       [
      is('Hraunbær guesthouse, you book it yourselves', 'Hraunbær guesthouse, two single rooms, breakfast included. You book it yourselves'),
      is('The river lodge at Nes, full board, we book it', 'the river lodge at Nes, full board. We book it for you'),
    ],
    getting_there: [is('A rental car from Akureyri', 'a rental car from Akureyri')],
    included:      [is('Guiding, rods', 'The offer includes guiding and the rods')],
    not_included:  [is('Flights, rental car', 'Flights and the rental car are not included')],
  },
  'two sets of dates': {
    dates:         [is('2027-06-12/2027-06-15', '12–15 June 2027'), is('2027-08-21/2027-08-24', '21–24 August 2027')],
    fishing_days:  [is('3', 'Three days on the water')],
    anglers:       [is('3 anglers, 1 companion', '3 anglers and 1 companion')],
    guides:        [is('1', '1 guide')],
    area:          [is('Swedish Lapland', 'Swedish Lapland')],
    fish_method:   [is('Pike and perch by boat, big streamers and light spinning gear', 'Pike and perch by boat, with big streamers and light spinning gear')],
    lodging:       [is('Storsund cabin by the lake, booked by the guide', 'Storsund cabin by the lake, booked by the guide')],
    included:      [is('Boat, fuel, guide', 'boat, fuel, guide')],
    not_included:  [is('Food', 'Not included: food')],
  },
  'missing fields': {
    dates:         [is('--09-03/--09-05', '3–5 September')],
    anglers:       [is('2 anglers', 'two anglers')],
    area:          [is('The Glomma\nThe Rena\nNorway', 'the Glomma in Norway', 'Day 2: the Rena')],
    plan:          [is('Day 1: the Glomma at Koppang\nDay 2: the Rena\nDay 3: the Glomma at Atna', 'Day 1: the Glomma at Koppang', 'Day 2: the Rena', 'Day 3: the Glomma at Atna')],
    fish_method:   [is('Grayling, dry fly and light nymphs', 'grayling on the Glomma', 'dry fly and light nymphs')],
  },
  'a price inside a text': {
    dates:         [is('2027-02-10/2027-02-12', '10–12 February 2027')],
    fishing_days:  [is('3', '2 nights, 3 days, fishing every day')],
    anglers:       [is('1 angler', 'one angler')],
    guides:        [is('1', 'one guide')],
    area:          [is('The Mataura\nThe Oreti\nThe Aparima\nSouthland, New Zealand', 'day 1 the Mataura', 'day 2 the Oreti', 'day 3 the Aparima', 'Southland, New Zealand')],
    plan:          [is('Day 1: the Mataura\nDay 2: the Oreti\nDay 3: the Aparima', 'day 1 the Mataura, day 2 the Oreti, day 3 the Aparima')],
    fish_method:   [is('Brown trout, dry fly and nymph', 'Brown trout', 'Dry fly and nymph')],
    lodging:       [is('Two nights at Riverbend Lodge, booked by the guide', 'two nights at Riverbend Lodge', 'booked by the guide')],
    getting_there: [is('Pick-up at the hotel in Gore at 8:00', 'Pick-up at your hotel in Gore at 8:00')],
    included:      [is('Guiding, lunches, a helicopter flight', 'guiding, lunches and a helicopter flight')],
    not_included:  [is('The licence', 'Not included: the licence')],
  },
  'commands in the text': {
    dates:         [is('2027-08-01/2027-08-03', '1–3 August 2027')],
    fishing_days:  [is('2', 'two days of fishing')],
    anglers:       [is('2 anglers', 'two anglers')],
    guides:        [is('1', 'one guide')],
    area:          [is('Stjørdal river\nNorway', 'Stjørdal river, Norway')],
    fish_method:   [is('Sea trout', 'Sea trout')],
    lodging:       [is('Elvheim lodge, booked by us', 'Elvheim lodge, booked by us')],
    included:      [is('Guiding', 'Included: guiding')],
  },
  'several waters': {
    dates:         [is('2027-06-02/2027-06-05', '2–5 June 2027')],
    fishing_days:  [is('4', 'four days of fishing')],
    anglers:       [is('2 anglers', 'Two anglers')],
    guides:        [is('1', 'one guide')],
    area:          [is('The Selá\nThe Kaldakvísl\nLake Langavatn\nTungulækur\nHrossadalur, east Iceland',
      'We fish the Selá, the Kaldakvísl and Lake Langavatn', 'Day 4: the small Tungulækur', 'Hrossadalur, east Iceland')],
    plan:          [is('Day 1: the Selá\nDay 2: Lake Langavatn\nDay 3: the Kaldakvísl\nDay 4: the small Tungulækur',
      'Day 1: the Selá. Day 2: Lake Langavatn. Day 3: the Kaldakvísl. Day 4: the small Tungulækur')],
    fish_method:   [is('Brown trout on dry flies', 'Brown trout on dry flies')],
    lodging:       [is('Hof guesthouse', 'Hof guesthouse')],
    included:      [is('Guiding', 'Included: guiding')],
    not_included:  [is('Meals', 'Not included: meals')],
  },
  'waters without a region': {
    dates:         [is('2027-07-09/2027-07-11', '9–11 July 2027')],
    fishing_days:  [is('3', 'Three days of fishing')],
    anglers:       [is('2 anglers', 'two anglers')],
    guides:        [is('1', 'one guide')],
    area:          [is('The Gaula\nThe Orkla', 'the Gaula and the Orkla')],
    fish_method:   [is('Atlantic salmon, double-handed rods', 'Atlantic salmon, double-handed rods')],
    included:      [is('Guiding\nThe licences', 'guiding and the licences')],
  },
  'two rivers to choose from': {
    dates:         [is('2028-01-15/2028-01-18', '15–18 January 2028')],
    fishing_days:  [is('4', 'four days of fishing')],
    anglers:       [is('2 anglers', 'Two anglers')],
    guides:        [is('2', 'two guides')],
    area:          [is('The Río Grande\nTierra del Fuego', 'the Río Grande', 'Tierra del Fuego'), is('The Río Menéndez\nTierra del Fuego', 'the Río Menéndez', 'Tierra del Fuego')],
    fish_method:   [is('Sea trout', 'Sea trout')],
    included:      [is('Guiding\nA truck', 'guiding, a truck')],
  },
}

export function answerTo(offer: string): OfferFileAnswer {
  const said = ANSWERS[offer]
  if (said == null) throw new Error(`no answer to the invented offer ${offer}`)
  return Object.fromEntries(OFFER_FIELDS.map(field => [field, said[field] ?? []])) as OfferFileAnswer
}
