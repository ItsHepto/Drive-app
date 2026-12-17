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

## VIN Verified badge

Any car can be added, including ones that aren't in the reference list: choose **Add by VIN**. NHTSA's free decoder reads the year, make and model from the VIN, and the car starts out with the blue **VIN Verified** seal. Cars added from the list get the seal once their VIN decodes to the same make, model and year. Other drivers see the seal after the VIN is locked to your account on the DRIVE network, which also stops anyone else from claiming the same VIN. **Owner Verified** is the higher tier: a person reviews photos of the car and its VIN plate with a one-time code.

The VIN decoder covers vehicles sold in the US best. A VIN shows a car is real and matches what you listed; it isn't a title or registration check.
