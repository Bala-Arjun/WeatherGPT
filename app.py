"""WeatherGPT local API. Only coordinates and place searches go to data providers."""

from collections import OrderedDict
from datetime import date
from functools import lru_cache
import json
import os
import re
import secrets
import math
import time
from threading import Lock

from flask import Flask, jsonify, request
import requests
import gemini
from sklearn.feature_extraction.text import TfidfVectorizer
from train import DATA, archive, features, train, region_for

app = Flask(__name__, static_folder="static", static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 8192
cache = OrderedDict()
lock = Lock()
locks = [Lock() for _ in range(32)]
usage = OrderedDict()


def allow_request(bucket, limit, period):
    """Bound traffic on the single-worker demo service."""
    window = int(time.monotonic()) // period
    with lock:
        key = (bucket, window)
        usage[key] = usage.get(key, 0) + 1
        usage.move_to_end(key)
        if len(usage) > 2048:
            usage.popitem(last=False)
        return usage[key] <= limit


@app.get("/healthz")
def health():
    return jsonify(status="ok")


@app.before_request
def limit_api():
    if request.method == "POST" and request.path == "/api/weather":
        request.max_content_length = 65536
    if os.getenv("WEATHERGPT_HOSTED") != "1" or not request.path.startswith("/api/"):
        return
    client = request.access_route[-1] if request.access_route else request.remote_addr
    if not allow_request(("api", client), 60, 60):
        return jsonify(error="Please try again shortly"), 429
    if request.path in ("/api/climate", "/api/weather", "/api/places"):
        if not allow_request(("provider", client), 20, 60):
            return jsonify(error="Please try again shortly"), 429


@app.after_request
def privacy(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


TODAY_FIELDS = "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m"
HOURS = "temperature_2m,precipitation_probability,weather_code,wind_speed_10m,relative_humidity_2m,is_day,uv_index"
DAYS = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,sunrise,sunset"


def cached(key, lifetime, load):
    with locks[hash(key) % len(locks)]:
        with lock:
            if key in cache and time.time() < cache[key][0]:
                return cache[key][1]
        value = load()
        with lock:
            if len(cache) >= 128:
                cache.popitem(last=False)
            cache[key] = time.time() + lifetime, value
        return value


def get(url, **params):
    r = requests.get(url, params=params, timeout=(4, 12))
    r.raise_for_status()
    return r.json()


def coords():
    try:
        lat, lon = (round(float(request.args[k]), 4) for k in ("lat", "lon"))
        if -90 <= lat <= 90 and -180 <= lon <= 180:
            return dict(latitude=lat, longitude=lon)
    except (ValueError, KeyError):
        pass
    raise ValueError("Invalid coordinates")


@app.errorhandler(requests.RequestException)
def unavailable(e):
    return jsonify(error="Provider unavailable"), 503


@app.errorhandler(ValueError)
def invalid(e):
    return jsonify(error="Invalid request"), 400


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.get("/api/places")
def places():
    name = request.args.get("q", "").strip()[:75]
    if len(name) < 2:
        return []

    def fetch():
        data = get(
            "https://geocoding-api.open-meteo.com/v1/search", name=name, count=10
        )
        return sorted(
            [
                dict(
                    name=p["name"],
                    lat=p["latitude"],
                    lon=p["longitude"],
                    region=p.get("admin1", ""),
                    country=p.get("country", ""),
                )
                for p in data.get("results", [])
            ],
            key=lambda p: p["country"] != "India",
        )

    return cached(("geo", name.lower()), 86400, fetch)


@lru_cache(maxsize=5)
def local_model(region):
    return train(json.loads((DATA / (region.lower() + ".json")).read_text()))


def weather(c):
    d = get(
        "https://api.open-meteo.com/v1/forecast",
        **c,
        timezone="auto",
        past_days=7,
        forecast_days=7,
        current=TODAY_FIELDS,
        hourly=HOURS,
        daily=DAYS,
    )
    return prepare_forecast(c, d)


def prepare_forecast(c, d):
    d["fetched"] = int(time.time())
    region = region_for(c)
    if region:
        model, scores = local_model(region)
        if all(
            n is not None
            for k in (
                "precipitation_sum",
                "temperature_2m_max",
                "temperature_2m_min",
                "wind_speed_10m_max",
            )
            for n in d["daily"][k][1:8]
        ):
            row = features(d["daily"], 7)
            d["ml"] = {
                "region": region,
                **scores,
                "tomorrow": round(model.predict_proba([row])[0, 1] * 100),
            }
    for key, start in [("hourly", 168), ("daily", 7)]:
        d[key] = {k: v[start:] for k, v in d[key].items()}
    return d


def valid_snapshot(raw):
    """Accept only Open-Meteo's fixed-size numeric series and ISO timestamps."""

    def check(key, value):
        if key in ("time", "sunrise", "sunset"):
            return isinstance(value, str) and re.fullmatch(
                r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?", value
            )
        return value is None or (
            type(value) in (int, float)
            and -100000 < value < 100000
            and math.isfinite(value)
        )

    if not isinstance(raw, dict) or not isinstance(raw.get("timezone"), str):
        return False
    for group, fields, size in (
        ("current", TODAY_FIELDS, 0),
        ("hourly", HOURS, 336),
        ("daily", DAYS, 14),
    ):
        items = raw.get(group)
        if not isinstance(items, dict):
            return False
        for field in ["time", *fields.split(",")]:
            if field not in items:
                return False
            values = items[field] if size else [items[field]]
            if (
                not isinstance(values, list)
                or len(values) != (size or 1)
                or not all(check(field, v) for v in values)
            ):
                return False
    return True


@app.post("/api/weather")
def browser_forecast():
    """Keep client-supplied weather separate from shared server forecasts."""
    c = coords()
    raw = request.get_json()
    if not valid_snapshot(raw):
        raise ValueError()
    d = {"timezone": raw["timezone"][:80]}
    for group, fields in (
        ("current", TODAY_FIELDS),
        ("hourly", HOURS),
        ("daily", DAYS),
    ):
        d[group] = {k: raw[group][k] for k in ["time", *fields.split(",")]}
    token = secrets.token_urlsafe(24)
    data = prepare_forecast(c, d)
    data["snapshot"] = token
    return cached(("browser", token, *c.values()), 1200, lambda: data)


@app.get("/api/weather")
def forecast():
    c = coords()
    if request.args.get("refresh") and os.getenv("WEATHERGPT_HOSTED") != "1":
        with lock:
            cache.pop(("weather", *c.values()), None)
    return cached(("weather", *c.values()), 600, lambda: weather(c))


@app.get("/api/sample")
def sample():
    return dict(json.loads((DATA / "sample.json").read_text()), sample=True)


def climate(c):
    end = date.today().year - 1
    region = region_for(c, 0.02)
    if region and end == 2025:
        data = json.loads((DATA / (region.lower() + ".json")).read_text())
    else:
        data = archive(c, f"{end - 9}-01-01", f"{end}-12-31")
    years = []
    for y in range(end - 9, end + 1):
        indices = [i for i, t in enumerate(data["time"]) if t.startswith(str(y))]
        if not indices or any(
            data[k][i] is None
            for k in ("temperature_2m_max", "temperature_2m_min", "precipitation_sum")
            for i in indices
        ):
            raise requests.RequestException("Incomplete archive")
        avg = [
            (data["temperature_2m_max"][i] + data["temperature_2m_min"][i]) / 2
            for i in indices
        ]
        years.append(
            dict(
                year=y,
                temp=round(sum(avg) / len(avg), 2),
                rain=round(sum(data["precipitation_sum"][i] for i in indices)),
            )
        )
    return years


@app.get("/api/climate")
def past():
    c = coords()
    return cached(("climate", *c.values()), 86400, lambda: climate(c))


# Multilingual prototype matching. Character n-grams tolerate spelling variation.
EXAMPLES = {
    "rain": "rain|raining|rainy|rainfall|precipitation|umbrella|showers|drizzle|వర్షం|గొడుగు|बारिश|बरसात|छाता|varsham|barish",
    "plan": "best time to go outside|outdoor activities|walk|jogging|cycling|cricket|picnic|play outside|best day|run|sports|బయట|ఆడటానికి|నడక|बाहर|खेलने|सैर",
    "wind": "wind speed|windy|breeze|గాలి|हवा",
    "humidity": "humidity|humid|తేమ|नमी",
    "sun": "sunset|sunrise|daylight|sun rise|సూర్యోదయం|సూర్యాస్తమయం|सूर्योदय|सूर्यास्त",
    "uv": "uv index|sunscreen|ultraviolet|यूवी|యూవీ",
    "alerts": "alert|alerts|warning|warnings|storm|thunderstorms|flood|cyclone|thunder|hazards|ప్రమాదం|హెచ్చరికలు|चेतावनी|तूफान",
    "climate": "historical data|climate trends|last decade|years|इतिहास|जलवायु|చరిత్ర|గత సంవత్సరాలు",
    "week": "weekly forecast|next seven days|weekend|7 days|ఈ వారం|सप्ताह|हफ्ते",
    "general": "weather|forecast|temperature|sunny|cloudy|hot|cold|feels like|today|tomorrow|outside|now|వాతావరణం|ఉష్ణోగ్రత|मौसम|तापमान|गर्मी|mausam",
}
samples = [(label, s) for label, line in EXAMPLES.items() for s in line.split("|")]
vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5))
vectors = vec.fit_transform([s for _, s in samples])
CITIES = {
    "చెన్నై": "Chennai",
    "चेन्नई": "Chennai",
    "విజయవాడ": "Vijayawada",
    "विजयवाड़ा": "Vijayawada",
    "విశాఖపట్నం": "Visakhapatnam",
    "వైజాగ్": "Visakhapatnam",
    "विशाखापट्टनम": "Visakhapatnam",
    "వరంగల్": "Warangal",
    "वरंगल": "Warangal",
    "పుణె": "Pune",
    "పూణే": "Pune",
    "पुणे": "Pune",
    "కోల్‌కతా": "Kolkata",
    "कोलकाता": "Kolkata",
    "బెంగళూర్": "Bengaluru",
    "बैंगलोर": "Bengaluru",
    "దుండిగల్": "Dundigal",
    "సికింద్రాబాద్": "Secunderabad",
    "सिकंदराबाद": "Secunderabad",
    "హైదరాబాద్": "Hyderabad",
    "हैदराबाद": "Hyderabad",
    "दिल्ली": "Delhi",
    "ఢిల్లీ": "Delhi",
    "मुंबई": "Mumbai",
    "ముంబై": "Mumbai",
    "బెంగళూరు": "Bengaluru",
    "बेंगलुरु": "Bengaluru",
    "bangalore": "Bengaluru",
    "bombay": "Mumbai",
    "mlrit": "MLRIT",
    "vizag": "Visakhapatnam",
}
for name in "Hyderabad Mumbai Chennai Delhi Kolkata Bengaluru Pune Jaipur Kochi Ahmedabad Vijayawada Warangal Visakhapatnam Guntur Goa Lucknow Bengaluru London Paris Tokyo Dubai Nagpur Bhopal Patna Surat Chandigarh Secunderabad Dundigal Mysore Indore Tirupati Bengaluru New_York New_Delhi".split()[
    ::-1
]:
    CITIES[name.lower().replace("_", " ")] = name.replace("_", " ")


NUMBER_WORDS = (
    "zero one two three four five six seven eight nine ten eleven twelve".split()
)


def find_city(q):
    city = next(
        (
            CITIES[n]
            for n in sorted(CITIES, key=len, reverse=True)
            if (n in q if not n.isascii() else re.search(r"\b" + n + r"\b", q))
        ),
        None,
    )
    if city:
        return city
    # Do not turn a time or activity into a place, or consume "at" in "Ooty at 5".
    stop = set(
        "on in at for of by this today tomorrow yesterday next now the a an rain outdoor "
        "outdoors walking me cricket weekend morning tonight evening monday tuesday wednesday "
        "thursday friday saturday sunday running my our temperature weather sunrise sunset "
        "afternoon noon midnight midday night sun playing going outside sports jogging picnic "
        "travel clouds sunshine showers wind humidity precipitation snow day days hour hours "
        "forecast air quality aqi later around about".split()
    ).union(NUMBER_WORDS)
    for m in re.finditer(r"\b(?:in|at|for|of)\s+(?=([a-z]+(?: [a-z]+)?))", q):
        words = []
        for word in m[1].split():
            if word in stop:
                break
            words.append(word)
        if len(" ".join(words)) > 2:
            return " ".join(words).title()
    return None


def parse(text):
    q = text.strip().lower()
    city = find_city(q)
    scores = (vectors @ vec.transform([q]).T).toarray().ravel()
    intent = samples[scores.argmax()][0] if scores.max() > 0.46 else "unknown"
    for label in (
        "climate",
        "alerts",
        "plan",
        "sun",
        "wind",
        "humidity",
        "uv",
        "week",
        "rain",
        "general",
    ):
        if any(
            (re.search(r"\b" + s + r"\b", q) if s.isascii() else s in q)
            for s in EXAMPLES[label].split("|")
        ):
            intent = label
            break
    day = None
    for i, pattern in enumerate(
        (
            "today|tonight|now|ఈ రోజు|ఈరోజు|आज",
            "tomorrow|రేపు|कल|repu|कल का",
            "day after tomorrow|ఎల్లుండి|परसों",
        )
    ):
        if re.search(pattern, q):
            day = i
    weekday = next(
        (
            i
            for i, w in enumerate(
                "monday tuesday wednesday thursday friday saturday sunday".split()
            )
            if w in q
        ),
        None,
    )
    # Indic vowel signs are not word characters in Python's regex engine.
    m = next(
        (
            match
            for match in re.finditer(
                r"(?<!\w)(\d{1,2})(?::([0-5]\d))?(?:\s*(am|pm|గంటలకు|గంటలకి|बजे))?(?=$|[\s.,?!।])",
                q,
            )
            if match[2] or match[3]
        ),
        None,
    )
    hour = None
    if re.search(r"\b(noon|midday)\b", q):
        hour = 12
    elif re.search(r"\bmidnight\b", q):
        hour = 0
    elif m and int(m[1]) < 24:
        hour = int(m[1])
        if m[3] in ("am", "pm"):
            hour = hour % 12 + (12 if m[3] == "pm" else 0)
    period = next(
        (
            i
            for i, p in enumerate(
                [
                    "morning|ఉదయం|सुबह",
                    "afternoon|మధ్యాహ్నం|दोपहर",
                    "evening|సాయంత్రం|शाम",
                    "night|రాత్రి|रात",
                ]
            )
            if re.search(p, q)
        ),
        None,
    )
    offset = window = None
    relative = re.search(
        r"\b(in|after|next|within)\s+(\d+|a|an|"
        + "|".join(NUMBER_WORDS)
        + r")\s+(days?|hours?|hrs?)\b",
        q,
    )
    if relative:
        word = relative[2]
        n = (
            int(word)
            if word.isdecimal()
            else NUMBER_WORDS.index(word)
            if word in NUMBER_WORDS
            else 1
        )
        if relative[3].startswith("day"):
            if relative[1] in ("in", "after"):
                day = n
            elif n == 1:
                day = 1
        elif relative[1] in ("in", "after"):
            offset = n
        else:
            window = n
    from_now = re.search(r"\b(\d+) (days?|hours?) from (?:now|today)\b", q)
    if from_now:
        if from_now[2].startswith("day"):
            day = int(from_now[1])
        else:
            offset = int(from_now[1])
    if (
        re.search(
            r"yesterday|last (week|month)|next week|\d+ days? from (?!now|today)|20\d\d|గత వారం|पिछले महीने",
            q,
        )
        and intent != "climate"
    ):
        intent = "range"
    if intent == "unknown" and (
        city
        or day is not None
        or weekday is not None
        or hour is not None
        or period is not None
        or offset is not None
        or window is not None
    ):
        intent = "general"
    if re.fullmatch(r"(hi|hey|hello|help|నమస్కారం|नमस्ते)[ !?.]*", q):
        intent = "hello"
    if re.search(
        r"\b(best time|go out|outdoors|jog|outing|outdoor|running|play)\b", q
    ) and intent not in ("alerts", "rain", "range"):
        intent = "plan"
    if re.search(r"\b(hourly|hour by hour)\b", q) and intent != "range":
        intent = "hourly"
    if hour is not None and 0 < hour < 12 and period in (1, 2, 3) and m[3] != "am":
        hour += 12
    if (
        re.search(r"\baqi\b|air quality|pm2\.5|pm10|గాలి నాణ్యత|वायु गुणवत्ता", q)
        and intent != "range"
    ):
        intent = "air"
    if (
        (day is not None and day > 6)
        or (offset is not None and offset >= 168)
        or (window is not None and not 1 <= window <= 168)
    ):
        intent = "range"
    return dict(
        intent=intent,
        city=city,
        day=day,
        weekday=weekday,
        hour=hour,
        offset=offset,
        window=window,
        period=period,
        follow=bool(
            re.search(
                r"^(and |at |what about|how about|tomorrow|రేపు|कल|on |और |మరి )", q
            )
            or (hour is not None and intent == "general" and not city)
        ),
        weekend="weekend" in q,
        current=bool(re.search(r"\b(now|currently)\b|ఇప్పుడు|अभी", q)),
    )


@app.post("/api/parse")
def query():
    payload = request.get_json()
    text = payload.get("text") if isinstance(payload, dict) else None
    if not isinstance(text, str) or not text.strip() or len(text) > 500:
        raise ValueError()
    return parse(text)


@app.get("/api/assistant")
def assistant_status():
    return (
        jsonify(configured=bool(gemini.read_key())),
        200,
        {"Cache-Control": "no-store"},
    )


@app.post("/api/assistant")
def assistant():
    """Answer from the same cached forecast as the dashboard, with no secret in JS."""
    if request.headers.get("Sec-Fetch-Site") == "cross-site":
        return jsonify(error="Cross-site request"), 403
    payload = request.get_json()
    if not isinstance(payload, dict):
        raise ValueError()
    for field, limit in {
        "text": 500,
        "place": 150,
        "analysis": 2500,
        "lang": 2,
        "unit": 1,
    }.items():
        value = payload.get(field)
        if not isinstance(value, str) or not 0 < len(value.strip()) <= limit:
            raise ValueError()
    if payload["lang"] not in gemini.LANGUAGES or payload["unit"] not in ("C", "F"):
        raise ValueError()
    history = payload.get("history", [])
    if (
        not isinstance(history, list)
        or len(history) > 4
        or any(
            not isinstance(m, dict)
            or m.get("role") not in ("bot", "user")
            or not isinstance(m.get("text"), str)
            or len(m["text"]) > 500
            for m in history
        )
    ):
        raise ValueError()
    payload["history"] = [{"role": m["role"], "text": m["text"]} for m in history]
    key = gemini.read_key()
    if not key:
        return jsonify(source="local", reason="missing")
    c = coords()
    token = payload.get("snapshot")
    if token:
        if not isinstance(token, str):
            raise ValueError()
        with lock:
            expires, data = cache.get(("browser", token, *c.values()), (0, None))
        if time.time() >= expires:
            return jsonify(source="local", reason="refresh")
    else:
        data = cached(("weather", *c.values()), 600, lambda: weather(c))
    if data["current"]["time"] != payload.get("time"):
        return jsonify(source="local", reason="refresh")
    facts = gemini.context(payload, data)
    if os.getenv("WEATHERGPT_HOSTED") == "1" and (
        not allow_request("model_minute", 6, 60)
        or not allow_request("model_day", 100, 86400)
    ):
        return jsonify(source="local", reason="quota")
    reply, reason = gemini.generate(key, facts)
    if not reply:
        return jsonify(source="local", reason=reason)
    return jsonify(source="gemini", answer=reply)


if __name__ == "__main__":
    app.run(port=5050, host="127.0.0.1", threaded=True)
