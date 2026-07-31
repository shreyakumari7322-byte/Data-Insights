(function () {
  "use strict";
  let currentMode = "quick";

  const els = {
    modeButtons: document.querySelectorAll(".mode-btn"),
    input: document.getElementById("data-input"),
    analyzeBtn: document.getElementById("analyze-btn"),
    samplePersonal: document.getElementById("sample-personal"),
    sampleShop: document.getElementById("sample-shop"),
    inputHeading: document.getElementById("input-heading"),
    inputHelp: document.getElementById("input-help"),
    inputError: document.getElementById("input-error"),
    resultsSection: document.getElementById("results-section"),
    resultsModeLabel: document.getElementById("results-mode-label"),
    statStrip: document.getElementById("stat-strip"),
    insightCards: document.getElementById("insight-cards"),
    trendCanvas: document.getElementById("trend-canvas"),
    trendCaption: document.getElementById("trend-caption"),
    breakdownBars: document.getElementById("breakdown-bars"),
    breakdownCaption: document.getElementById("breakdown-caption"),
  };

  const MODE_COPY = {
    quick: { heading: "Drop in your data", help: "Paste CSV text — first row as headers.", label: "quick insights" },
    business: { heading: "Drop in your sales data", help: "Include columns like date, product, and revenue.", label: "small business insights" },
  };

  const SAMPLE_PERSONAL = `date,category,amount
2026-06-01,groceries,840
2026-06-02,transport,120
2026-06-04,groceries,610
2026-06-05,entertainment,300
2026-06-08,groceries,720
2026-06-09,transport,150
2026-06-12,dining,450
2026-06-14,groceries,690
2026-06-16,entertainment,220
2026-06-18,dining,520
2026-06-20,groceries,910
2026-06-22,transport,140
2026-06-25,dining,610
2026-06-27,groceries,980
2026-06-29,entertainment,340`;

  const SAMPLE_SHOP = `date,product,units,revenue
2026-06-01,Kurti,12,7200
2026-06-01,Dupatta,5,1500
2026-06-03,Kurti,9,5400
2026-06-04,Earrings,20,4000
2026-06-05,Kurti,15,9000
2026-06-07,Dupatta,8,2400
2026-06-09,Earrings,25,5000
2026-06-11,Kurti,18,10800
2026-06-13,Dupatta,6,1800
2026-06-15,Earrings,30,6000
2026-06-17,Kurti,22,13200
2026-06-19,Dupatta,10,3000
2026-06-21,Earrings,28,5600
2026-06-24,Kurti,26,15600
2026-06-27,Earrings,35,7000`;

  els.modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentMode = btn.dataset.mode;
      els.modeButtons.forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
      const copy = MODE_COPY[currentMode];
      els.inputHeading.textContent = copy.heading;
      els.inputHelp.textContent = copy.help;
      hideError();
    });
  });

  els.samplePersonal.addEventListener("click", () => {
    setMode("quick"); els.input.value = SAMPLE_PERSONAL; runAnalysis();
  });
  els.sampleShop.addEventListener("click", () => {
    setMode("business"); els.input.value = SAMPLE_SHOP; runAnalysis();
  });

  function setMode(mode){
    currentMode = mode;
    els.modeButtons.forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === mode ? "true" : "false"));
    els.inputHeading.textContent = MODE_COPY[mode].heading;
    els.inputHelp.textContent = MODE_COPY[mode].help;
  }

  els.analyzeBtn.addEventListener("click", runAnalysis);

  function showError(msg){ els.inputError.textContent = msg; els.inputError.hidden = false; }
  function hideError(){ els.inputError.hidden = true; }

  function parseCSV(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length < 2) throw new Error("Add a header row plus at least one data row.");
    const splitLine = (line) => {
      const out = []; let cur = ""; let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === "," && !inQuotes) { out.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const headers = splitLine(lines[0]);
    const rows = lines.slice(1).map(splitLine).filter((r) => r.length === headers.length);
    if (rows.length === 0) throw new Error("Couldn't match data rows to the header row — check column count.");
    return { headers, rows };
  }

  function isNumeric(v){ if (v === "" || v == null) return false; return !isNaN(parseFloat(v)) && isFinite(v.replace(/,/g, "")); }
  function isDateLike(v){ return /^\d{4}-\d{2}-\d{2}$/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(v); }
  function toNum(v){ return parseFloat(String(v).replace(/,/g, "")); }

  function classifyColumns(headers, rows) {
    return headers.map((h, i) => {
      const values = rows.map((r) => r[i]).filter((v) => v !== "");
      const numericRatio = values.filter(isNumeric).length / (values.length || 1);
      const dateRatio = values.filter(isDateLike).length / (values.length || 1);
      let type = "categorical";
      if (dateRatio > 0.7) type = "date"; else if (numericRatio > 0.7) type = "numeric";
      return { name: h, index: i, type };
    });
  }

  function mean(arr){ return arr.reduce((a,b) => a+b, 0) / (arr.length || 1); }
  function median(arr){ const s=[...arr].sort((a,b)=>a-b); const m=Math.floor(s.length/2); return s.length%2 ? s[m] : (s[m-1]+s[m])/2; }
  function stdDev(arr){ const m=mean(arr); return Math.sqrt(mean(arr.map(v=>(v-m)**2))); }
  function trendPct(arr){
    if (arr.length < 4) return null;
    const third = Math.max(1, Math.floor(arr.length/3));
    const firstAvg = mean(arr.slice(0, third)), lastAvg = mean(arr.slice(-third));
    if (firstAvg === 0) return null;
    return ((lastAvg - firstAvg) / Math.abs(firstAvg)) * 100;
  }
  function fmt(n){ if (Math.abs(n) >= 1000) return n.toLocaleString("en-IN",{maximumFractionDigits:0}); return Math.round(n*100)/100; }
  function topCategories(values, n){
    const counts = {}; values.forEach((v)=>{ counts[v]=(counts[v]||0)+1; });
    return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,n);
  }
  function sumByCategory(catValues, numValues){
    const sums = {}; catValues.forEach((c,i)=>{ sums[c]=(sums[c]||0)+(numValues[i]||0); });
    return Object.entries(sums).sort((a,b)=>b[1]-a[1]);
  }

  function runAnalysis(){
    hideError();
    const raw = els.input.value.trim();
    if (!raw) { showError("Paste some CSV data first, or try a sample."); return; }
    let parsed;
    try { parsed = parseCSV(raw); } catch (e) { showError(e.message); return; }
    const { headers, rows } = parsed;
    const columns = classifyColumns(headers, rows);
    if (currentMode === "quick") renderQuickInsights(headers, rows, columns);
    else renderBusinessInsights(headers, rows, columns);
    els.resultsSection.hidden = false;
    els.resultsModeLabel.textContent = MODE_COPY[currentMode].label;
    els.resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderQuickInsights(headers, rows, columns){
    const numericCols = columns.filter((c)=>c.type==="numeric");
    const catCols = columns.filter((c)=>c.type==="categorical");
    renderStatStrip([{label:"rows",value:rows.length},{label:"columns",value:headers.length},{label:"numeric fields",value:numericCols.length}]);

    const cards = [];
    numericCols.forEach((col)=>{
      const vals = rows.map((r)=>toNum(r[col.index])).filter((v)=>!isNaN(v));
      if (vals.length < 2) return;
      const m=mean(vals), med=median(vals), sd=stdDev(vals), t=trendPct(vals);
      cards.push({ title:`${col.name}: the shape of it`, text:`Averages ${fmt(m)} (median ${fmt(med)}), ranging from ${fmt(Math.min(...vals))} to ${fmt(Math.max(...vals))}.`, tone:"neutral" });
      if (t !== null && Math.abs(t) > 8){
        const dir = t>0 ? "climbed" : "dropped";
        cards.push({ title:`${col.name} is ${t>0?"trending up":"trending down"}`, text:`From the start of your data to the end, ${col.name} has ${dir} by about ${fmt(Math.abs(t))}%.`, tone: t>0?"positive":"negative" });
      }
      if (sd > m*0.6 && m!==0){
        cards.push({ title:`${col.name} swings a lot`, text:`The spread is wide relative to the average — values vary unevenly.`, tone:"neutral" });
      }
    });
    catCols.forEach((col)=>{
      const vals = rows.map((r)=>r[col.index]).filter(Boolean);
      const top = topCategories(vals,1)[0];
      if (top){
        const share = Math.round((top[1]/vals.length)*100);
        cards.push({ title:`${top[0]} leads in ${col.name}`, text:`"${top[0]}" appears in ${share}% of rows — the most common value.`, tone:"neutral" });
      }
    });
    const missing = headers.filter((h,i)=>rows.some((r)=>r[i]===""));
    if (missing.length){
      cards.push({ title:"A few gaps in the data", text:`${missing.join(", ")} ${missing.length>1?"have":"has"} blank entries — worth checking.`, tone:"negative" });
    }
    renderInsightCards(cards.length ? cards : [{title:"Not much to say yet", text:"Add more numeric columns or rows for richer insight.", tone:"neutral"}]);

    if (numericCols.length){
      const col = numericCols[0];
      drawTrend(rows.map((r)=>toNum(r[col.index])).filter((v)=>!isNaN(v)), col.name);
    } else clearTrend("Add a numeric column to see a trend line.");
    if (catCols.length){
      const col = catCols[0];
      renderBreakdown(topCategories(rows.map((r)=>r[col.index]).filter(Boolean), 5), `Most common values in "${col.name}"`);
    } else renderBreakdown([], "Add a categorical column to see a breakdown.");
  }

  function findCol(columns, keywords, type){
    return columns.find((c)=>type===c.type && keywords.some((k)=>c.name.toLowerCase().includes(k)));
  }

  function renderBusinessInsights(headers, rows, columns){
    const revenueCol = findCol(columns, ["revenue","sales","amount","total","price"], "numeric") || columns.find((c)=>c.type==="numeric");
    const unitsCol = findCol(columns, ["unit","qty","quantity","count"], "numeric");
    const productCol = findCol(columns, ["product","item","category","name","sku"], "categorical") || columns.find((c)=>c.type==="categorical");

    const cards = []; const stats = [];
    if (revenueCol){
      const vals = rows.map((r)=>toNum(r[revenueCol.index])).filter((v)=>!isNaN(v));
      const total = vals.reduce((a,b)=>a+b,0), avg = mean(vals);
      stats.push({label:`total ${revenueCol.name}`, value:fmt(total)});
      stats.push({label:"avg per row", value:fmt(avg)});
      const t = trendPct(vals);
      if (t !== null){
        const dir = t>0?"up":"down";
        cards.push({ title:`${revenueCol.name} is trending ${dir}`, text:`From earliest to most recent entries, ${revenueCol.name} moved ${dir} by about ${fmt(Math.abs(t))}%. ${t>0?"Keep doing what's working.":"Worth a look at what changed."}`, tone: t>0?"positive":"negative" });
      }
      drawTrend(vals, revenueCol.name);
    } else clearTrend("Add a revenue or sales column to see a trend.");

    if (productCol && revenueCol){
      const cats = rows.map((r)=>r[productCol.index]);
      const revs = rows.map((r)=>toNum(r[revenueCol.index])||0);
      const summed = sumByCategory(cats, revs);
      if (summed.length){
        const [topName, topVal] = summed[0];
        const totalRev = summed.reduce((a,b)=>a+b[1],0);
        const share = totalRev ? Math.round((topVal/totalRev)*100) : 0;
        cards.push({ title:`${topName} is your top performer`, text:`It brings in ${fmt(topVal)} of ${fmt(totalRev)} total — about ${share}% of everything you've made.`, tone:"positive" });
        if (summed.length > 1){
          const [lowName] = summed[summed.length-1];
          cards.push({ title:`${lowName} is lagging behind`, text:`It contributes the least revenue — a candidate to promote, bundle, or reconsider.`, tone:"negative" });
        }
        renderBreakdown(summed.slice(0,5).map(([n,v])=>[n,Math.round(v)]), `Revenue by ${productCol.name}`);
        stats.push({label:"top product", value:topName});
      }
    } else if (productCol){
      renderBreakdown(topCategories(rows.map((r)=>r[productCol.index]).filter(Boolean),5), `Most frequent ${productCol.name}`);
    } else renderBreakdown([], "Add a product or category column for a breakdown.");

    if (unitsCol){
      const vals = rows.map((r)=>toNum(r[unitsCol.index])).filter((v)=>!isNaN(v));
      const total = vals.reduce((a,b)=>a+b,0);
      stats.push({label:`total ${unitsCol.name}`, value:fmt(total)});
      if (revenueCol){
        const revVals = rows.map((r)=>toNum(r[revenueCol.index])).filter((v)=>!isNaN(v));
        const avgPrice = total ? revVals.reduce((a,b)=>a+b,0)/total : 0;
        cards.push({ title:"Average price per unit", text:`You're averaging about ${fmt(avgPrice)} per unit — a useful check against your actual pricing.`, tone:"neutral" });
      }
    }
    stats.push({label:"orders / rows", value:rows.length});
    renderStatStrip(stats.slice(0,4));
    if (!cards.length) cards.push({title:"Add a bit more to work with", text:"Include a revenue column and a product/category column for sharper insight.", tone:"neutral"});
    renderInsightCards(cards);
  }

  function renderStatStrip(stats){
    els.statStrip.innerHTML = "";
    stats.forEach((s)=>{
      const chip = document.createElement("div");
      chip.className = "stat-chip";
      chip.innerHTML = `<span class="stat-value">${s.value}</span><span class="stat-label">${s.label}</span>`;
      els.statStrip.appendChild(chip);
    });
  }
  function renderInsightCards(cards){
    els.insightCards.innerHTML = "";
    cards.forEach((c)=>{
      const card = document.createElement("div");
      card.className = `insight-card tone-${c.tone || "neutral"}`;
      card.innerHTML = `<h4>${c.title}</h4><p>${c.text}</p>`;
      els.insightCards.appendChild(card);
    });
  }
  function renderBreakdown(pairs, caption){
    els.breakdownCaption.textContent = caption;
    els.breakdownBars.innerHTML = "";
    if (!pairs.length){ els.breakdownBars.innerHTML = `<p style="color:var(--slate); font-size:0.85rem; margin:0;">Nothing to break down yet.</p>`; return; }
    const max = Math.max(...pairs.map((p)=>p[1]));
    pairs.forEach(([name, val])=>{
      const row = document.createElement("div");
      row.className = "bbar-row";
      const pct = max ? Math.max(4, (val/max)*100) : 0;
      row.innerHTML = `<span class="bbar-name">${name}</span><span class="bbar-track"><span class="bbar-fill" style="width:${pct}%"></span></span><span class="bbar-val">${fmt(val)}</span>`;
      els.breakdownBars.appendChild(row);
    });
  }
  function clearTrend(caption){
    els.trendCaption.textContent = caption;
    const ctx = els.trendCanvas.getContext("2d");
    ctx.clearRect(0,0,els.trendCanvas.width, els.trendCanvas.height);
  }
  function drawTrend(values, label){
    els.trendCaption.textContent = `${label} across your rows`;
    const canvas = els.trendCanvas, ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height, pad = 16;
    ctx.clearRect(0,0,w,h);
    if (values.length < 2) return;
    const min = Math.min(...values), max = Math.max(...values), range = max-min || 1;
    const stepX = (w - pad*2) / (values.length-1);
    const xAt = (i) => pad + i*stepX;
    const yAt = (v) => h - pad - ((v-min)/range)*(h-pad*2);

    ctx.strokeStyle = "#D3E1EF"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, h-pad); ctx.lineTo(w-pad, h-pad); ctx.stroke();

    ctx.beginPath(); ctx.moveTo(xAt(0), yAt(values[0]));
    values.forEach((v,i)=>ctx.lineTo(xAt(i), yAt(v)));
    ctx.lineTo(xAt(values.length-1), h-pad); ctx.lineTo(xAt(0), h-pad); ctx.closePath();
    ctx.fillStyle = "rgba(59,110,165,0.12)"; ctx.fill();

    ctx.beginPath(); ctx.moveTo(xAt(0), yAt(values[0]));
    values.forEach((v,i)=>ctx.lineTo(xAt(i), yAt(v)));
    ctx.strokeStyle = "#3B6EA5"; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();

    ctx.beginPath();
    ctx.arc(xAt(values.length-1), yAt(values[values.length-1]), 4, 0, Math.PI*2);
    ctx.fillStyle = "#274B73"; ctx.fill();
  }
})();