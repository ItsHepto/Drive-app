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

Manufacturers without a Simple Icons mark (for example Mercedes-Benz, Lexus,
Dodge, GMC, Rivian) are shown with a lettered monogram instead.

Rebuild: `npm pack simple-icons@16.41.0`, extract it, then run
`python3 tools/logos/build.py <extracted>/package`.
