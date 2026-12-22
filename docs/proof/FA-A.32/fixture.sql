-- FA-A.32: sample rows for the before/after screenshots. LOCAL LANE DATABASE ONLY, never prod.
-- Everything here is invented. Re-runnable: the ids are fixed, and it starts by removing its own rows.
begin;
delete from inquiries where id::text like 'a3200000-%';
delete from archive_conversations where id::text like 'a3200000-%';
delete from archive_imports where id::text like 'a3200000-%';
delete from guides where id::text like 'a3200000-%';

insert into guides (id, full_name, country, languages, fish_expertise) values
  ('a3200000-0000-4000-8000-0000000000a1', 'Josh Sample', 'New Zealand', '{}', '{}'),
  ('a3200000-0000-4000-8000-0000000000a2', 'Einar Sample', 'Iceland', '{}', '{}');

insert into inquiries (id, angler_name, angler_email, angler_phone, status, message, trip_country, party_size, trip_length, requested_dates, postponed_until, postponed_from, assigned_guide_id, created_at, deposit_paid_at) values
  ('a3200000-0000-4000-8000-000000000001', 'John Smith', 'john.smith@example.com', '+1 555 010 0199', 'offer_presented',
   'Hi, two of us would like to fish the Tongariro for three days in February. We are intermediate fly fishers and have our own waders.',
   'New Zealand', 2, '2-3', '{2027-02-10,2027-02-12}', null, null, 'a3200000-0000-4000-8000-0000000000a1', now() - interval '9 days', null),
  ('a3200000-0000-4000-8000-000000000002', 'Maria Example', 'maria@example.com', null, 'new',
   'Is there any availability for a salmon day near Reykjavik in July?', 'Iceland', 1, '1', '{2027-07-08}', null, null, null, now() - interval '35 minutes', null),
  ('a3200000-0000-4000-8000-000000000003', 'Peter Sample', 'peter@example.com', null, 'qualifying', 'Four friends, sea trout, first week of May.',
   'Norway', 4, '4-7', '{2027-05-03}', null, null, null, now() - interval '6 days', null),
  ('a3200000-0000-4000-8000-000000000004', 'Anna Placeholder', 'anna@example.com', null, 'postponed', 'Thinking about next year.',
   'Chile', 2, '7+', null, '2027-03-01', 'qualifying', null, now() - interval '20 days', null),
  ('a3200000-0000-4000-8000-000000000005', 'Liam Testcase', 'liam@example.com', '+44 7700 900123', 'paid', 'We confirmed the dates with the guide.',
   'New Zealand', 2, '2-3', '{2027-01-14,2027-01-16}', null, null, 'a3200000-0000-4000-8000-0000000000a1', now() - interval '30 days', now() - interval '3 days');

insert into messages (inquiry_id, channel, direction, counterpart, status, body, occurred_at, created_at) values
  ('a3200000-0000-4000-8000-000000000001','email','outbound','angler','sent', E'Hi John,\n\nThanks for writing. February is a good month on the Tongariro. Would you like to fish from a base in Taupō or move between rivers?\n\nTymon', now() - interval '8 days', now() - interval '8 days'),
  ('a3200000-0000-4000-8000-000000000001','email','inbound','angler','received', 'Taupō works for us. We would like three full days, 10 to 12 February if possible.', now() - interval '7 days', now() - interval '7 days'),
  ('a3200000-0000-4000-8000-000000000001','whatsapp','outbound','guide','sent', 'Josh, are you free 10–12 February for two anglers, three full days?', now() - interval '6 days', now() - interval '6 days'),
  ('a3200000-0000-4000-8000-000000000001','whatsapp','inbound','guide','received', 'Yes, all three days are free.', now() - interval '6 days' + interval '2 hours', now() - interval '6 days' + interval '2 hours'),
  ('a3200000-0000-4000-8000-000000000001','email','outbound','angler','sent', E'Hi John,\n\nJosh is free on 10–12 February. The price for two anglers and three full days is 3,960 NZD, with a deposit of 990 NZD to book.\n\nTymon', now() - interval '4 days', now() - interval '4 days'),
  ('a3200000-0000-4000-8000-000000000003','email','outbound','angler','sent', 'Hi Peter, which part of Norway are you flying into?', now() - interval '5 days', now() - interval '5 days'),
  ('a3200000-0000-4000-8000-000000000003','email','inbound','angler','received', 'We land in Bergen. Is the first week of May too early?', now() - interval '3 hours', now() - interval '3 hours');

insert into inquiry_ai_summaries (inquiry_id, headline, details, written_at, read_at, trip_location, trip_party_size, trip_days) values
  ('a3200000-0000-4000-8000-000000000001', 'Dwóch wędkarzy, 3 dni na Tongariro w lutym; oferta wysłana, czekamy na decyzję.',
   '{"agreed":["10–12 lutego 2027","baza w Taupō","przewodnik Josh ma wolne terminy"],"missing":["kto kupuje licencję","rozmiary butów"],"next_step":"Zapytać, czy oferta pasuje i czy wysłać link do wpłaty."}', now(), now(), 'Taupō', 2, 3),
  ('a3200000-0000-4000-8000-000000000003', 'Czterech znajomych, troć w Norwegii w maju; pyta, czy pierwszy tydzień to nie za wcześnie.', '{"agreed":[],"missing":["dokładne daty"],"next_step":"Odpowiedzieć na pytanie o termin."}', now(), now(), 'Bergen', 4, 5);

insert into inquiry_events (inquiry_id, type, from_status, to_status, actor_kind, actor_id, channel, source, payload, occurred_at) values
  ('a3200000-0000-4000-8000-000000000001','inquiry.created',null,null,'angler',null,null,'app','{}', now() - interval '9 days'),
  ('a3200000-0000-4000-8000-000000000001','message.sent',null,null,'admin','9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01','email','app','{}', now() - interval '8 days'),
  ('a3200000-0000-4000-8000-000000000001','status.changed','new','qualifying','system',null,null,'app','{}', now() - interval '7 days'),
  ('a3200000-0000-4000-8000-000000000001','status.changed','qualifying','waiting_guide','admin','9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',null,'app','{}', now() - interval '6 days'),
  ('a3200000-0000-4000-8000-000000000001','status.changed','waiting_guide','offer_presented','admin','9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a01',null,'app','{}', now() - interval '4 days');

insert into offers (id, inquiry_id, guide_id, status) values
  ('a3200000-0000-4000-8000-0000000000b1','a3200000-0000-4000-8000-000000000001','a3200000-0000-4000-8000-0000000000a1','draft');
insert into offer_options (offer_id, label, price_cents, currency, date_from, date_to, party_size, guide_price_cents, deposit_cents, trip_days) values
  ('a3200000-0000-4000-8000-0000000000b1','Full day',396000,'NZD','2027-02-10','2027-02-12',2,297000,99000,3);

insert into guide_field_values (guide_id, field_key, value, state, source_kind, source_ref, source_quote, decided_by, decided_at) values
  ('a3200000-0000-4000-8000-0000000000a1','name','"Josh Sample"','confirmed','person',null,null,'9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',now() - interval '5 days'),
  ('a3200000-0000-4000-8000-0000000000a1','country','"New Zealand"','confirmed','person',null,null,'9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',now() - interval '5 days'),
  ('a3200000-0000-4000-8000-0000000000a1','cooperation_status','"active"','confirmed','person',null,null,'9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',now() - interval '5 days'),
  ('a3200000-0000-4000-8000-0000000000a1','base','"Taupō"','proposed','conversation','sample:1','I live in Taupō, ten minutes from the river',null,null),
  ('a3200000-0000-4000-8000-0000000000a1','languages','["English"]','proposed','conversation','sample:2','English only, sorry',null,null),
  ('a3200000-0000-4000-8000-0000000000a1','max_anglers','3','proposed','conversation','sample:3','Three in the boat is the maximum',null,null),
  ('a3200000-0000-4000-8000-0000000000a2','country','"Iceland"','proposed','old_column','guides.country',null,null,null);

insert into guide_price_entries (id, guide_id, name, currency, state, source_kind, source_ref, source_quote, decided_by, decided_at, days) values
  ('a3200000-0000-4000-8000-0000000000c1','a3200000-0000-4000-8000-0000000000a1','Full day','NZD','confirmed','person',null,null,'9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',now() - interval '5 days',1),
  ('a3200000-0000-4000-8000-0000000000c2','a3200000-0000-4000-8000-0000000000a1','Half day','NZD','proposed','conversation','sample:4','Half days are 650 for two',null,null,1);
insert into guide_price_entry_prices (entry_id, anglers, price_cents) values
  ('a3200000-0000-4000-8000-0000000000c1',2,99000),('a3200000-0000-4000-8000-0000000000c1',3,115000),('a3200000-0000-4000-8000-0000000000c2',2,65000);
insert into guide_areas (guide_id, name, shape) values
  ('a3200000-0000-4000-8000-0000000000a1','Tongariro', st_geomfromtext('MULTIPOLYGON(((175.7 -39.05,175.95 -39.05,175.95 -38.85,175.7 -38.85,175.7 -39.05)))',4326));

insert into archive_imports (id, file_name, channel, status, imported_by, conversations, messages, new_messages, finished_at) values
  ('a3200000-0000-4000-8000-0000000000d1','WhatsApp chat sample.zip','whatsapp','done','9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03',1,3,3,now());
insert into archive_conversations (id, channel, match_key, title, message_count, first_at, last_at) values
  ('a3200000-0000-4000-8000-0000000000e1','whatsapp','sample:unknown','+64 555 0101',3,now() - interval '40 days',now() - interval '38 days');
insert into archive_import_conversations (import_id, conversation_id, messages, new_messages) values
  ('a3200000-0000-4000-8000-0000000000d1','a3200000-0000-4000-8000-0000000000e1',3,3);
insert into archive_messages (conversation_id, import_id, author, direction, occurred_at, position, body, dedup_key) values
  ('a3200000-0000-4000-8000-0000000000e1','a3200000-0000-4000-8000-0000000000d1','+64 555 0101','inbound',now() - interval '40 days',1,'Hey, still looking for guides around Rotorua?','sample:1'),
  ('a3200000-0000-4000-8000-0000000000e1','a3200000-0000-4000-8000-0000000000d1','FjordAnglers','outbound',now() - interval '39 days',2,'Yes, what do you charge for a full day?','sample:2'),
  ('a3200000-0000-4000-8000-0000000000e1','a3200000-0000-4000-8000-0000000000d1','+64 555 0101','inbound',now() - interval '38 days',3,'Around 900 for two.','sample:3');
commit;
