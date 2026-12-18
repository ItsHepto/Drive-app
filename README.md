# DRIVE

A mobile web app for people who drive real cars: GPS drive recording on a live map, a garage for your vehicles, closed-course performance timing with honest uncertainty, and convoys and meets.

Open the GitHub Pages site in Safari on iPhone, allow location, then Share → Add to Home Screen.

Notes:
- iPhone browsers pause GPS when the screen locks or the app is in the background. Keep DRIVE open while recording.
- Map tiles: OpenFreeMap (© OpenMapTiles, © OpenStreetMap contributors). Search: Photon. Routing: OSRM public demo server.
- MapLibre GL JS is included under its BSD-3-Clause licence (vendor/LICENSE.txt).
- Car reference photos: Wikimedia Commons, each credited in the app (Profile → About & limitations → Photo credits). The studio versions have the background removed and are shared under the same licences.
- VIN decoding: NHTSA vPIC public API.

## Live map, road reports, friends and VIN registration

These need the free DRIVE network server (Supabase). See [server/SETUP.md](server/SETUP.md). Until it's connected, the app works as before: road reports you make stay on your phone, and demo mode shows labelled sample drivers and reports.

## Adding a car

**Garage → Add** opens **Find your car**:

- **Search** (the main path). Type naturally: `2013 s4`, `e92 m3`, `b8.5 s4`, `c7 vette`, `corolla 05`, `godzilla`. Years, generation codes, engine codes, nicknames and small typos are understood. The best match shows as a large photo card.
- **Scan or enter VIN** (optional), directly under the search bar. DRIVE checks the format and check digit and decodes it with NHTSA's free vPIC service. The VIN Verified badge appears only after that check succeeds and the VIN matches the car.
- **Popular manufacturers** as logo tiles, plus a searchable **View all manufacturers** list.

Then pick your version (EPA configurations, a DRIVE spec sheet, or the generation's engines and gearboxes from Wikipedia). The step is skipped when there's nothing to choose. Then check and add with one button. Photo, trim, color, mileage, plate and VIN are optional under **Personalize**.

Can't find it? **Enter your car manually.** It's labelled as yours, stays unverified, and the make, model and year (never the VIN) go to a private review queue. Nothing reaches the shared catalog automatically.

Every model family has a real photo: the right generation's photo where one is known, otherwise the model's representative photo, labelled with its year. All are freely licensed Wikimedia Commons images, credited on each, cropped to a consistent 3:2 frame centred on the car and hosted with the app as WebP (`tools/catalog/build-photos.js`, then `python3 tools/catalog/fetch-photos.py`). Any photo without a local copy yet loads from Wikimedia. Only when there is no photo at all does a body-style silhouette (sedan, hatchback, wagon, coupe, SUV, off-roader, pickup, van) stands in, chosen from the vehicle's body classification.

Manufacturer logos are the monochrome marks from [Simple Icons](https://simpleicons.org) (CC0), plus Public Domain files from Wikimedia Commons for Mercedes-Benz, Lexus, Dodge and Rivian. They're trademarks of their owners, shown only to identify the maker; see `img/logos/NOTICE.md`. Makes without a mark get a monogram.

## Where the vehicle data comes from

- **Model families and years:** the US EPA / DOE fuel economy dataset (US market, 1984 on) once it is built in (`node tools/catalog/build-epa.js vehicles.csv`), plus Wikipedia generation data for older and non-EPA years. This version ships the Wikipedia part only, because fueleconomy.gov was down for maintenance when it was built; most models therefore list no engine configurations yet.
- **Generations:** Wikipedia (`node tools/catalog/build-gen.js`, text under CC BY-SA). Photos come from Wikimedia Commons with a free licence only. Each is credited and labelled **Representative**, because it shows the generation, not your car. Your own photos always come first.
- **Performance figures:** DRIVE's reference sheets, marked as maker claims, independent tests or estimates.
- Every figure on a car's **Full specs** page names its source. Your own figures are labelled as yours and never overwrite sourced ones; disagreements are kept side by side for review.
- Coverage outside the US market is limited. Optional commercial providers (CarAPI, Auto.dev) are wired in but switched off: they'd need a server-side proxy for their keys, and DRIVE doesn't use paid APIs.

## VIN Verified badge

- **On your phone:** once the VIN decodes to the same make, model and year as your car, your garage shows **VIN Verified · checked on this iPhone**. Other drivers don't see it yet.
- **On the DRIVE network:** tap **Verify on DRIVE's server**. The server decodes the VIN with NHTSA itself, compares it with your car and locks it to your account. Only then do other drivers see the blue seal. The app can't award it, and no other account can claim the same VIN.
- **Family cars:** the holder can share the car with up to 6 people.
- **Bought a car someone already registered:** request a transfer, which the current holder (or DRIVE, in a dispute) approves.
- **Owner Verified (gold):** a reviewer also checks photos of the car and its VIN plate with a one-time code, plus a registration document if you add one. The photos are deleted once the review is decided.
- Tapping any badge shows exactly what was checked and what wasn't. A VIN never proves ownership on its own.

The VIN decoder covers vehicles sold in the US best. A VIN shows a car is real and matches what you listed; it isn't a title or registration check.

## Publishing an update

The service worker (`sw.js`) saves the whole app on the phone as one version. After changing any app file,
change the version string `V` at the top of `sw.js` (for example `drive-v5-1` → `drive-v5-2`) in the same commit;
otherwise phones keep the saved copy. Phones download the new version in the background and switch to it when
the app opens or comes back to the screen (never during a recorded drive).
