"""An invented chat.db with the tables the iMessage script reads."""
import sqlite3
import sys
from datetime import datetime, timezone

EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)


def at(minute):
    return int((datetime(2026, 9, 7, 8, minute, tzinfo=timezone.utc) - EPOCH).total_seconds()) * 1_000_000_000


def attributed(text):
    raw = text.encode()
    size = bytes([len(raw)]) if len(raw) < 0x80 else b"\x81" + len(raw).to_bytes(2, "little")
    return b"\x04\x0bstreamtyped\x81\xe8\x03\x84\x01@\x84\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92\x84\x84\x84\x08NSString\x01\x94\x84\x01+" + size + raw + b"\x86\x84\x02iI"


db = sqlite3.connect(sys.argv[1])
db.executescript("""
create table handle (rowid integer primary key, id text);
create table chat (rowid integer primary key, chat_identifier text, display_name text, style integer);
create table chat_handle_join (chat_id integer, handle_id integer);
create table message (rowid integer primary key, guid text, text text, attributedBody blob, handle_id integer, date integer,
                      is_from_me integer, item_type integer default 0, associated_message_type integer default 0);
create table chat_message_join (chat_id integer, message_id integer);
create table attachment (rowid integer primary key, mime_type text, uti text, is_sticker integer);
create table message_attachment_join (message_id integer, attachment_id integer);
insert into handle values (1, '+64211234567'), (2, 'ann@example.com'), (3, '+64211234567');
insert into chat values (1, '+64211234567', '', 45), (2, 'chat900', 'Trip', 43), (3, '+64211234567', '', 45);
insert into chat_handle_join values (1, 1), (2, 1), (2, 2), (3, 3);
insert into attachment values (1, 'image/heic', 'public.heic', 0);
insert into message_attachment_join values (4, 1);
""")
rows = [
    (1, "G1", "Kia ora", None, 1, at(15), 0, 0, 0, 1),
    (2, "G2", None, attributed("Zażółć 🎣"), 0, at(16), 1, 0, 0, 1),
    (3, "G3", None, attributed("ż" * 150), 0, at(17), 1, 0, 0, 1),
    (4, "G4", "\ufffc", None, 1, at(18), 0, 0, 0, 1),
    (5, "G5", "by SMS", None, 3, at(19), 0, 0, 0, 3),
    (6, "G6", "Hi all", None, 2, at(20), 0, 0, 0, 2),
    (7, "G7", "Liked a message", None, 1, at(21), 0, 0, 2001, 1),
    (8, "G8", None, None, 1, at(22), 0, 1, 0, 2),
]
for *row, chat in rows:
    db.execute("insert into message values (?,?,?,?,?,?,?,?,?)", row)
    db.execute("insert into chat_message_join values (?,?)", (chat, row[0]))
db.commit()
