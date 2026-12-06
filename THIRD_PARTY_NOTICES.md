# Third-party notices

The six font presets below are self-hosted by Nexus Panel. All font software,
including the renamed web derivatives, is distributed under the SIL Open Font
License, Version 1.1. The repository's Apache-2.0 license does not replace these
licenses. Complete copyright notices and license texts accompany source,
runtime images and release bundles.

`src/client/fonts/manifest.json` records the exact source versions and SHA-256
hashes, each distributed file, its byte size and Unicode coverage. A copy is
shipped as `licenses/font-manifest.json`. The five partitioned Regular derivatives
are split into Latin/symbol, common GB2312 and extended Unicode WOFF2 shards.
Their combined cmap preserves every mapping in the respective upstream
Regular font; this is not a claim of all-Unicode coverage. Browsers request
external shards needed for the text in use. Two tiny shards travel inside
the production CSS, as described below.

## Liu Jian Mao Cao — 草书

The unchanged `src/client/fonts/LiuJianMaoCao-Regular.woff2` is Liu Jian Mao
Cao Regular, a grass-script design based on Liu Zhengjiang's calligraphy.
It is presented as 草书, rather than claiming to be Liu Gongquan's 柳体.

Copyright 2018 The Liu Jian Mao Cao Project Authors.

- Upstream: https://github.com/googlefonts/liujianmaocao
- Official family metadata: https://github.com/google/fonts/tree/main/ofl/liujianmaocao
- Source license: `src/client/fonts/OFL.txt`
- Image/bundle license: `licenses/LiuJianMaoCao-OFL.txt`
- WOFF2 SHA-256: `baf6bd97756ecb2c32ee4ffeb0f5c18ab18c05b0eeea80719e7766b38bb5b96e`

This font is static Regular, weight 400. No synthetic or variable bold font
file is represented as a separate weight.

## Noto Sans SC — 黑体

The self-hosted `Nexus Sans SC` web family is derived from the official Google
Fonts Noto Sans SC variable TTF, version `2.004-H2`, instantiated at `wght=400`.
The web derivative is renamed to distinguish it from installed fonts and to
avoid Reserved Font Names. Its outlines are distributed in the
`NotoSansSC-Regular-*.woff2` shards.

Copyright 2014–2021 Adobe, with Reserved Font Name `Source`; see the complete
OFL notice for the authoritative attribution and terms.

- Official source: https://github.com/google/fonts/tree/main/ofl/notosanssc
- Source TTF SHA-256: `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`
- Source license: `src/client/fonts/NotoSansSC-OFL.txt`
- Image/bundle license: `licenses/NotoSansSC-OFL.txt`

## Noto Serif SC — 宋体

The self-hosted `Nexus Serif SC` web family is derived from the official Google
Fonts Noto Serif SC variable TTF, version `2.003-H1`, instantiated at
`wght=400`. The renamed Regular derivative is distributed in the
`NotoSerifSC-Regular-*.woff2` shards.

Copyright 2012 Google Inc. All Rights Reserved. See the complete OFL notice
for the authoritative attribution and terms.

- Official source: https://github.com/google/fonts/tree/main/ofl/notoserifsc
- Source TTF SHA-256: `050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9`
- Source license: `src/client/fonts/NotoSerifSC-OFL.txt`
- Image/bundle license: `licenses/NotoSerifSC-OFL.txt`

## LXGW WenKai — 楷体（霞鹜文楷）

The self-hosted `Nexus WenKai` web family is derived from LXGW WenKai Regular
`v1.530` (October 18, 2026). It is renamed for this web-only, subsetted WOFF2
distribution; the full upstream copyright, Reserved Font Name notice and
additional web-font permission remain in the accompanying OFL text. The
shards are named `LXGWWenKai-Regular-*.woff2` for source attribution, while
their internal family and PostScript names use Nexus names.

Copyright 2021–2026 LXGW. Copyright 2020 The Klee Project Authors.

- Official release: https://github.com/lxgw/LxgwWenKai/releases/tag/v1.530
- Source TTF SHA-256: `2d73eea94ad808999d90c0000c239a84a33b09d4bc6ab6c5b8bbf1eda8a7fc8b`
- Source license: `src/client/fonts/LXGWWenKai-OFL.txt`
- Image/bundle license: `licenses/LXGWWenKai-OFL.txt`

## Zhi Mang Xing — 行书（志莽）

The `Nexus Zhi Mang Xing` web family derives from Zhi Mang Xing Regular,
Wei Zhimang's running-script design. Strokes connect within a character;
characters remain separated. The web derivatives are renamed and distributed
as `ZhiMangXing-Regular-*.woff2` shards.

Copyright 2018 The Zhi Mang Xing Project Authors.

- Pinned source: https://github.com/google/fonts/tree/187e2123ad2710ad8c2fa9955332fe9073e834b1/ofl/zhimangxing
- Source TTF SHA-256: `644e0cae9b40f0b10ab729a01bd32032e3973bac22be3dccae01bf6ae7fde969`
- Source license: `src/client/fonts/ZhiMangXing-OFL.txt`
- Image/bundle license: `licenses/ZhiMangXing-OFL.txt`

## Ma Shan Zheng — 毛笔楷书（马善政）

The `Nexus Ma Shan Zheng` web family derives from Ma Shan Zheng Regular,
a heavy, expansive brush-script design. The renamed web derivatives are
shipped as `MaShanZheng-Regular-*.woff2` shards.

Copyright 2018 The Ma Shan Zheng Project Authors.

- Pinned source: https://github.com/google/fonts/tree/406197b91ff39a93061c2c2eeaee67ddf2ae1f0d/ofl/mashanzheng
- Source TTF SHA-256: `6d2546bb189c732a8ca29af9e22457b152387d158aa459e4ac2ce1e51788b7fb`
- Source license: `src/client/fonts/MaShanZheng-OFL.txt`
- Image/bundle license: `licenses/MaShanZheng-OFL.txt`

Both fonts are static Regular 400 under SIL OFL 1.1. Each upstream contains
7,015 Unicode cmap mappings, including 6,763 basic Han characters; unsupported
characters use the bundled Sans fallback and then the generic fallback stack.
Source and license downloads are pinned to commits and hashes in the manifest.

## Rebuilding and verification

The upstream TTFs are build inputs and are not shipped as redundant desktop
font files. To regenerate WOFF2s, place the named originals and OFL files in
an isolated temporary directory, install FontTools and Brotli there, and run
`scripts/build-font-assets.py --source-dir DIRECTORY`. Follow the recorded
source versions and SHA-256 values rather than silently accepting a changed
upstream font. Generation preserves copyright/license name-table entries.

`python3 -B scripts/check-font-assets.py` uses only the Python standard library
to verify committed hashes, licenses, WOFF2 headers, CSS declarations,
disjoint Unicode ranges and required preview/ASCII coverage. Font generation
additionally reopens every shard with FontTools and verifies that its cmap
equals the intended partition and that the partition union equals the
upstream Regular cmap. A browser test of actual rendered fonts remains
necessary; asset checks alone do not prove rendering.

For a full binary audit in an isolated environment with FontTools/Brotli,
run `python3 -B scripts/check-font-assets.py --binary`. Add
`--source-dir DIRECTORY` to compare the shard union against the pinned TTF
inputs as well. This verifies actual cmap mappings, internal family and
PostScript names, static Regular weight 400 and the absence of variable axes;
the default dependency-free check does not decompress WOFF2 font tables.
The generator rejects changed upstream TTF and license hashes. Exact,
commit-pinned download URLs for the Noto inputs and licenses, and the
versioned WenKai release URLs, are recorded in the manifest.

## Transfer budget and coverage limits

These are uncompressed file bytes, not a promise of HTTP compression. Only
external fonts selected by rendered text generate separate requests. For the five partitioned
families, ordinary ASCII and GB2312 text needs the Latin/symbol and common
shards; a character outside those partitions can additionally load the whole
extended shard. The actual page can use more than one family, so its font
requests can exceed the selected family's budget.

| Web family | Latin + common bytes | Extended bytes | Complete family bytes | Unicode cmap mappings |
| --- | ---: | ---: | ---: | ---: |
| Liu Jian Mao Cao | 2,340,612 (single file) | — | 2,340,612 | 7,015 |
| Nexus Zhi Mang Xing | 2,289,544 | 1,196 | 2,290,740 | 7,015 |
| Nexus Ma Shan Zheng | 3,234,984 | 996 | 3,235,980 | 7,015 |
| Nexus Sans SC | 1,105,972 | 3,249,728 | 4,355,700 | 30,890 |
| Nexus Serif SC | 1,461,484 | 4,480,296 | 5,941,780 | 30,928 |
| Nexus WenKai | 1,729,108 | 6,696,056 | 8,425,164 | 46,926 |

All sixteen source WOFF2 files total 26,589,976 bytes. The production bundler
inlines the 1,196-byte Zhi Mang Xing and 996-byte Ma Shan Zheng extended
shards into same-origin CSS as data URLs; the other fourteen remain external
WOFF2 assets. The generated `fonts.css` is 371,923 bytes before bundling. It deliberately
uses exact, coalesced, disjoint cmap ranges (up to 6,278 ranges in one face)
instead of broad overlapping Han blocks: broader blocks would either fetch
the large extended shard for common text or mask supported extended glyphs.
The repeated exact ranges in the manifest keep every asset independently
auditable. Browser tests must still exercise both common and extended
characters; CSS text and a successful download alone do not prove rendering.

These counts describe Unicode cmap mappings in the supplied font versions,
not all Unicode characters, every CJK extension, every language, every emoji
or every variation sequence. Unsupported glyphs use the bundled Sans and generic
fallback stack.
