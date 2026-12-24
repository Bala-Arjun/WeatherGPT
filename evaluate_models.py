"""Reproduce the held-out results shown by the Insights page."""

from pathlib import Path
import json
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import confusion_matrix, roc_curve, roc_auc_score, brier_score_loss
from threadpoolctl import threadpool_limits
import numpy as np
from train import DATA, REGIONS, dataset, train


def evaluate(data):
    x, y, n = dataset(data)
    forest, scores = train(data)
    truth = y[n:]
    result = {
        "baseline": scores["baseline_brier"],
        "samples": len(truth),
        "importance": forest.feature_importances_.round(4).tolist(),
        "models": [],
    }
    months = np.array([int(s[5:7]) for s in data["time"][7 + n :]])
    result["observed"] = [int(truth[months == m].sum()) for m in range(1, 13)]
    models = {
        "Random forest": forest,
        "Gradient boosting": HistGradientBoostingClassifier(
            max_iter=100, max_leaf_nodes=12, random_state=42
        ),
        "Logistic regression": make_pipeline(
            StandardScaler(), LogisticRegression(max_iter=500)
        ),
    }
    for label, model in models.items():
        if model is not forest:
            model.fit(x[:n], y[:n])
        p = model.predict_proba(x[n:])[:, 1]
        fpr, tpr, _ = roc_curve(truth, p)
        result["models"].append(
            dict(
                name=label,
                auc=round(float(roc_auc_score(truth, p)), 3),
                brier=round(float(brier_score_loss(truth, p)), 3),
                confusion=confusion_matrix(truth, p >= 0.5).ravel().tolist(),
                curve=np.column_stack([fpr, tpr]).round(4).tolist(),
                predicted=[int((p[months == m] >= 0.5).sum()) for m in range(1, 13)],
            )
        )
    return result


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        results = {
            name: evaluate(json.loads((DATA / (name.lower() + ".json")).read_text()))
            for name in REGIONS
        }
    (Path(__file__).parent / "static" / "evaluation.json").write_text(
        json.dumps(results, separators=(",", ":"))
    )
    for name, result in results.items():
        print(name, [m["brier"] for m in result["models"]])
