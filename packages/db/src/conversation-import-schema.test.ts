/**
 * FA-A.37 — what the database holds about conversations from screenshots and inquiries without an e-mail
 * (migration 20261225120000_fa_a37_screens_and_new_inquiry.sql), whoever writes. Straight to the local
 * Postgres with psql (the setup file refuses any other database); every case is one transaction that is
 * rolled back. All people are invented.
 */
import { describe, expect, it } from 'vitest'
import { localPsql } from './testing/guide-facts'

const ID = 'a3700000-0000-4000-8000-000000000001'
const NEW = 'a3700000-0000-4000-8000-000000000002'
const run = (statements: string) => localPsql(`begin; ${statements} rollback;`)
const lines = (out: string) => out.split('\n')

/** The two seed accounts of the team. */
const ADDER = `(select id from auth.users where email = 'staff@seed.test')`
const OTHER = `(select id from auth.users where email = 'admin@seed.test')`

const inquiry = (columns: string, values: string, id = ID) =>
  `insert into public.inquiries (id, angler_name, ${columns}) values ('${id}', 'Anna Example', ${values});`
const INQUIRY = inquiry('angler_email, created_at', `'fa-a37@example.test', '2026-12-01T10:00:00Z'`)

const TWO = `'[{"from":"client","at":"2026-12-10T10:00:00Z","text":"Is the 10th free?"},{"from":"us","at":"2026-12-10T10:05:00Z","text":"Yes, it is."}]'`
const CLIENT_ONLY = `'[{"from":"client","at":"2026-12-10T10:00:00Z","text":"Is the 10th free?"}]'`
const add = (messages = TWO, known = `'{}'`, actor = ADDER) =>
  `select public.add_conversation_messages('${ID}', ${actor}, 'whatsapp', ${messages}, ${known});`
const create = (args: string, id = NEW) =>
  `select public.create_inquiry_from_panel(p_id => '${id}', p_actor => ${ADDER}, p_name => 'Bo Sample', ${args});`
const count = (id = ID) => `select (select count(*) from public.inquiries where id = '${id}')
  || ' ' || (select count(*) from public.messages where inquiry_id = '${id}')
  || ' ' || (select count(*) from public.inquiry_events where inquiry_id = '${id}');`
/** Makes the n-th event insert of the transaction fail. */
const failOnEvent = (type: string) => `
  create function pg_temp.boom() returns trigger language plpgsql as $f$ begin raise exception 'boom'; end $f$;
  create trigger boom before insert on public.inquiry_events for each row when (new.type = '${type}') execute function pg_temp.boom();`

describe('every inquiry has a contact', () => {
  it.each([
    ['only an e-mail', 'angler_email', `'a@example.test'`],
    ['only a phone', 'angler_phone', `'+48 600 000 000'`],
    ['only an Instagram name', 'angler_instagram', `'anna.example'`],
  ])('%s is enough', (_what, column, value) => {
    expect(run(inquiry(column, value)).err).toBe('')
  })

  it.each([
    ['nothing at all', 'angler_email', 'null'],
    ['blank strings', 'angler_email, angler_phone', `'', '  '`],
    ['a tab and a line break', 'angler_email, angler_phone', `E'\\t', E'\\n'`],
  ])('RED: %s is refused', (_what, columns, values) => {
    const r = run(inquiry(columns, values))
    expect(r.ok).toBe(false)
    expect(r.err).toContain('inquiries_one_contact')
  })

  it.each([`''`, `' '`, `'@anna'`, `'Anna'`, `'anna example'`])('RED: %s is not an Instagram name', name => {
    const r = run(inquiry('angler_email, angler_instagram', `'a@example.test', ${name}`))
    expect(r.ok).toBe(false)
    expect(r.err).toContain('inquiries_angler_instagram_format')
  })

  it('RED: the last contact cannot be taken away later', () => {
    const r = run(`${INQUIRY} update public.inquiries set angler_email = null where id = '${ID}';`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('inquiries_one_contact')
  })
})

describe('add_conversation_messages', () => {
  it('stores each message with its event, real time and channel, and one line about who added them', () => {
    const r = run(`${INQUIRY}${add()}
      select direction, counterpart, channel, status, coalesce(drafted_by, '-'), occurred_at at time zone 'utc' from public.messages where inquiry_id = '${ID}' order by occurred_at;
      select e.type, e.actor_kind, coalesce(e.actor_id, '-'), e.source, e.channel, (m.occurred_at = e.occurred_at)
        from public.inquiry_events e join public.messages m on m.id = e.message_id where e.inquiry_id = '${ID}' order by e.occurred_at;
      select type, actor_id = ${ADDER}::text, source, payload from public.inquiry_events where inquiry_id = '${ID}' and message_id is null;
      select last_contact_at at time zone 'utc', status from public.inquiries where id = '${ID}';`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual([
      '2',
      'inbound|angler|whatsapp|received|-|2026-12-10 10:00:00',
      'outbound|angler|whatsapp|sent|admin|2026-12-10 10:05:00',
      'message.received|angler|-|import|whatsapp|t',
      'message.sent|admin|-|import|whatsapp|t',
      'conversation.added|t|app|{"channel": "whatsapp", "messages": 2}',
      '2026-12-10 10:05:00|new',
    ])
  })

  it('RED: another message is there by now → FA409, nothing stored', () => {
    const r = run(`${INQUIRY}${add()}${add()}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('FA409')
  })

  it('goes on when every message with the client is known; drafts and the guide do not count', () => {
    const r = run(`${INQUIRY}
      insert into public.messages (inquiry_id, channel, direction, counterpart, body, status) values
        ('${ID}', 'email', 'outbound', 'angler', 'a draft', 'draft'), ('${ID}', 'email', 'inbound', 'guide', 'from the guide', 'received');
      ${add()} ${add(CLIENT_ONLY, `(select array_agg(id) from public.messages where inquiry_id = '${ID}')`)}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['2', '1'])
  })

  it('RED: a failure at the last event leaves no message, no event', () => {
    const r = run(`${INQUIRY}${failOnEvent('conversation.added')} savepoint s;
      do $$ begin perform public.add_conversation_messages('${ID}', ${ADDER}, 'whatsapp', ${TWO}, '{}'); exception when others then raise notice 'refused: %', sqlerrm; end $$;
      ${count()}`)
    expect(r.err).toContain('refused: boom')
    expect(r.out).toBe('1 0 0')
  })

  it.each([
    ['no messages', `'[]'`, 'expected 1 to 500 messages'],
    ['a blank text', `'[{"from":"client","at":"2026-12-10T10:00:00Z","text":"  "}]'`, 'its author, time and text'],
    ['no time', `'[{"from":"client","text":"hi"}]'`, 'its author, time and text'],
    ['another author', `'[{"from":"guide","at":"2026-12-10T10:00:00Z","text":"hi"}]'`, 'its author, time and text'],
    ['a message from the future', `'[{"from":"client","at":"2126-12-10T10:00:00Z","text":"hi"}]'`, 'from the future'],
  ])('RED: %s is refused', (_what, messages, reason) => {
    const r = run(`${INQUIRY}${add(messages)}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain(reason)
  })

  const unread = (who: string) => `select coalesce((select seen_through >= (select max(created_at) from public.messages where inquiry_id = '${ID}' and direction = 'inbound')
    from public.inquiry_read_marks where inquiry_id = '${ID}' and user_id = ${who}), false);`
  const READ_ALL = `insert into public.inquiry_read_starts (user_id, started_at) values (${ADDER}, '2026-12-20') on conflict (user_id) do update set started_at = excluded.started_at;`

  it('read for the person who added them, not for the other one', () => {
    const r = run(`${READ_ALL}${INQUIRY}${add()}${unread(ADDER)}${unread(OTHER)}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['2', 't', 'f'])
  })

  it('a message that already waited for that person keeps its dot', () => {
    const r = run(`${READ_ALL}${INQUIRY}
      insert into public.messages (id, inquiry_id, channel, direction, counterpart, body, status) values ('${NEW}', '${ID}', 'email', 'inbound', 'angler', 'new mail', 'received');
      ${add(TWO, `'{${NEW}}'`)}${unread(ADDER)}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['2', 'f'])
  })
})

describe('create_inquiry_from_panel', () => {
  const state = `select status, angler_email is null, angler_instagram, party_size is null, source, created_at at time zone 'utc' from public.inquiries where id = '${NEW}';
    select string_agg(type, ' ' order by type) from public.inquiry_events where inquiry_id = '${NEW}';`
  const FROM_SCREENS = (messages: string) => `p_instagram => 'bo.sample', p_received_at => '2026-12-10T10:00:00Z', p_channel => 'instagram', p_messages => ${messages}`

  it('with a reply from us it starts in Collecting info, dated by the first message', () => {
    const r = run(`${create(FROM_SCREENS(TWO))}${state}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['t', 'qualifying|t|bo.sample|t|manual|2026-12-10 10:00:00',
      'conversation.added inquiry.created message.received message.sent status.changed'])
  })

  it('with only the client writing it starts in New', () => {
    const r = run(`${create(FROM_SCREENS(CLIENT_ONLY))}${state}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['t', 'new|t|bo.sample|t|manual|2026-12-10 10:00:00', 'conversation.added inquiry.created message.received'])
  })

  it('typed by hand: New, no messages', () => {
    const r = run(`${create(`p_phone => '+48600000000', p_message => 'We are two'`)}${count(NEW)} select status from public.inquiries where id = '${NEW}';`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['t', '1 0 1', 'new'])
  })

  it('the same form twice makes one inquiry', () => {
    const r = run(`${create(FROM_SCREENS(TWO))}${create(FROM_SCREENS(TWO))}${count(NEW)}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual(['t', 'f', '1 2 5'])
  })

  it.each(['message.sent', 'status.changed'])('RED: a failure at %s leaves no inquiry', type => {
    const r = run(`${failOnEvent(type)}
      do $$ begin perform public.create_inquiry_from_panel(p_id => '${NEW}', p_actor => ${ADDER}, p_name => 'Bo Sample', ${FROM_SCREENS(TWO)}); exception when others then raise notice 'refused: %', sqlerrm; end $$;
      ${count(NEW)}`)
    expect(r.err).toContain('refused: boom')
    expect(r.out).toBe('0 0 0')
  })

  it('RED: no contact is refused here too', () => {
    const r = run(create(`p_email => ' '`))
    expect(r.ok).toBe(false)
    expect(r.err).toContain('inquiries_one_contact')
  })
})

describe('set_inquiry_email', () => {
  const set = (email: string) => `select public.set_inquiry_email('${ID}', ${ADDER}, '${email}');`
  it('adds an e-mail with its event, which does not carry the address', () => {
    const r = run(`${inquiry('angler_instagram', `'anna.example'`)}${set('anna@example.test')}
      select angler_email from public.inquiries where id = '${ID}'; select type, payload from public.inquiry_events where inquiry_id = '${ID}';`)
    expect(r.err).toBe('')
    expect(lines(r.out).slice(-2)).toEqual(['anna@example.test', 'inquiry.contact_added|{"field": "email"}'])
  })
  it('RED: an e-mail that is there is never replaced', () => {
    const r = run(`${INQUIRY}${set('other@example.test')}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain('FA409')
  })
})

describe('find_client_inquiries', () => {
  const find = (args: string) => `select inquiry_id, by_phone, by_email, by_instagram, other_instagram, coalesce(name_match, '-'), shared_texts
    from public.find_client_inquiries(${args}) where inquiry_id in ('${ID}', '${NEW}');`
  const PEOPLE = `${inquiry('angler_email, angler_phone, angler_instagram', `'anna_k@example.test', '601 234 567', 'anna.example'`)}
    ${inquiry('angler_email', `'annaxk@example.test'`, NEW)}`

  it.each([
    ['a phone typed another way', `p_phones => '{+48 601-234-567}'`, `${ID}|t|f|f|f|-|0`],
    ['an e-mail in other letters; _ is not a wildcard', `p_emails => '{ANNA_K@example.test}'`, `${ID}|f|t|f|f|-|0`],
    ['an Instagram name', `p_instagrams => '{anna.example}'`, `${ID}|f|f|t|f|-|0`],
    ['% matches nobody', `p_emails => '{%}', p_instagrams => '{%}', p_phones => '{%}', p_names => '{%}', p_texts => '{%%%%%%%%%%%%%%%%%%%%}'`, ''],
    ['nothing read matches nobody', '', ''],
  ])('%s', (_what, args, found) => {
    const r = run(`${PEOPLE}${find(args)}`)
    expect(r.err).toBe('')
    expect(r.out).toBe(found)
  })

  it('a name together with a text that stands in the conversation', () => {
    const r = run(`${PEOPLE}
      insert into public.messages (inquiry_id, channel, direction, counterpart, body, status) values ('${ID}', 'whatsapp', 'inbound', 'angler', E'Hello,\\nis the 10th still free?', 'received');
      ${find(`p_names => '{Anna Example}', p_texts => '{Hello, is the 10th STILL free?}'`)}`)
    expect(r.err).toBe('')
    expect(lines(r.out)).toEqual([`${ID}|f|f|f|f|full|1`, `${NEW}|f|f|f|f|full|0`])
  })
})

describe('who may call them', () => {
  const CALLS = {
    find_client_inquiries:      `select * from public.find_client_inquiries();`,
    add_conversation_messages:  add().replaceAll(ADDER, 'null'),
    create_inquiry_from_panel:  create(`p_phone => '+48600000000'`).replaceAll(ADDER, 'null'),
    set_inquiry_email:          `select public.set_inquiry_email('${ID}', null, 'a@example.test');`,
    write_conversation_messages: `select public.write_conversation_messages('${ID}', null, 'sms', ${TWO}, now());`,
    mark_inquiry_seen:          `select public.mark_inquiry_seen('${ID}', null, now());`,
    phone_digits:               `select public.phone_digits('1');`,
    conversation_text:          `select public.conversation_text('1');`,
    name_words:                 `select public.name_words('1');`,
  }
  it.each(['anon', 'authenticated'].flatMap(role => Object.entries(CALLS).map(([name, call]) => [role, name, call])))('RED: %s may not call %s', (role, name, call) => {
    const r = run(`set local role ${role}; ${call}`)
    expect(r.ok).toBe(false)
    expect(r.err).toContain(`permission denied for function ${name}`)
  })

  it('every one of them has a fixed search_path and runs with the caller\'s rights', () => {
    const r = run(`select count(*), bool_and(proconfig @> array['search_path=""']), bool_or(prosecdef) from pg_proc
      where pronamespace = 'public'::regnamespace and proname in (${Object.keys(CALLS).map(n => `'${n}'`).join(',')});`)
    expect(r.out).toBe('9|t|f')
  })
})
