# WeatherGPT

[Try the deployed app](https://weathergpt-mlrit.onrender.com/)

## What's new

| Where to go | What to try |
|---|---|
| Forecast → Rain | Select any of the next 24 hourly bars to see the local day, time and precipitation chance. Dark blue marks hours at or above 50%. A dash means data is missing. |
| Assistant | Ask “Will it rain on Friday?” followed by “What about 5 pm?” Try “Weather in 3 days”, “Rain in the next 3 hours” and “AQI tomorrow”. |
| Explore → Map | Pan and zoom. Switch between temperature, rain probability and US AQI. Select a marker or any map point and use it for your forecast. |
| Explore → Compare | Compare your location and up to three other places across seven local forecast days. |
| Explore → Route | Choose two cities, adjust departure time and check the driving route. Select a stop to focus the map. |
| Explore → Air quality | Check modeled US AQI, PM2.5 and PM10, then select one of the 24 hourly bars. The AQI badge opens the same view. |
| Insights → ML insights | Inspect results for Hyderabad, Chennai, Bengaluru, Mumbai and Delhi. Select a model for its ROC curve, confusion matrix and monthly rain-day counts. |
| Appearance | Toggle the sun or moon to save a theme. The current weather card uses local day/night and weather conditions. Motion follows the device's reduced-motion preference. |

The rain timeline starts with the current forecast hour. The highlighted intervals show the first and last hourly readings that reach the threshold. Actual rain may start or stop between readings, and even high chances are uncertain. If a refresh fails, the chat shows the saved forecast's timestamp and the timeline waits for fresh data.

AQI questions use hourly CAMS data directly for today and tomorrow. Ask for a specific hour or a whole day to see the range and peak time. These answers run locally without using Gemini.

The driving planner uses OSRM road segment durations to space 3–7 readings by travel time. It matches each estimated arrival to the forecast hour in UTC and displays times in the viewer's time zone. Traffic, breaks and delays are excluded. The public routing service is intended for small demonstrations.

Maps use [Leaflet](https://leafletjs.com/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The browser requests map tiles from OpenStreetMap, sends road endpoints to [OSRM](https://project-osrm.org/) on request, and asks [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) for CAMS air-quality estimates. US AQI uses a different scale from India's national index.

Run `python evaluate_models.py` to regenerate the three-model report in `static/evaluation.json` from the bundled 2010–2025 ERA5 archives. Each city uses the same chronological split for random forest, histogram gradient boosting and standardized logistic regression. Monthly counts aggregate 2023–25. A predicted rain day uses a 50% probability threshold. Only the random forest supplies live next-day estimates. Run `node --test tests/forecast.test.js` to test the browser calculations.

A CSE mini-project inspired by [SIH26068](https://www.sih.gov.in/sih2026PS). WeatherGPT answers local weather questions in English, Telugu and Hindi, helps compare outdoor time slots, and shows annual temperature and rainfall summaries. The app runs on a laptop and adapts to phone-sized screens.

## Deploy on Render

Connect this GitHub repository to Render and use the included Blueprint, `render.yaml`. It creates a free Python web service with Gunicorn and a health endpoint at `/healthz`. The service runs with the local assistant until you set `GEMINI_API_KEY` in Render's Environment settings. Keep the key out of Git. The hosted app limits requests in memory and falls back to local answers when it reaches the model request limit. Counters reset on process restart. Configure provider-side quotas if needed.

## Start on Windows

On the original laptop, double-click **Start WeatherGPT.cmd**. Keep the server running while using the app. Open [WeatherGPT](http://127.0.0.1:5050/) if the browser doesn't open automatically. Use Ctrl+C in the server window to stop it. The launcher can also open an already running instance.

On another computer, extract the ZIP first. Use Python 3.14, the version used for testing. Open PowerShell in the project folder and run these commands.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe launch.py
```

For development, run `python app.py` with the dependencies installed. No JS build, account, paid model or API key is required. This local Flask development server binds to loopback only. For a phone demo, use browser device emulation. Hosting for other devices would require a separate deployment.

## Enable Gemini

1. Create a key in [Google AI Studio](https://aistudio.google.com/api-keys). To avoid paid usage, use a free-tier project and check its rate limits.
2. Open `.env` next to `app.py` in a text editor. When using the ZIP, copy `.env.example` to `.env` first. Set the line to `GEMINI_API_KEY=your_actual_key`, replacing the example value. Save as plain text. Keep the key private.
3. Ask a new question. The app reads the file on each request. If the system environment has a nonempty GEMINI_API_KEY, it takes precedence. The assistant settings button shows the configured mode. The label under an answer identifies the actual source. Select Local in settings to keep future questions on-device.

When Gemini is enabled, the Flask backend sends the question, up to four earlier messages from that chat, place name, forecast and local analysis to Google. Avoid private information in chats. The application requests stateless processing with store disabled. [Google's terms](https://ai.google.dev/gemini-api/terms) still apply. The model is Gemini 3.5 Flash-Lite. Missing credentials, quota limits, errors or offline data leave the local assistant available.

## Two-minute demo

1. Open Hyderabad. Switch between daily and hourly forecasts, then change °C to °F and back.
2. Ask **Will it rain today?** Follow up with **What about tomorrow?** Explain why the two probabilities refer to different events.
3. Ask **Best time to play cricket tomorrow?** The app compares daytime slots using rain probability, wind, UV and distance from 24°C. It skips thunderstorms, high winds, heat and high rain probability. These thresholds are project choices.
4. Select Telugu and ask **రేపు హైదరాబాద్‌లో వర్షం పడుతుందా?** Switch to Hindi and ask **कल मौसम कैसा रहेगा?** The language menu sets the reply language and speech recognizer. Tap the mic in a supported browser, review the transcript, then send.
5. Open **Insights → Climate**, switch to precipitation, and identify the wettest year. In **Alerts**, show the Hyderabad model and the link to IMD.
6. Search for Chennai using the city selector or type **Weather in Chennai tomorrow at 5 pm**. WeatherGPT selects the Chennai model when you change location. Choose **MLRIT · Dundigal** for an approximate local forecast.

## How it works

| Component | Responsibility |
|---|---|
| app.py | Flask routes, weather providers, bounded in-memory cache, multilingual intent recognition |
| gemini.py | Server-side Gemini client, private key loading and forecast context |
| train.py | Data retrieval, feature extraction, random forest training, evaluation |
| static/app.js | Location, language, dashboard, charts, forecast indicators |
| static/chat.js | Conversation context, time selection, outdoor ranking, voice input and local history |
| static/art.js | Original SVG weather illustrations and icons |
| data/hyderabad.json | Daily ERA5 data for Hyderabad from 2010 through 2025 |
| data/sample.json | Dated Hyderabad snapshot for a clearly marked offline demo |

The parser uses character-level TF-IDF similarity against short multilingual examples and explicit keyword, date, time and location patterns. The browser prepares a local response and optionally requests a Gemini answer grounded in the cached forecast. One location is active at a time. Complex questions, unusual city names and ambiguous dates can be misunderstood. Use the city picker to disambiguate. Forecast times are local to the selected place.

The backend caches forecasts for ten minutes, with a manual refresh in the footer. Geocoding and historical results are cached for a day. The app uses Open-Meteo's default weather model selection. It doesn't run GFS or WRF itself. Climate shows the last ten complete calendar years. Annual temperature is the mean of daily high/low midpoints, an approximation. Precipitation is the sum of daily amounts.

## Rain model and evaluation

Each city's experiment predicts whether tomorrow's precipitation reaches 1 mm. The results below are for Hyderabad. Inputs are month encoded as sine and cosine, today's high and low, precipitation, peak wind speed, and trailing three-day and seven-day precipitation totals. Each training row uses only dates before its target. The first week supplies lagged features. The random forest is fitted in memory on first use in each region with a fixed random seed.

| Measure | Result |
|---|---|
| Training target years | 2010–2022 |
| Test target years | 2023–2025 |
| Held-out days | 1,096 |
| Random forest Brier score | 0.101 |
| Monthly frequency baseline Brier score | 0.151 |
| ROC AUC | 0.924 |

The Brier score averages the squared difference between the predicted probability and the observed binary outcome. Lower is better. The baseline is the historical rain frequency for the month of the feature day, computed from training years. The test is retrospective on reanalysis data. Live inputs include estimates for the rest of today, and the live model has not been prospectively validated. The app selects a separate model within 0.25 degrees of each city centre. The provider's peak hourly precipitation probability and the model's daily ≥1 mm probability answer different questions.

Run `python -m unittest discover -s tests -v` to check the parser, API validation, cache, forecast shape, fallback and holdout performance offline. Run `python train.py` to download the archive again, recompute metrics and replace the bundled training data. Restart the server after retraining.

## Limits and privacy

- The Alerts page checks forecast-based thresholds. It is not an official warning feed or a safety service. For Indian warnings use the [India Meteorological Department](https://mausam.imd.gov.in/). The app does not send emergency notifications.
- Live data and location search require internet. The hosted app requests the forecast directly from Open-Meteo in the browser and submits it to Flask for model analysis. The browser and server can each provide a fallback for the other. Browser snapshots have isolated IDs and expire after 20 minutes. If both paths fail, the saved demo shows Hyderabad with its original date. No current readings can be inferred from it.
- Location and chat history are stored in this browser. Clear chats from History. Place searches and coordinates go to Open-Meteo. Voice input depends on browser support, microphone permission and possibly the browser vendor's online recognition service. Typed chat works independently.
- The app is intended for classroom demonstrations. Public visitors can use the hosted assistant. The app doesn't implement user accounts, distributed ingestion, native mobile installation or aviation and marine briefings.

## Data and attribution

Weather and geocoding from [Open-Meteo](https://open-meteo.com/) using its [forecast API](https://open-meteo.com/en/docs), [historical API](https://open-meteo.com/en/docs/historical-weather-api) and [geocoding API](https://open-meteo.com/en/docs/geocoding-api). The bundled data are extracted and reformatted from Open-Meteo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Historical inputs include Copernicus Climate Change Service ERA5 reanalysis via Open-Meteo. Place names use GeoNames via Open-Meteo. Manrope is bundled under the SIL Open Font License in static/OFL.txt.
