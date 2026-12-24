"""Train a Hyderabad next-day rain classifier using completed days only."""

import json
from pathlib import Path
import requests
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import brier_score_loss, roc_auc_score

DATA = Path(__file__).parent / "data"
FIELDS = [
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "wind_speed_10m_max",
]
HYD = {"latitude": 17.385, "longitude": 78.486}
REGIONS = {
    "Hyderabad": (17.385, 78.486),
    "Chennai": (13.0878, 80.2785),
    "Mumbai": (19.076, 72.878),
    "Delhi": (28.65, 77.23),
    "Bengaluru": (12.9716, 77.5946),
}


def region_for(c, tolerance=0.25):
    return next(
        (
            name
            for name, (lat, lon) in REGIONS.items()
            if abs(c["latitude"] - lat) < tolerance
            and abs(c["longitude"] - lon) < tolerance
            and (DATA / (name.lower() + ".json")).is_file()
        ),
        None,
    )


def archive(coords, start, end):
    result = requests.get(
        "https://archive-api.open-meteo.com/v1/archive",
        params={
            **coords,
            "start_date": start,
            "end_date": end,
            "timezone": "auto",
            "daily": ",".join(FIELDS),
            "models": "era5",
        },
        timeout=30,
    )
    result.raise_for_status()
    return result.json()["daily"]


def features(d, i):
    month = int(d["time"][i][5:7]) * np.pi / 6
    return [
        np.sin(month),
        np.cos(month),
        *[d[k][i] for k in FIELDS],
        sum(d["precipitation_sum"][i - 2 : i + 1]),
        sum(d["precipitation_sum"][i - 6 : i + 1]),
    ]


def dataset(d):
    x = np.array([features(d, i) for i in range(6, len(d["time"]) - 1)])
    y = np.array(d["precipitation_sum"][7:]) >= 1
    split = d["time"].index("2023-01-01") - 7
    return x, y, split


def train(d):
    x, y, split = dataset(d)
    model = RandomForestClassifier(
        n_estimators=100, max_depth=9, min_samples_leaf=10, random_state=42
    ).fit(x[:split], y[:split])
    pred = model.predict_proba(x[split:])[:, 1]
    months = np.array([t[5:7] for t in d["time"][7:]])
    base = [y[:split][months[:split] == m].mean() for m in months[split:]]
    scores = {
        "test_days": len(pred),
        "roc_auc": round(float(roc_auc_score(y[split:], pred)), 3),
        "brier": round(float(brier_score_loss(y[split:], pred)), 3),
        "baseline_brier": round(float(brier_score_loss(y[split:], base)), 3),
    }
    return model, scores


if __name__ == "__main__":
    d = archive(HYD, "2010-01-01", "2025-12-31")
    _, scores = train(d)
    (DATA / "hyderabad.json").write_text(json.dumps(d, separators=(",", ":")))
    print(scores)
