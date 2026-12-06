#!/usr/bin/env python3
"""Export safe Sun-Panel groups and service links without changing the source DB."""

import argparse
import json
import os
import re
import sqlite3
import tempfile
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SECRET_QUERY_KEY = re.compile(r"(token|secret|password|passwd|auth|api.?key|credential|signature|(^|_)sig($|_))", re.I)
SENSITIVE_DESCRIPTION = re.compile(
    r"""\b(?:[\w.-]*(?:token|secret|password|passwd|credential|authorization|cookie)|api[ _-]?key)\b["']?\s*[:=]|\bbearer\s+\S+|https?://[^\s/]+@""",
    re.I,
)


def slugify(value: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")[:90].strip("-")
    return slug or fallback


def safe_url(candidate: str | None) -> str | None:
    """Return one sanitized HTTP(S) URL, or None when it is unsafe/unusable."""
    if not candidate:
        return None
    try:
        parsed = urlsplit(candidate.strip())
        if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password:
            return None
        if any(SECRET_QUERY_KEY.search(key) for key, _ in parse_qsl(parsed.query, keep_blank_values=True)):
            return None
        return urlunsplit((parsed.scheme.lower(), parsed.netloc, parsed.path, urlencode(parse_qsl(parsed.query, keep_blank_values=True)), ""))
    except ValueError:
        return None


def export(source: Path) -> tuple[dict, dict]:
    uri = source.resolve().as_uri() + "?mode=ro"
    db = sqlite3.connect(uri, uri=True)
    db.row_factory = sqlite3.Row
    try:
        groups = db.execute(
            "SELECT id, title, only_name, sort FROM item_icon_group WHERE deleted_at IS NULL ORDER BY sort, id"
        ).fetchall()
        # Some minimal/legacy inputs omit icon_json; keep titled-card export usable.
        card_columns = {row["name"] for row in db.execute("PRAGMA table_info(item_icon)")}
        icon_column = "icon_json" if "icon_json" in card_columns else "NULL AS icon_json"
        cards = db.execute(
            f"SELECT title, only_name, {icon_column}, url, lan_url, description, item_icon_group_id, sort "
            "FROM item_icon WHERE deleted_at IS NULL ORDER BY sort, id"
        ).fetchall()
    finally:
        db.close()

    group_slugs: dict[int, str] = {}
    used_groups: set[str] = set()
    exported_groups = []
    for index, row in enumerate(groups, start=1):
        name = (row["title"] or "").strip()
        if not name:
            continue
        base = slugify(row["only_name"] or name, f"group-{index}")
        slug = base
        suffix = 2
        while slug in used_groups:
            slug = f"{base[:84]}-{suffix}"
            suffix += 1
        used_groups.add(slug)
        group_slugs[row["id"]] = slug
        exported_groups.append({"name": name[:80], "slug": slug, "color": "#64748b"})

    used_services: set[str] = set()
    exported_services = []
    skipped = 0
    for index, row in enumerate(cards, start=1):
        name = (row["title"] or "").strip()
        if not name:
            try:
                icon_payload = json.loads(row["icon_json"] or "{}")
            except (TypeError, json.JSONDecodeError, UnicodeDecodeError):
                icon_payload = {}
            # Read display text only; never copy image/HTML/other icon fields.
            if isinstance(icon_payload, dict) and isinstance(icon_payload.get("text"), str):
                name = icon_payload["text"].strip()
        public_url = safe_url(row["url"])
        internal_url = safe_url(row["lan_url"])
        url = public_url or internal_url
        if not name or not url:
            skipped += 1
            continue
        base = slugify(row["only_name"] or name, f"service-{index}")
        slug = base
        suffix = 2
        while slug in used_services:
            slug = f"{base[:88]}-{suffix}"
            suffix += 1
        used_services.add(slug)
        item = {"name": name[:100], "slug": slug, "url": url, "tags": []}
        if internal_url:
            item["internalUrl"] = internal_url
        description = (row["description"] or "").strip()
        # Drop the whole description when recognized credentials are present:
        # partial replacement can leave quoted/multiword values behind.
        if description and not SENSITIVE_DESCRIPTION.search(description):
            item["description"] = description[:500]
        if row["item_icon_group_id"] in group_slugs:
            item["groupSlug"] = group_slugs[row["item_icon_group_id"]]
        exported_services.append(item)

    result = {"groups": exported_groups, "services": exported_services}
    summary = {"groups": len(exported_groups), "services": len(exported_services), "skippedCards": skipped}
    return result, summary


def write_private(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".nexus-import-", dir=path.parent)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(data, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        os.chmod(path, 0o600)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def output_overlaps_source(source: Path, output: Path) -> bool:
    real_source = source.resolve()
    protected = [real_source] + [Path(str(real_source) + suffix) for suffix in ("-wal", "-shm", "-journal")]
    real_output = output.resolve()
    for candidate in protected:
        if real_output == candidate or output.absolute() == candidate:
            return True
        if output.exists() and candidate.exists() and os.path.samefile(output, candidate):
            return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path, help="Sun-Panel SQLite database (opened read-only)")
    parser.add_argument("--output", type=Path, help="Write a private JSON export instead of previewing counts")
    args = parser.parse_args()
    if not args.source.is_file():
        parser.error("source database does not exist")
    if args.output and output_overlaps_source(args.source, args.output):
        parser.error("output must not replace the source database or its SQLite sidecar files")
    try:
        data, summary = export(args.source)
    except sqlite3.Error as error:
        parser.error(f"could not read source schema: {error}")
    if args.output:
        write_private(args.output, data)
        print(json.dumps({**summary, "output": str(args.output), "mode": "export"}, ensure_ascii=False))
    else:
        print(json.dumps({**summary, "mode": "preview"}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
