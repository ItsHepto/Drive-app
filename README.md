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
