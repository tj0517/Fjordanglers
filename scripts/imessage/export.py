#!/usr/bin/env python3
"""iMessage -> one file for the Import page of the panel (FA-A.13). Runs on a Mac, see README.md.

Reads ~/Library/Messages/chat.db read-only and writes one .json next to where it is run. It connects to
nothing, needs no password or key, and prints counts only, never names or text.
"""
import argparse
import json
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)


def when(value):
    """Nanoseconds since 2001 (seconds before macOS 10.13) -> UTC."""
    seconds = value / 1_000_000_000 if abs(value) > 10_000_000_000 else value
    return (APPLE_EPOCH + timedelta(seconds=seconds)).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def text_of(text, body):
    """The text column, or the text inside attributedBody, where newer macOS versions put it."""
    if text:
        return text
    if not body:
        return ""
    at = body.find(b"NSString")
    plus = body.find(b"+", at) if at != -1 else -1
    if plus == -1 or plus + 1 >= len(body):
        return ""
    at = plus + 1
    size = body[at]
    at += 1
    if size in (0x81, 0x82):  # the length does not fit in one byte: two or four bytes follow
        width = 2 if size == 0x81 else 4
        size = int.from_bytes(body[at:at + width], "little")
        at += width
    return body[at:at + size].decode("utf-8", errors="replace")


def kind_of(mime, uti, sticker):
    if sticker:
        return "sticker"
    if (uti or "") == "com.apple.coreaudio-format":
        return "voice"
    for start, kind in (("image/", "photo"), ("video/", "video"), ("audio/", "voice"), ("text/vcard", "contact"), ("text/x-vlocation", "location")):
        if (mime or "").startswith(start):
            return kind
    return "file"


def read(db):
    db.row_factory = sqlite3.Row
    columns = {r["name"] for r in db.execute("pragma table_info(message)")}
    body = "m.attributedBody" if "attributedBody" in columns else "null"

    people = {}
    for row in db.execute("select j.chat_id, h.id from chat_handle_join j join handle h on h.rowid = j.handle_id order by h.id"):
        people.setdefault(row["chat_id"], []).append(row["id"])
    files = {}
    for row in db.execute(
        "select j.message_id, a.mime_type, a.uti, a.is_sticker from message_attachment_join j join attachment a on a.rowid = j.attachment_id order by a.rowid"
    ):
        files.setdefault(row["message_id"], []).append(kind_of(row["mime_type"], row["uti"], row["is_sticker"]))

    # The same person by iMessage and by SMS is two chats with one identifier: one conversation.
    conversations = {}
    seen = set()
    rows = db.execute(
        f"""select c.rowid as chat_id, c.chat_identifier, c.display_name, c.style, m.rowid as message_id, m.guid, m.date,
                   m.is_from_me, m.text, {body} as body, h.id as sender
              from message m
              join chat_message_join j on j.message_id = m.rowid
              join chat c on c.rowid = j.chat_id
              left join handle h on h.rowid = m.handle_id
             where m.item_type = 0 and m.associated_message_type = 0
             order by m.date, m.rowid"""
    )
    for row in rows:
        if row["guid"] in seen:
            continue
        # U+FFFC stands for an attachment inside the text.
        text = text_of(row["text"], row["body"]).replace("\ufffc", "").strip()
        media = files.get(row["message_id"], [])
        if not text and not media:
            continue
        seen.add(row["guid"])
        key = row["chat_identifier"]
        others = people.get(row["chat_id"], [])
        chat = conversations.setdefault(
            key,
            {"id": key, "title": row["display_name"] or (", ".join(others) if others else key), "isGroup": False, "participants": [], "messages": []},
        )
        chat["isGroup"] = chat["isGroup"] or row["style"] == 43 or len(others) > 1
        chat["participants"] = sorted(set(chat["participants"]) | set(others or [key]))
        chat["messages"].append(
            {
                "id": row["guid"], "at": when(row["date"]), "fromMe": bool(row["is_from_me"]),
                "author": "" if row["is_from_me"] else (row["sender"] or (others[0] if len(others) == 1 else "")),
                "text": text, "media": media,
            }
        )
    return list(conversations.values())


def main():
    parser = argparse.ArgumentParser(description="Writes your iMessage conversations to one file for the Import page.")
    parser.add_argument("--db", default=str(Path.home() / "Library/Messages/chat.db"), help="another chat.db (default: yours)")
    parser.add_argument("--out", default="imessage-export.json", help="the file to write (default: %(default)s)")
    args = parser.parse_args()

    source = Path(args.db).expanduser().resolve()
    try:
        db = sqlite3.connect(f"{source.as_uri()}?mode=ro", uri=True)
        conversations = read(db)
        db.close()
    except sqlite3.OperationalError as error:
        sys.exit(f"Cannot read {source}: {error}\nGive Terminal Full Disk Access (see README.md), then try again.")

    out = Path(args.out).expanduser()
    out.write_text(json.dumps({"format": "fjordanglers-imessage", "version": 1, "conversations": conversations}, ensure_ascii=False), encoding="utf-8")
    out.chmod(0o600)
    print(f"{len(conversations)} conversations, {sum(len(c['messages']) for c in conversations)} messages -> {out.resolve()}")


if __name__ == "__main__":
    main()
