function insightNav() {
  return choose(
    {
      climate: tr("Climate", "వాతావరణం", "जलवायु"),
      models: tr("ML insights", "ML విశ్లేషణ", "ML विश्लेषण"),
    },
    insightMode,
    "insight",
  );
}
function bindInsights() {
  $("detail")
    .querySelectorAll("[data-insight]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          insightMode = b.dataset.insight;
          modelCity = null;
          showTab("climate");
        }),
    );
}
async function modelPanel(box, id) {
  box.innerHTML = insightNav() + '<div id="report">…</div>';
  bindInsights();
  const report = $("report");
  try {
    const evaluation = await remote("evaluation.json", 86400000);
    if (id !== detailId) return;
    const city = modelCity || weather?.ml?.region || "Hyderabad";
    const data = evaluation[city];
    const live =
      weather?.ml?.region === city && !weather.sample && !weather.stale;
    const basis = live
      ? "<strong>" +
        weather.ml.tomorrow +
        "%</strong><div>" +
        tr("Tomorrow · ≥1 mm", "రేపు · ≥1 mm", "कल · ≥1 mm") +
        "<small>Experimental random forest</small></div>"
      : '<button id="showForecast" class="primary">Load ' +
        city +
        " forecast</button>";
    report.innerHTML = `<div class="flex toolHead"><h2>${tr("Rain prediction", "వర్ష అంచనా", "वर्षा का अनुमान")}</h2><select aria-label="Model city" id="modelCity">${Object.keys(
      evaluation,
    )
      .map(
        (n) =>
          "<option " + (city === n ? "selected" : "") + ">" + n + "</option>",
      )
      .join("")}</select></div>
   <div class="modelBanner">${basis}</div>
   <h3>Model comparison</h3><small>ERA5 · trained 2010–22 · tested on ${data.samples.toLocaleString()} days in 2023–25</small>
   <div class="modelList"><div><b>Model</b><b>ROC AUC ↑</b><b>Brier ↓</b></div>
   ${data.models.map((m, i) => '<button data-model="' + i + '"><span>' + m.name + "</span><b>" + m.auc.toFixed(3) + "</b><b>" + m.brier.toFixed(3) + "</b></button>").join("")}</div>
   <small>Monthly baseline Brier score · ${data.baseline.toFixed(3)}. Lower is better. Select a model in the table to inspect its results.</small>
   <div id="performance"></div>
   <h3>Random forest feature importance</h3><div class="bars">${data.importance
     .map((v, i) => [
       v,
       [
         "Season (sin)",
         "Season (cos)",
         "High temp.",
         "Low temp.",
         "Rain today",
         "Max wind",
         "3-day rain",
         "7-day rain",
       ][i],
     ])
     .sort((a, b) => b[0] - a[0])
     .map(
       ([v, label]) =>
         "<div><span>" +
         label +
         '</span><b style="width:' +
         (100 * v) / Math.max(...data.importance) +
         '%"></b><span>' +
         (100 * v).toFixed(1) +
         "%</span></div>",
     )
     .join("")}</div>
   <small>Share of impurity reduction across trees. The retrospective experiment uses completed-day data. Live estimates include today's remaining forecast hours.</small>`;
    $("modelCity").onchange = (e) => {
      modelCity = e.target.value;
      showTab("climate");
    };
    if (!live)
      $("showForecast").onclick = () => {
        previous = {};
        load(cities.find((p) => p.name === city));
      };
    const buttons = report.querySelectorAll("[data-model]");
    function draw() {
      const m = data.models[modelIndex];
      buttons.forEach((b, i) =>
        b.setAttribute("aria-pressed", i === modelIndex),
      );
      const peak = Math.max(...m.predicted, ...data.observed);
      $("performance").innerHTML = `
      <h3>${m.name}</h3>
      <div class="charts"><div><b>ROC curve</b><svg role="img" aria-label="ROC AUC ${m.auc}" viewBox="0 0 160 114"><path d="M14 6V100H154" fill="none" stroke="currentColor" opacity=".4"/><path d="M14 100L154 6" stroke="#8aa1c4" stroke-dasharray="3 3"/><polyline fill="none" stroke="#3185fa" stroke-width="2.4" points="${m.curve.map(([x, y]) => [14 + 140 * x, 100 - 94 * y].join(",")).join(" ")}"/></svg><small>False positive rate (x) vs true positive rate (y)</small></div>
      <div><b>Confusion matrix</b><div class="matrix">${m.confusion.map((n, i) => "<div>" + ["True dry", "False rain", "Missed rain", "True rain"][i] + "<strong>" + n + "</strong></div>").join("")}</div><small>Rain at ≥50% probability</small></div></div>
      <h3>Rain days by month · 2023–25</h3>
      <div class="legend"><b>Predicted</b><b>Observed</b></div>
      <div class="pairs">${m.predicted.map((p, i) => '<button title="' + p + " predicted / " + data.observed[i] + ' observed" aria-label="Month ' + (i + 1) + ", " + p + " predicted and " + data.observed[i] + ' observed"><i style="height:' + (100 * p) / peak + '%"></i><i style="height:' + (100 * data.observed[i]) / peak + '%"></i><small>' + "JFMAMJJASOND"[i] + "</small></button>").join("")}</div>
      <small id="barTip">Select a month for exact counts.</small>`;
      report.querySelectorAll(".pairs button").forEach(
        (b, i) =>
          (b.onclick = () => {
            $("barTip").textContent =
              new Date(2025, i, 1).toLocaleString("en", { month: "long" }) +
              " · " +
              b.title;
          }),
      );
    }
    buttons.forEach(
      (b, i) =>
        (b.onclick = () => {
          modelIndex = i;
          draw();
        }),
    );
    draw();
  } catch {
    if (id === detailId) retry(report, "Evaluation data unavailable.");
  }
}
