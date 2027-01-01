# Atlanta Neighborhood Heat Map

Interactive map for finding where to live in 15 metro Atlanta counties (the core 14 plus Bartow). Set must-haves, rank what's left by a weighted score, save a shortlist and compare it side by side.

Static site: `index.html` loads `tracts.json` and the school zone overlays `es.json`, `ms.json` and `hs.json`. No build step. Deploys on Vercel as-is.

Street background: OpenStreetMap by way of Overture Maps (see "Street background" below). Satellite imagery: Esri World Imagery.

Who lives there: ACS 5-year 2020–2024 age, race and ethnicity and foreign-born share, via Georgia Civic Data (`scripts/update_demographics.py`). These are views in the Demographics tab and appear in each area card; none of them feed the combined score.

Crime: FBI crimes known to police by agency (2025), via Georgia Civic Data, matched to areas with Census TIGER 2025 city limits (`scripts/update_crime.py`). Inside the City of Atlanta, each tract gets its own rate from Atlanta Police reports by tract, scaled to the city's FBI rate (`scripts/add_apd.py`, run after `update_crime.py`).
School combinations: `feeders.json` overlays the elementary, middle and high school zones so the Schools tab can show where the average of the three schools' scores is above a cutoff (`scripts/update_feeders.py`).
ZIP codes for the "See homes for sale here" links: Census 2020 ZCTA-to-tract relationship file (`scripts/update_zips.py`). The links open Zillow, Redfin and Realtor.com searches; no listing data is stored.

Outline downloads (Schools tab): each school zone and feeder-area card, and the "All three" cutoff, can download outlines as KML (Google Earth, Google My Maps) or GeoJSON, built in the browser from the zone files. Zone outlines are simplified to about 30 m and kept valid by `zone_rings` in `scripts/update_zones.py`; `scripts/clean_zones.py` repairs existing zone files without downloading anything.

Flood zones (Layers menu): FEMA National Flood Hazard Layer, drawn live in the browser from `hazards.fema.gov` with the page's own colors and no labels. Nothing is stored in this repo.
Adding a county: `scripts/add_tracts.py <county FIPS> <name>` adds its tracts with the base numbers (ACS 2019–2023 income, home value, poverty, education and homeownership, population and outline), reproducing the method of the existing tracts. Then add its school districts to `update_zones.py` and the county to `update_crime.py`, and run the update scripts below. Bartow County (with Cartersville City Schools) was added this way.

Place names: Census TIGER 2025 cities and Census-designated places (`scripts/update_places.py`).
Address search: Esri World Geocoding Service, called from the visitor's browser.

Data: U.S. Census Bureau ACS 5-year (2019–2023), Georgia GOSA CCRPI (2025), NCES attendance boundaries (Newton County); crime per agency as above (GBI 2024 county rate as a fallback for Fulton).

School attendance zones: 2026–27 zones from [Georgia Civic Data](https://georgiacivicdata.org) (CC BY 4.0); Newton County uses 2015–16 NCES SABS boundaries because it publishes no current zones. The Schools measure averages each area's zoned schools (weighted by zone coverage, then across elementary, middle and high; `zoned_score` in `update_zones.py`). Zoned school scores are 2025 CCRPI, computed from the state's component scores with its last official weights.

School buildings: `python3 scripts/add_school_sites.py` writes `sites.json` (name, levels, point, street, city, scores) from the [NCES EDGE public school locations](https://nces.ed.gov/programs/edge/Geographic/SchoolLocations), 2024–25, public domain. Schools opened, moved or renamed since are listed by hand in `FIX`. Run it after `update_zones.py`.

## Score, must-haves and shortlist

- **Must-haves** (`musts()` in `index.html`): yes-or-no limits on home price, school score, crime, commute and county. Areas that miss one are faded and leave the ranking. An area with no figure for a limit counts as missing it. The commute limit is checked at every ~230 m square inside an area (`reach()`): an area stays if at least 5% of its land is close enough, and the rest of it is grayed out (`trimPaint()`).
- **Score** (`score()`): the weighted average of each measure's percentile, weighted by residents and flipped where lower is better. The average resident sits at 50 on every measure, so a score is 50 plus each measure's points, which the area card shows as bars. Areas missing a measure are scored on the rest if at least 60% of the weight remains.
- Income, poverty, education and homeownership are averaged into one measure (`ec`) because they overlap heavily.
- **Colors**: cutoffs move so about a fifth of residents fall in each color. The five score colors, the drive-time ramp (light = near, dark = far) and the demographics ramp were checked for red-green color blindness at the strength the map draws them. The key is drawn at the same strength (`keyTone`).
- **Shortlist** (`FAV`): up to 8 saved spots, kept in the browser and in the page link (`fav=`). They are stored as points, so they carry over between hexagons, block groups and tracts. A list opened from a link doesn't replace the browser's own list.

## Home prices

`prices.json` moves the Census home values (ACS 2019–2023) to the current month with the Zillow Home Value Index for each ZIP code, and holds the one- and five-year changes shown on cards. `.github/workflows/update-prices.yml` refreshes it on the 18th of each month, and again on the 25th in case Zillow is late (it updates around the 16th). `update_prices.py` stops without changing anything if the file looks wrong. By hand:

```bash
curl -O https://files.zillowstatic.com/research/public_csvs/zhvi/Zip_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv
python3 scripts/update_prices.py Zip_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv
```

Data provided by Zillow Research, free for public use with attribution; check Zillow's terms before any commercial use.

"Similar, but cheaper" on area cards is `similar()` in `index.html`; its limits are in `SIM`.

## Homes for sale (private, optional)

`homes.js` loads only in a browser where the map was opened once with `#homes=1`. It adds a Homes tab that lists homes for sale in the current view, or in every area that passes the must-haves, filtered by price, bedrooms, baths, size, lot, year and type, through [RealtyAPI](https://www.realtyapi.io) with a key the person pastes in, and scores each one at its exact spot with its own price. The key, listings and saved homes stay in that browser's storage. The tab remembers its filters in that browser; a set-up link can carry them, such as `#homes=1&mh-sch=85&cty=Cobb,Fulton&hs=beds:4,baths:2,type:singleFamily`. Never commit a key or listing data. It is for personal use: RealtyAPI collects listings from other sites, so don't show them publicly. Homes you have opened are marked as viewed (a grey tag with a check on the map, "Viewed" in the list) and stay marked for the 600 most recent. The home card shows the listing's photos straight from Zillow's image server: only photo ids are kept, in this browser and in the private sync, never in this repository.

A home can be marked "Want to see", "Toured" or "Ruled out" and carry a note. Both are kept inside the saved home, so they sync with it; ruled-out homes stay in the list and on the map with a tag (a ✕ on the map), and "Ruled-out homes" in the sort menu shows only those. Two or more saved homes can be compared side by side (up to 8, the last saved first, ruled-out ones at the end). Monthly cost uses the down payment, rate and loan length the person enters once, the property tax estimate, home insurance at 0.6% of the price a year (Georgia averages run about $2,000 to $2,500 a year per $300,000 of dwelling coverage), and, under 20% down, mortgage insurance at $50 a month per $100,000 borrowed (the middle of Freddie Mac's $30 to $70). HOA fees are not in it.

## School areas

The Neighborhoods tab draws `school.json`: one area per combination of elementary, middle and high school zone. Build it after `hex.json`, whose pieces supply the resident-weighted figures:

```bash
python3 scripts/build_school.py tl_2020_13_tabblock20.shp
```

When zones change, update `es.json`, `ms.json` and `hs.json`, rebuild `hex.json`, then run this.

## Hexagons

Layers → Areas can switch to `hex.json`, a grid of hexagons about half a mile across. Build it with

```bash
python3 scripts/build_hex.py tl_2020_13_tabblock20.shp tl_2023_13_place.shp cb_2020_us_zcta520_500k.shp acs_dir [atl_places.parquet]
```

where `acs_dir` holds the ACS 2019–2023 table-based summary files `b19013 b25077 c17002 b15003 b25003` cut to Georgia block groups. Residents come from 2020 Census blocks; Census figures from block groups where reliable, else tracts; hexagons crossed by a school zone line or city limit are cut along it so each piece has one zone per level and one city (pieces with no residents are dropped); school zones, crime agency, property tax, ZIP code and drive minutes are looked up inside each hexagon or piece (see the script's docstring). Rebuild it after `tracts.json`, the zone files or the road network change. `--bg` builds `bg.json`, the same for Census block groups (drawn from their populated blocks), loaded only when Layers → Areas is set to block groups. Whole hexagons store no geometry (the page rebuilds them from their grid position); cut pieces store their outline, simplified to about 10 m.

## Map lines

`python3 scripts/build_ref.py cb_2023_us_county_500k.shp` writes `ref.json`: interstates, freeways and principal-arterial US and state routes (e.g. GA 92) from FHWA HPMS (Georgia 2018) with shield positions, and the 15 county outlines from Census, drawn above the colored areas. Then run `python3 scripts/add_ga400.py segments.parquet` to add GA 400 north of I-285, which HPMS leaves out (from OpenStreetMap by way of Overture Maps). Routes are marked with their real sign shapes (`SIGN` in `index.html`); zoomed in past 12.5, `streetSigns()` places them along the roads in view.

## Property tax

`python3 scripts/add_tax.py cb_2023_13_place_500k.shp` adds `tx` ([county and school mills, city mills]) and `txj` (main jurisdiction) to `tracts.json`, using `data/millage_2025.json` (Georgia Department of Revenue 2025 digest millage rates, read from the published PDF) and Census city boundaries. The script lists which county service districts apply in cities versus unincorporated areas.

## Conveniences

`python3 scripts/add_amenities.py` adds `am` (off-peak minutes to the nearest grocery store, park, urgent care, hospital and MARTA rail station) and `cv` (the Conveniences measure) to `tracts.json`, from Overture Maps places, CMS hospitals and ARC's MARTA stations, routed over `roads.bin.gz`. Run it after `build_roads.py`.

## Drive times

The same road network powers the Commute factor: up to two work locations (`WORK` in `index.html`), scored by total estimated drive time from each tract's center. The Drive tab shades the map from those same locations and time of day (`dtSync()`), and shows the same controls: `setMode()` moves them between the tabs.


`roads.bin.gz` is the road network the page routes over for the Drive time section: OpenStreetMap roads from Overture Maps (driveways, parking aisles, paths and dead-end residential streets left out). Posted speed limits come from OpenStreetMap, then FHWA's Georgia HPMS data (2018 public release), then the typical posted limit for the road type and distance from downtown. Rebuild it with `pip install pyarrow shapely && python3 scripts/build_roads.py` (downloads about 230 MB from Overture's public S3 bucket). The page runs Dijkstra in the browser; rush-hour times come from the Atlanta Regional Commission's peak Travel Time Index for 362 corridors (INRIX data, CC BY 4.0, downloaded by the script), with ARC's medians by road type and distance from downtown elsewhere (`RUSH` in the script). They are estimates, not live traffic.

## Refreshing the school zones

When districts adopt new zones (Fulton, DeKalb and Atlanta Public Schools are redrawing theirs), rebuild `tracts.json` and the zone overlays:

```bash
pip install shapely
python3 scripts/add_tracts.py 13015 Bartow   # only when adding a county
python3 scripts/update_zones.py
python3 scripts/update_crime.py
python3 scripts/update_demographics.py
python3 scripts/update_places.py
python3 scripts/update_zips.py
python3 scripts/update_feeders.py   # after update_zones.py
```

The sliders, must-haves and work addresses are remembered in the browser for everyone (`MEM` in `index.html`, stored as `ahm-set`). They win over settings in an old bookmark. A link from **Copy link** (it carries `sh=1`) shows its own settings instead, and isn't remembered until the person changes something.

Phones drop background pages from memory, so finished work is kept in the browser's Cache storage (`stash` in `index.html`): commute grids per work address, and the figures each loaded home takes from its hexagon. Raise `GRID_V` when `roads.bin.gz` is rebuilt.

## Private sign-in

`sync.js` (page) and `api/sync.mjs` (Vercel function) keep one owner's settings, work location, shortlist, homes and RealtyAPI key the same on all their devices. Everything is encrypted on the device with a key made from the password, so the server and database only hold unreadable text. The first password entered claims the site.

It needs an Upstash Redis database (free plan) connected to the Vercel project under Storage, which adds the `…KV_REST_API_URL` and `…KV_REST_API_TOKEN` settings, then a redeploy. Until then the sign-in box says it isn't set up. A forgotten password can't be recovered: sign out on every device first (a signed-in one would claim the site again with the old password), empty the database, then choose a new one. This loses what was stored.

## Street background

The Street background is drawn on the device by `look/felt.js` with MapLibre GL, above the area colors and below the markers. `look/bg.pmtiles` holds roads, water, parks and place names for the metro: OpenStreetMap data by way of Overture Maps (ODbL, credited on the map), cut into tiles with tippecanoe. `look/buildings.pmtiles` holds the 1.8 million building outlines in the 15 counties (Overture Maps buildings theme, ODbL; under 20 m² left out), one zoom level only (14) and drawn from page zoom 15. `look/hills.pmtiles` is the shaded relief (Layers > Hills, off by default): light and shadow images made from USGS 3DEP elevation (1/3 arc-second, public domain), read at about 20 m, with height exaggerated 4 to 11 times because the metro's hills are low. Fonts are Noto Sans (OFL). Nothing in it uses a paid service. If MapLibre cannot load, the page falls back to Esri's street tiles. The aerial backgrounds are Esri's. `preview.html` only forwards old links to the main page.

Look: text comes in six sizes (11, 13, 15, 17, 20 and 44 px) and controls share one height, corner and menu width (`--ch`, `--cr`, `--cw` near the end of the styles in `index.html`). On/off layers are switches (`.sw`), each driving a hidden menu that holds the saved setting.

App icon: `look/icon-*.png` and `manifest.json` let the page be added to a Home Screen and open without the browser's bars. In the homes list each row asks Zillow for its first photo at 192 pixels (about 8 KB), and only when it is near the screen. Movement follows the Reduce Motion setting.

Getting around: each open card or window is one step in the browser's history (`history.state.ah`), so Back closes it before leaving the page. Anything that rewrites the address must pass `history.state` along. Closing a card opened from a list returns to its row (`FROM`, `toList` in `index.html`).
