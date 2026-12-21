# Atlanta Neighborhood Heat Map

Interactive map of metro Atlanta Census tracts. Weight income, home values, poverty, education, homeownership, nearby school scores and county crime, and the map recolors by combined score.

Static site: `index.html` loads `tracts.json` and the school zone overlays `es.json`, `ms.json` and `hs.json`. No build step. Deploys on Vercel as-is.

Background map and satellite imagery: Esri (World Street Map, World Imagery).

Who lives there: ACS 5-year 2020–2024 age, race and ethnicity and foreign-born share, via Georgia Civic Data (`scripts/update_demographics.py`). These are views in the Demographics tab and appear in each area card; none of them feed the combined score.

Crime: FBI crimes known to police by agency (2025), via Georgia Civic Data, matched to areas with Census TIGER 2025 city limits (`scripts/update_crime.py`).
School combinations: `feeders.json` overlays the elementary, middle and high school zones so the Schools tab can show where the average of the three schools' scores is above a cutoff (`scripts/update_feeders.py`).
ZIP codes for the "See homes for sale here" links: Census 2020 ZCTA-to-tract relationship file (`scripts/update_zips.py`). The links open Zillow, Redfin and Realtor.com searches; no listing data is stored.

Homes tab: you enter homes from listings you are looking at, and each gets a 0–100 deal score from price vs the listing site's estimate, the area's combined score, your budget, and price per square foot vs your other saved homes. Homes are kept in the browser's localStorage only; nothing is sent anywhere except the address lookup (Esri).
Place names: Census TIGER 2025 cities and Census-designated places (`scripts/update_places.py`).
Address search: Esri World Geocoding Service, called from the visitor's browser.

Data: U.S. Census Bureau ACS 5-year (2019–2023), Georgia GOSA CCRPI (2025), NCES school locations and attendance boundaries; crime per agency as above (GBI 2024 county rate as a fallback for Fulton).

School attendance zones: 2026–27 zones from [Georgia Civic Data](https://georgiacivicdata.org) (CC BY 4.0); Newton County uses 2015–16 NCES SABS boundaries because it publishes no current zones. Zoned school scores are 2025 CCRPI, computed from the state's component scores with its last official weights.

## Refreshing the school zones

When districts adopt new zones (Fulton, DeKalb and Atlanta Public Schools are redrawing theirs), rebuild `tracts.json` and the zone overlays:

```bash
pip install shapely
python3 scripts/update_zones.py
python3 scripts/update_crime.py
python3 scripts/update_demographics.py
python3 scripts/update_places.py
python3 scripts/update_zips.py
python3 scripts/update_feeders.py   # after update_zones.py
```
