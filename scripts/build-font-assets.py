#!/usr/bin/env python3
"""Rebuild self-hosted Regular webfonts from the documented upstream TTFs.

Requires fontTools[woff] and Brotli in an isolated build environment. Font
generation is not part of npm/Docker builds; committed WOFF2s are verified by
check-font-assets.py without third-party Python modules.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import fontTools
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "src/client/fonts"
CONFIG = {
    "xing": ("ZhiMangXing-Regular.ttf", "ZhiMangXing", "Nexus Zhi Mang Xing", "NexusZhiMangXing-Regular", "ZhiMangXing-OFL.txt", "https://github.com/google/fonts/tree/187e2123ad2710ad8c2fa9955332fe9073e834b1/ofl/zhimangxing"),
    "brush": ("MaShanZheng-Regular.ttf", "MaShanZheng", "Nexus Ma Shan Zheng", "NexusMaShanZheng-Regular", "MaShanZheng-OFL.txt", "https://github.com/google/fonts/tree/406197b91ff39a93061c2c2eeaee67ddf2ae1f0d/ofl/mashanzheng"),
    "sans": ("NotoSansSC-variable.ttf", "NotoSansSC", "Nexus Sans SC", "NexusSansSC-Regular", "NotoSansSC-OFL.txt", "https://github.com/google/fonts/tree/main/ofl/notosanssc"),
    "serif": ("NotoSerifSC-variable.ttf", "NotoSerifSC", "Nexus Serif SC", "NexusSerifSC-Regular", "NotoSerifSC-OFL.txt", "https://github.com/google/fonts/tree/main/ofl/notoserifsc"),
    "kai": ("LXGWWenKai-Regular.ttf", "LXGWWenKai", "Nexus WenKai", "NexusWenKai-Regular", "LXGWWenKai-OFL.txt", "https://github.com/lxgw/LxgwWenKai/releases/tag/v1.530"),
}
SOURCE_SHA256 = {
    "xing": "644e0cae9b40f0b10ab729a01bd32032e3973bac22be3dccae01bf6ae7fde969",
    "brush": "6d2546bb189c732a8ca29af9e22457b152387d158aa459e4ac2ce1e51788b7fb",
    "sans": "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da",
    "serif": "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9",
    "kai": "2d73eea94ad808999d90c0000c239a84a33b09d4bc6ab6c5b8bbf1eda8a7fc8b",
}
SOURCE_URL = {
    "xing": "https://raw.githubusercontent.com/google/fonts/187e2123ad2710ad8c2fa9955332fe9073e834b1/ofl/zhimangxing/ZhiMangXing-Regular.ttf",
    "brush": "https://raw.githubusercontent.com/google/fonts/406197b91ff39a93061c2c2eeaee67ddf2ae1f0d/ofl/mashanzheng/MaShanZheng-Regular.ttf",
    "sans": "https://raw.githubusercontent.com/google/fonts/2894aab31764f10f29c421bdfd2340d3b382d384/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "serif": "https://raw.githubusercontent.com/google/fonts/2e61f4355afd22b801791b0df176065082423b87/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf",
    "kai": "https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Regular.ttf",
}
LICENSE_URL = {
    "xing": "https://raw.githubusercontent.com/google/fonts/187e2123ad2710ad8c2fa9955332fe9073e834b1/ofl/zhimangxing/OFL.txt",
    "brush": "https://raw.githubusercontent.com/google/fonts/406197b91ff39a93061c2c2eeaee67ddf2ae1f0d/ofl/mashanzheng/OFL.txt",
    "sans": "https://raw.githubusercontent.com/google/fonts/2894aab31764f10f29c421bdfd2340d3b382d384/ofl/notosanssc/OFL.txt",
    "serif": "https://raw.githubusercontent.com/google/fonts/2e61f4355afd22b801791b0df176065082423b87/ofl/notoserifsc/OFL.txt",
    "kai": "https://raw.githubusercontent.com/lxgw/LxgwWenKai/v1.530/OFL.txt",
}
LICENSE_SHA256 = {
    "xing": "10947328199e369a3e6b4a67e8e5507ed99d5bbb264a1f156415aa9b665e4d15",
    "brush": "d7bdb1cee215b689e23c2f95672a6084c790542170648267a55114103d756a08",
    "sans": "1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9",
    "serif": "5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6",
    "kai": "1a25e35da1031c6c3436fde545bb9cb5aca954e9873afe510c834b8b79bd21a0",
}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ranges(codepoints: set[int]) -> str:
    result = []
    for value in sorted(codepoints):
        if result and value == result[-1][1] + 1:
            result[-1][1] = value
        else:
            result.append([value, value])
    return ", ".join(f"U+{first:X}" if first == last else f"U+{first:X}-{last:X}" for first, last in result)


def gb2312() -> set[int]:
    result = set()
    for lead in range(0xA1, 0xF8):
        for trail in range(0xA1, 0xFF):
            try:
                result.add(ord(bytes([lead, trail]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    return result


def rename(font: TTFont, family: str, postscript: str) -> None:
    names = {1: family, 2: "Regular", 3: postscript + ";Nexus-Web", 4: family + " Regular", 6: postscript, 16: family, 17: "Regular"}
    font["name"].names = [record for record in font["name"].names if record.nameID not in names]
    for key, value in names.items():
        font["name"].setName(value, key, 3, 1, 0x409)
        font["name"].setName(value, key, 1, 0, 0)
    font["OS/2"].usWeightClass = 400
    font["head"].macStyle &= ~3


def asset(path: Path, codepoints: set[int]) -> dict:
    return {"file": path.name, "bytes": path.stat().st_size, "sha256": sha(path), "unicodeRange": ranges(codepoints), "mappedUnicodeCount": len(codepoints)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--only", choices=CONFIG)
    args = parser.parse_args()
    output = FONT_DIR / "manifest.json"
    manifest = json.loads(output.read_text()) if output.exists() else {"schemaVersion": 1, "fonts": []}
    records = {font["id"]: font for font in manifest["fonts"]}
    original = TTFont(FONT_DIR / "LiuJianMaoCao-Regular.woff2", recalcTimestamp=False)
    original_cmap = set(original.getBestCmap())
    records["calligraphy"] = {
        "id": "calligraphy", "family": "Liu Jian Mao Cao", "postScriptName": "LiuJianMaoCao-Regular", "weight": 400,
        "upstreamFamily": original["name"].getDebugName(1), "upstreamVersion": original["name"].getDebugName(5),
        "source": "https://github.com/googlefonts/liujianmaocao",
        "license": "OFL.txt", "distributionLicense": "LiuJianMaoCao-OFL.txt", "licenseSha256": sha(FONT_DIR / "OFL.txt"),
        "mappedUnicodeCount": len(original_cmap), "basicCjkCount": sum(0x4E00 <= code <= 0x9FFF for code in original_cmap),
        "assets": [asset(FONT_DIR / "LiuJianMaoCao-Regular.woff2", original_cmap)],
    }
    common = gb2312()
    for key, (source_name, stem, family, postscript, license_name, url) in CONFIG.items():
        if args.only and key != args.only:
            continue
        source = args.source_dir / source_name
        assert sha(source) == SOURCE_SHA256[key], f"Unexpected upstream source: {source_name}"
        assert sha(args.source_dir / license_name) == LICENSE_SHA256[key], f"Unexpected upstream license: {license_name}"
        font = TTFont(source, recalcTimestamp=False)
        source_family = font["name"].getDebugName(16) or font["name"].getDebugName(1)
        source_version = font["name"].getDebugName(5)
        if "fvar" in font:
            instantiateVariableFont(font, {"wght": 400}, inplace=True, optimize=True)
        rename(font, family, postscript)
        static = args.source_dir / (stem + "-Nexus-Regular.ttf")
        font.save(static)
        all_codepoints = set(font.getBestCmap())
        latin = {value for value in all_codepoints if value < 0x2E80 or 0xFE00 <= value <= 0xFE0F or 0xFF00 <= value <= 0xFFEF}
        core = all_codepoints & common - latin
        partitions = {"latin": latin, "common": core, "extended": all_codepoints - latin - core}
        files = []
        union = set()
        for part, codepoints in partitions.items():
            if not codepoints:
                continue
            instance = TTFont(static, recalcTimestamp=False)
            options = subset.Options()
            options.name_IDs = ["*"]
            options.name_legacy = True
            options.name_languages = ["*"]
            options.layout_features = ["*"]
            engine = subset.Subsetter(options=options)
            engine.populate(unicodes=codepoints)
            engine.subset(instance)
            instance.flavor = "woff2"
            target = FONT_DIR / f"{stem}-Regular-{part}.woff2"
            instance.save(target)
            actual = set(TTFont(target).getBestCmap())
            assert actual == codepoints, f"Unicode mapping changed: {target.name}"
            assert not (union & actual), "Overlapping font shards"
            union |= actual
            files.append(asset(target, actual))
        assert union == all_codepoints, "Font shard coverage must equal the upstream Regular cmap"
        license_path = FONT_DIR / license_name
        license_path.write_bytes((args.source_dir / license_name).read_bytes())
        records[key] = {
            "id": key, "family": family, "postScriptName": postscript, "weight": 400,
            "upstreamFamily": source_family, "upstreamVersion": source_version, "source": url,
            "sourceFile": source_name, "sourceDownloadUrl": SOURCE_URL[key], "sourceSha256": sha(source),
            "license": license_name, "distributionLicense": license_name, "licenseSha256": sha(license_path),
            "sourceLicenseDownloadUrl": LICENSE_URL[key],
            "mappedUnicodeCount": len(union), "basicCjkCount": sum(0x4E00 <= code <= 0x9FFF for code in union),
            "assets": files,
        }
        print(key, sum(item["bytes"] for item in files), len(union), flush=True)
    manifest["fonts"] = [records[key] for key in ["calligraphy", "xing", "brush", "sans", "serif", "kai"] if key in records]
    manifest["generation"] = "Regular wght=400; renamed Nexus web derivatives; latin/common-GB2312/extended cmap-disjoint WOFF2 shards; no upstream cmap entries removed."
    manifest["fontToolsVersion"] = fontTools.__version__
    output.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    css = ["/* Self-hosted OFL webfonts. Generated by scripts/build-font-assets.py. */"]
    for font in manifest["fonts"]:
        for item in font["assets"]:
            css.append("@font-face {\n" + f'  font-family: "{font["family"]}";\n  src: url("./fonts/{item["file"]}") format("woff2");\n' + "  font-weight: 400;\n  font-style: normal;\n  font-display: swap;\n" + f'  unicode-range: {item["unicodeRange"]};\n' + "}")
    (ROOT / "src/client/fonts.css").write_text("\n\n".join(css) + "\n")


if __name__ == "__main__":
    main()
