# Fasalyn · VcoderZz precision farming

Fasalyn ("fasal" = crop): a video home page that opens into a map-first workspace for the team's crop advisory models.
An aerial farm photo sits behind every page (True colour), with an NDVI-style false-colour version of the same photo for the NDVI view; the analysis floats on top in one compact panel.

## Run

Needs Node.js 18+. Nothing to install.

```
node server.js            # http://localhost:3000
```

The first time you start it in a terminal it asks: "Paste your Gemini API key". Paste the key and press Enter.
It checks the key with Google and saves it in a file called `.env` next to `server.js`, on your computer only.
After that it starts straight away. To change the key later, run `npm run setup` (or edit `.env`).
Other options: `PORT=8080 node server.js` for another port, `NO_SETUP=1` to skip the question.

`.env` holds `GEMINI_API_KEY` (for the assistant) and `SENSOR_TOKEN` (for the soil probe). It stays on the
server: the browser never sees the key, it only talks to `/api/chat`. Do not commit or share `.env`.
Without a key everything works except the assistant, which then says it is not configured.

If the page is opened without the backend (for example on a static file host), it loads the same
model files and runs the engine in the browser, so every number is the same.

## Pages

| Page | What it shows |
|---|---|
| Home | Full-screen field video behind the headline (muted, looped; poster image if video can't play), then six tool cards and a live next-season forecast |
| Overview | District headline, forecast, NDVI, rain and temperature chips, best bets, crop mix |
| Yield forecast | P20 / P50 / P80, 8-season chart, rain and temperature what-if, 2013–2017 backtest, model inputs |
| Crop advisor | Risk dial, revenue range per crop, return vs risk map, most-likely crop votes, editable prices |
| Satellite & fields | 2020 quarterly NDVI / EVI, cropland model on real 2021 chips with sliders, per-season chip stats |
| Climate record | Monsoon and rabi rain by year, temperatures, main crop by year, last year's crop mix |
| Soil sensor | Field probe readings every 3 days: warnings with fixed advice, latest values against their bands, 60-day sparklines, readings table, thresholds, hookup guide. Shows a simulated demo feed until a device reports |
| Soil enzymes (Module 4) | Rule-based rhizosphere ÷ control diagnostic: sample form, 12 enzymes, rule table, stoichiometry, abstain, fixed advice, 4 illustrative examples |
| Leaf check | Photo of one leaf → EfficientNet-B0 (PlantVillage, 38 classes) runs in the browser with onnxruntime-web; top 3 calibrated probabilities, says "not sure" below an adjustable threshold, four sample leaves, test results |
| Models & data | Test results next to simple baselines, data tables, API |

Top bar: district picker, Kharif / Rabi switch, true colour / NDVI map switch.

Ask Fasalyn (bottom right, every page): assistant in English, हिन्दी and தமிழ். It answers from this app's own numbers (forecasts, crop ranking, NDVI, weather, model test results, the last soil check, sensor readings and warnings) and the fixed advice tables, and points to the KVK for anything else. It never invents doses or diagnoses. Limited to 30 questions per 10 minutes per address.

## Files

| Path | What it is |
|---|---|
| `server.js` | Backend: JSON API + static site |
| `public/engine.js` | The notebook's k-NN models as functions, shared by server and browser |
| `public/sensor.js` | Soil sensor thresholds (VARS), trend rules, fixed ADVICE, `assess()`, demo `simulate()`, `validate()` |
| `.env.example` | Settings template. Copy to `.env` (never shipped) |
| `data/` | Created on first sensor upload: `sensor_readings.json` |
| `public/soil.js` | Module 4 rule engine: RULES config table (placeholder thresholds), ADVICE lookup, EXAMPLES, `evaluate()` |
| `public/img/` | Photos from the Fasalyn design |
| `public/terrain.js` | Generated aerial field map (seeded per district) |
| `public/app.js`, `style.css`, `index.html` | The website |
| `models/` | Trained `*_model.json`, the data tables, and the notebook's original JS (`train.js` retrains) |

## API

`GET /api/{health,meta,yield,backtest,sensitivity,recommend,ndvi,weather,district,chipDistricts,chipSample,chipStats}`
plus `GET /api/{soilRules,sensorReadings,chatStatus}`, and `POST /api/{recommend,cropland,soil,sensorIngest,chat,leaf}`. Fields are listed on the Models & data page.
`/api/leaf` answers 501 until a leaf model is added.

## Notes

- Prices are MSP (Kharif 2025-26, Rabi 2026-27). Rice yields are milled rice and cotton is lint, so paddy and kapas MSP are converted.
- The aerial map is generated, not a photo: field layout is random per district, greenness follows the district's 2020 NDVI.
- Older versions are in `archive/`.
- Module 4 is rule-based, not trained. Every threshold in `public/soil.js` is a literature-derived placeholder to tune in a KVK pilot. The four worked examples use made-up values and are labelled illustrative in the app.
- Soil flags appear as notes beside the crop advisor and the leaf check. They never change the advisor score or leaf probabilities. The last soil result is kept in the browser only.

## Soil sensor

The probe posts one reading every 3 days:

```
curl -X POST http://localhost:3000/api/sensorIngest \
  -H "Content-Type: application/json" -H "x-sensor-token: $SENSOR_TOKEN" \
  -d '{"deviceId":"farm-01","state":"Punjab","district":"Ludhiana","n":142,"p":6.1,"k":96,"ph":7.4,"ec":0.62,"moisture":27.5,"temp":26.8}'
```

N, P, K in mg/kg, EC in dS/m, moisture in % (volumetric), temperature in °C. `takenAt` (ISO date) is optional.
The answer includes the warnings for that device. Warnings: value outside its band, moisture down 10 points,
EC up 0.4 dS/m or N down 25% since the last reading, and no reading for more than 4 days.
N, P, K bands follow common ICAR soil-test ratings converted from kg/ha (×2.24); moisture and temperature
bands are placeholders. Low-cost NPK probes are rough: use them for trends and confirm with a lab test.

## Security

- The Gemini key only lives in `.env` on the machine running `server.js`. The zip and the preview do not contain it.
- The key was shared in a chat once, so restrict it to the Generative Language API in Google AI Studio / Cloud console, and rotate it before any public demo.
- Set `SENSOR_TOKEN` so only your probe can post readings.

Pages keep the essentials visible; methods, tables and setup steps sit behind "+" toggles.

`public/img/hero.mp4` / `hero.webm` is a reference clip from CropX's website, used for the demo only. Replace it with your own footage or a licensed clip before any public release.

## Workspace look

All pages except Home follow the team's design files (dark olive, chartreuse lime, STIX Two Text + Commissioner + Spline Sans Mono, Material Symbols icons). On phones the left rail becomes a bottom bar (Atlas, Yield, Advisor, Soil, Leaf; the current page takes the middle slot when it is not one of those).

Backgrounds are photos: an aerial farmland view (True colour) and an NDVI parcel map (NDVI) in `public/img/aerial.webp` and `public/img/ndvi.webp`, plus small card crops for phones (`aerial-card.webp`, `ndvi-card.webp`). These are crops of the design screenshots for now. Swap in the original images from the Stitch project (same file names) and raise `--shade` in `style.css` to about .4 if the new photos are brighter.

## Leaf model

`models/leaf-0.onnx` + `leaf-1.onnx` (one ONNX file split in two, joined in the browser) is EfficientNet-B0 (ImageNet weights from timm) fine-tuned at 128 px on the PlantVillage colour images
(CC0, 43,456 training photos split 90/10 into train and calibration, 10,849 test photos). Temperature scaling on the
calibration split; `models/leaf_meta.json` holds the labels, temperature, threshold and test results. It runs in the
browser through `public/leaf.js` and the bundled `public/vendor/ort/` (onnxruntime-web 1.20.1, MIT), so the photo never
leaves the device and it works without internet. PlantVillage photos are single leaves on plain backgrounds and photos of
the same leaf can appear in both training and test, so field accuracy will be lower than the test score. It has no wheat
or rice classes. Training script: `train/leaf_train.py`.

## Background photo

`public/img/aerial.webp` is the farm photo the team supplied; `ndvi.webp` is a false-colour version made from it
(greenness from colour, so it is illustrative, not a real NDVI measurement). Check the photo's licence before public use.
