#!/usr/bin/env python3
"""Verify the committed self-hosted font set with Python's standard library."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "src/client/fonts"


def expand_ranges(value: str) -> set[int]:
    result = set()
    for token in value.split(","):
        match = re.fullmatch(r"\s*U\+([0-9A-F]+)(?:-([0-9A-F]+))?\s*", token)
        assert match, f"Invalid Unicode range: {token}"
        first = int(match.group(1), 16)
        last = int(match.group(2), 16) if match.group(2) else first
        assert 0 <= first <= last <= 0x10FFFF
        codes = set(range(first, last + 1))
        assert not (codes & result), "Repeated or overlapping range entries"
        result.update(codes)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", action="store_true", help="Also parse cmap, names and weight using installed FontTools/Brotli")
    parser.add_argument("--source-dir", type=Path, help="With --binary, compare the complete cmap against the pinned upstream TTFs")
    args = parser.parse_args()
    assert args.binary or not args.source_dir, "--source-dir requires --binary"
    if args.binary:
        from fontTools.ttLib import TTFont
    manifest = json.loads((FONT_DIR / "manifest.json").read_text())
    css = (ROOT / "src/client/fonts.css").read_text()
    assert manifest["schemaVersion"] == 1
    assert [font["id"] for font in manifest["fonts"]] == ["calligraphy", "xing", "brush", "sans", "serif", "kai"]
    expected_files = set()
    total_bytes = 0
    sentence = set(map(ord, "常用服务 Nexus 工作台"))
    for font in manifest["fonts"]:
        assert font["weight"] == 400
        license_bytes = (FONT_DIR / font["license"]).read_bytes()
        assert hashlib.sha256(license_bytes).hexdigest() == font["licenseSha256"]
        assert b"SIL OPEN FONT LICENSE Version 1.1" in license_bytes
        all_codepoints = set()
        for asset in font["assets"]:
            filename = asset["file"]
            assert filename.endswith(".woff2") and Path(filename).name == filename
            assert filename not in expected_files
            expected_files.add(filename)
            data = (FONT_DIR / filename).read_bytes()
            assert data[:4] == b"wOF2", filename
            assert len(data) == struct.unpack(">I", data[8:12])[0] == asset["bytes"]
            assert hashlib.sha256(data).hexdigest() == asset["sha256"], filename
            assert 1 <= struct.unpack(">H", data[12:14])[0] <= 64
            codes = expand_ranges(asset["unicodeRange"])
            assert len(codes) == asset["mappedUnicodeCount"]
            assert not (codes & all_codepoints), f"Overlapping shards: {font['id']}"
            all_codepoints |= codes
            pattern = r"@font-face\s*\{[^}]*font-family:\s*\"" + re.escape(font["family"]) + r"\";[^}]*url\(\"\./fonts/" + re.escape(filename) + r"\"\)[^}]*font-weight:\s*400;[^}]*font-display:\s*swap;[^}]*unicode-range:\s*" + re.escape(asset["unicodeRange"]) + r";[^}]*\}"
            assert re.search(pattern, css), f"CSS/manifest mismatch: {filename}"
            if args.binary:
                binary = TTFont(FONT_DIR / filename, recalcTimestamp=False)
                assert set(binary.getBestCmap()) == codes, f"Binary cmap mismatch: {filename}"
                assert binary["OS/2"].usWeightClass == 400 and "fvar" not in binary, filename
                assert binary["name"].getDebugName(1) == font["family"], filename
                assert binary["name"].getDebugName(6) == font["postScriptName"], filename
                assert binary["name"].getDebugName(2) == "Regular", filename
                binary.close()
            total_bytes += len(data)
        assert len(all_codepoints) == font["mappedUnicodeCount"]
        assert sum(0x4E00 <= code <= 0x9FFF for code in all_codepoints) == font["basicCjkCount"]
        if args.source_dir and font.get("sourceFile"):
            source = args.source_dir / font["sourceFile"]
            assert hashlib.sha256(source.read_bytes()).hexdigest() == font["sourceSha256"], source.name
            upstream = TTFont(source, recalcTimestamp=False)
            assert set(upstream.getBestCmap()) == all_codepoints, f"Upstream cmap mismatch: {font['id']}"
            upstream.close()
        assert sentence <= all_codepoints, f"Preview text missing from {font['id']}"
        assert all_codepoints >= set(range(0x20, 0x7F)), f"ASCII missing from {font['id']}"
    assert {p.name for p in FONT_DIR.glob("*.woff2")} == expected_files
    assert len(re.findall(r"@font-face\s*\{", css)) == len(expected_files)
    print(json.dumps({"fonts": len(manifest["fonts"]), "assets": len(expected_files), "bytes": total_bytes, "hashesLicensesRangesAndPreviewCoverage": "passed", "binaryCmapNamesAndWeight": "passed" if args.binary else "not requested", "upstreamCmap": "passed" if args.source_dir else "not requested"}))


if __name__ == "__main__":
    main()
