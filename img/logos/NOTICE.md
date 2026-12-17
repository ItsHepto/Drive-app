# Manufacturer logos

The SVG files in this folder are the monochrome logo marks published by
[Simple Icons](https://simpleicons.org) (version 16.41.0), which releases its
icon data under CC0 1.0. Each file is unchanged; `js/logos.js` lists every
logo with its Simple Icons source link and, where the maker publishes one,
its brand-guidelines link.

The logos are trademarks of their owners. DRIVE shows them only to identify
which manufacturer a car comes from, in a single neutral colour, and does not
suggest any endorsement or partnership. Simple Icons' own disclaimer asks
users to check each brand's guidelines. Before a commercial release, review
those guidelines or ask the manufacturers for permission.

Four marks Simple Icons doesn't carry come from Wikimedia Commons, where
each file is marked Public Domain (too simple for copyright) and trademarked:

| Make | Commons file |
| --- | --- |
| Mercedes-Benz | [Mercedes-Benz Star 2022.svg](https://commons.wikimedia.org/wiki/File:Mercedes-Benz_Star_2022.svg) |
| Lexus | [Lexus logo.svg](https://commons.wikimedia.org/wiki/File:Lexus_logo.svg) |
| Dodge | [Dodge 2022 logo.svg](https://commons.wikimedia.org/wiki/File:Dodge_2022_logo.svg) |
| Rivian | [Rivian logo.svg](https://commons.wikimedia.org/wiki/File:Rivian_logo.svg) |

Only the `viewBox` was changed, to crop each file to its emblem (the Lexus
"L", the Dodge triangle, the Rivian compass). Makes with no free mark (for
example GMC) are shown with a lettered monogram instead.

Rebuild: `npm pack simple-icons@16.41.0`, extract it, then run
`python3 tools/logos/build.py <extracted>/package`.
