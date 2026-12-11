#!/usr/bin/env python3
"""
Extracts chapter-level Bible authorship from Bible authors.csv + Bible authors part 2.csv
and verse/span-level Book of Mormon authorship from the uploaded DOCX.
"""
import csv
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES_DIR = ROOT / "data-sources"
DATA_DIR = ROOT / "public" / "data"

OSIS_TO_NAME = {
    "Gen": "Genesis", "Exod": "Exodus", "Lev": "Leviticus", "Num": "Numbers", "Deut": "Deuteronomy",
    "Josh": "Joshua", "Judg": "Judges", "Ruth": "Ruth", "1Sam": "1 Samuel", "2Sam": "2 Samuel",
    "1Kgs": "1 Kings", "2Kgs": "2 Kings", "1Chr": "1 Chronicles", "2Chr": "2 Chronicles",
    "Ezra": "Ezra", "Neh": "Nehemiah", "Esth": "Esther", "Job": "Job", "Ps": "Psalms",
    "Prov": "Proverbs", "Eccl": "Ecclesiastes", "Song": "Song of Solomon", "Isa": "Isaiah",
    "Jer": "Jeremiah", "Lam": "Lamentations", "Ezek": "Ezekiel", "Dan": "Daniel",
    "Hos": "Hosea", "Joel": "Joel", "Amos": "Amos", "Obad": "Obadiah", "Jonah": "Jonah",
    "Mic": "Micah", "Nah": "Nahum", "Hab": "Habakkuk", "Zeph": "Zephaniah", "Hag": "Haggai",
    "Zech": "Zechariah", "Mal": "Malachi",
    "Matt": "Matthew", "Mark": "Mark", "Luke": "Luke", "John": "John", "Acts": "Acts",
    "Rom": "Romans", "1Cor": "1 Corinthians", "2Cor": "2 Corinthians", "Gal": "Galatians",
    "Eph": "Ephesians", "Phil": "Philippians", "Col": "Colossians", "1Thess": "1 Thessalonians",
    "2Thess": "2 Thessalonians", "1Tim": "1 Timothy", "2Tim": "2 Timothy", "Titus": "Titus",
    "Phlm": "Philemon", "Heb": "Hebrews", "Jas": "James", "1Pet": "1 Peter", "2Pet": "2 Peter",
    "1John": "1 John", "2John": "2 John", "3John": "3 John", "Jude": "Jude", "Rev": "Revelation",
}

BOM_SPEAKER_DISPLAY = {
    "Nephi 1": "Nephi (Son of Lehi)",
    "Nephi 2": "Nephi (Son of Helaman)",
    "Alma 1": "Alma the Elder",
    "Alma 2": "Alma the Younger",
    "Moroni 1": "Captain Moroni",
    "Moroni 2": "Moroni (Son of Mormon)",
    "Ammon 1": "Ammon (Explorer)",
    "Ammon 2": "Ammon (Son of Mosiah)",
    "Benjamin": "King Benjamin",
    "Terrestrial Christ": "Jesus Christ (3 Nephi)",
    "Revelatory Godhead": "Voice of God (Revelation)",
    "Celestial Beings": "Angels (Celestial Beings)",
    "Lamonis Father": "King Lamoni's Father",
    "King Benjamins People": "King Benjamin's People",
    "Jarom": "Jarom",
    "Mormon": "Mormon",
}

BIBLE_WRITER_DISPLAY = {
    "Asaph (Levite)": "Asaph",
    "James (Brother of Jesus)": "James",
    "John Mark": "Mark",
    "John the Apostle": "John",
    "Simon Peter": "Peter",
    "Samuel, Gad, Nathan": "Samuel, Gad & Nathan",
}


def build_bible_authors():
    people = {}
    with open(SOURCES_DIR / "Bible authors part 2.csv", "r", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            people[row["personLookup"]] = row["displayTitle"] or row["name"]

    ot_books = json.loads((DATA_DIR / "kjv-old-testament.json").read_text(encoding="utf-8"))
    nt_books = json.loads((DATA_DIR / "kjv-new-testament.json").read_text(encoding="utf-8"))
    all_bible = ot_books + nt_books

    chap_lookup = {}
    with open(SOURCES_DIR / "Bible authors.csv", "r", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            bname = OSIS_TO_NAME[row["book"].strip()]
            ch = int(row["chapterNum"])
            w = row["writer"].strip()
            if not w:
                wname = "Unnamed Psalmists"
            else:
                raw_name = ", ".join(people[x.strip()] for x in w.split(",") if x.strip())
                wname = BIBLE_WRITER_DISPLAY.get(raw_name, raw_name)
            chap_lookup[(bname, ch)] = wname

    chapters_by_book = {}
    writers_order = []
    seen_writers = set()

    for b in all_bible:
        bname = b["name"]
        ch_list = []
        for ch_idx in range(1, len(b["chapters"]) + 1):
            wname = chap_lookup[(bname, ch_idx)]
            ch_list.append(wname)
            if wname not in seen_writers:
                seen_writers.add(wname)
                writers_order.append(wname)
        chapters_by_book[bname] = ch_list

    out = {"writers": writers_order, "chapters": chapters_by_book}
    out_path = DATA_DIR / "bible-authors.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {out_path} ({len(writers_order)} writers, {sum(len(v) for v in chapters_by_book.values())} chapters)")


def clean_speaker(name: str) -> str:
    name = name.strip()
    return BOM_SPEAKER_DISPLAY.get(name, name)


def build_bom_authors():
    bom_books = json.loads((DATA_DIR / "book-of-mormon.json").read_text(encoding="utf-8"))

    with zipfile.ZipFile(SOURCES_DIR / "bom-by-authors-single-file-corrected-copy-revised-june-6-2016-for-web-2013-version.docx") as z:
        root = ET.fromstring(z.read("word/document.xml"))
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paras = ["".join(t.text or "" for t in p.findall(".//w:t", ns)).strip() for p in root.findall(".//w:p", ns)]
        paras = [p for p in paras if p]

    cur_writer = None
    cur_speaker = None
    token_re = re.compile(r"\{([^\{\}]+)\{|\}\}|\[([^\[\]]+)\[|\]\]")

    verse_data = {}
    plate_writers_order = []
    seen_writers = set()
    speakers_word_counts = {}

    for p in paras:
        m = re.match(r"^<(\d+),([^,]+),(\d+),(\d+),?>(.*)$", p)
        assert m, f"Unexpected paragraph: {p[:80]}"
        _, book, ch, v, rest = m.groups()
        book = book.strip()
        ch, v = int(ch), int(v)
        is_verse = book != "Intro" and ch > 0 and v > 0

        spans = []
        verse_writer = cur_writer
        pos = 0
        for tm in token_re.finditer(rest):
            chunk = rest[pos:tm.start()].strip()
            if chunk and is_verse:
                if not verse_writer and cur_writer:
                    verse_writer = cur_writer
                spk = clean_speaker(cur_speaker or cur_writer or "Unknown")
                if spans and spans[-1][0] == spk:
                    spans[-1][1] = f"{spans[-1][1]} {chunk}"
                else:
                    spans.append([spk, chunk])
            pos = tm.end()
            if tm.group(1):
                cur_writer = tm.group(1).strip()
                if not verse_writer:
                    verse_writer = cur_writer
            elif tm.group(0) == "}}":
                cur_writer = None
            elif tm.group(2):
                cur_speaker = tm.group(2).strip()
            elif tm.group(0) == "]]":
                cur_speaker = None

        tail = rest[pos:].strip()
        if tail and is_verse:
            if not verse_writer and cur_writer:
                verse_writer = cur_writer
            spk = clean_speaker(cur_speaker or cur_writer or "Unknown")
            if spans and spans[-1][0] == spk:
                spans[-1][1] = f"{spans[-1][1]} {tail}"
            else:
                spans.append([spk, tail])

        if is_verse:
            wname = clean_speaker(verse_writer or (spans[0][0] if spans else "Unknown"))
            if wname not in seen_writers:
                seen_writers.add(wname)
                plate_writers_order.append(wname)

            if not spans:
                spans = [[wname, ""]]

            for spk, txt in spans:
                wc = len(re.findall(r"[A-Za-z]+", txt))
                speakers_word_counts[spk] = speakers_word_counts.get(spk, 0) + wc

            # Compact representation:
            # - string if 1 span and writer == speaker
            # - [writer, speaker] if 1 span and writer != speaker
            # - [writer, [[speaker, text], ...]] if multiple spans
            if len(spans) == 1:
                spk = spans[0][0]
                entry = wname if spk == wname else [wname, spk]
            else:
                entry = [wname, spans]

            verse_data[(book, ch, v)] = entry

    # Structure parallel to book-of-mormon.json
    books_out = {}
    for b in bom_books:
        bname = b["name"]
        ch_out = []
        for ch_idx, verses in enumerate(b["chapters"], 1):
            v_out = []
            for v_idx in range(1, len(verses) + 1):
                v_out.append(verse_data[(bname, ch_idx, v_idx)])
            ch_out.append(v_out)
        books_out[bname] = ch_out

    speakers_order = [
        spk for spk, _ in sorted(speakers_word_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    out = {
        "plateWriters": plate_writers_order,
        "speakers": speakers_order,
        "speakerWordCounts": speakers_word_counts,
        "books": books_out,
    }
    out_path = DATA_DIR / "bom-authors.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {out_path} ({len(plate_writers_order)} plate writers, {len(speakers_order)} speakers, {len(verse_data)} verses)")


if __name__ == "__main__":
    build_bible_authors()
    build_bom_authors()
