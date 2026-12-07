/* Interactive figures for the blog. Depends on mixture.js and KaTeX. */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const THETA = 0.8,
    W = 0.5,
    ETA = 0.1;
  const models = new Map();
  function model(N) {
    if (!models.has(N)) models.set(N, new MIX.Model(N, THETA, W));
    return models.get(N);
  }

  function tex(s) {
    return window.katex ? window.katex.renderToString(s, { throwOnError: false }) : s;
  }
  const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  function sup(n) {
    return String(n)
      .split("")
      .map((c) => SUP[c] || c)
      .join("");
  }
  function pow10(k) {
    return "10" + sup(k);
  }
  // Plain-text number: fixed for ordinary sizes, a × 10ⁿ otherwise.
  function sci(v, digits) {
    digits = digits || 2;
    if (!isFinite(v)) return "–";
    if (v === 0) return "0";
    const a = Math.abs(v);
    if (a >= 1e-3 && a < 1e4) {
      if (a >= 100) return Number(v.toPrecision(digits + 1)).toLocaleString("en-US");
      const s = v.toPrecision(digits + 1);
      return s.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    }
    let e = Math.floor(Math.log10(a)),
      mnt = v / Math.pow(10, e);
    let ms = mnt.toFixed(digits - 1);
    if (Math.abs(Number(ms)) >= 10) {
      e += 1;
      ms = (v / Math.pow(10, e)).toFixed(digits - 1);
    }
    return (ms === "1" || ms === "1.0" ? "" : ms + " × ") + pow10(e);
  }
  function err(v) {
    return v >= 0.001 ? v.toFixed(3) : sci(v);
  }
  function pct(v) {
    if (v >= 0.995) return (100 * v).toFixed(v > 0.99995 ? 3 : 1) + "%";
    if (v >= 0.01) return (100 * v).toFixed(1) + "%";
    return sci(100 * v) + "%";
  }
  function epsText(e) {
    return "ε = " + sci(e) + " nats";
  }

  function renderStaticMath() {
    if (!window.renderMathInElement) return;
    $$(".mode-blindness-widget").forEach((widget) =>
      window.renderMathInElement(widget, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "svg"],
        throwOnError: false,
      })
    );
  }

  function pathFrom(pts) {
    let d = "";
    pts.forEach((p, i) => {
      d += (i ? "L" : "M") + p[0].toFixed(2) + " " + p[1].toFixed(2);
    });
    return d;
  }
  function chartSize(svg, narrowH, wideH) {
    const w = Math.max(260, svg.parentElement.clientWidth);
    return { w: w, h: w < 520 ? narrowH : wideH };
  }
  function placeTip(tip, box, px, width) {
    tip.style.left = (px + 14 + width > box.width ? Math.max(0, px - width - 14) : px + 14) + "px";
    tip.style.top = "6px";
    tip.classList.add("on");
  }

  /* ------------------------------------------------------------------ */
  /* Hero: the modulus along the reweighting direction, three schedules  */
  /* ------------------------------------------------------------------ */

  const HN = 63,
    HBASE = 31;
  const SCHEDS = {
    blind: {
      mu: [[HBASE, 1]],
      cls: "c-orange",
      name: "Half visible",
      sub: () => "Every mask leaves 31 of the 63 tokens visible.",
      claim: (h, e) =>
        "At " +
        epsText(e) +
        ", a reweighted model can have a mode-weight error of " +
        err(h.at("blind", e)) +
        ". The maximum error in this family is 0.5.",
    },
    s1: {
      mu: [
        [HBASE, 0.9],
        [1, 0.1],
      ],
      cls: "c-green",
      name: "Plus one visible token",
      sub: () => "90% of masks show 31 tokens; 10% show a single token.",
      claim: (h, e) =>
        "At " +
        epsText(e) +
        ", the largest mode-weight error in this family is " +
        err(h.at("s1", e)) +
        ". Ten percent of masks leave only one token visible; none hide every token.",
    },
    s0: {
      mu: [
        [HBASE, 0.97],
        [0, 0.03],
      ],
      cls: "c-blue",
      name: "Plus full masks",
      sub: () => "97% of masks show 31 tokens; 3% hide every token.",
      claim: (h, e) =>
        "At " +
        epsText(e) +
        ", the largest mode-weight error in this family is " +
        err(h.at("s0", e)) +
        ". The full-mask bound for every admissible model is " +
        err(ceil0(e)) +
        (ceil0(e) > 0.5 ? ", above this plot’s 0.5 limit." : " (dotted curve)."),
    },
  };
  const KEYS = ["blind", "s1", "s0"];
  const HLO = -16,
    HHI = 0,
    HSTEPS = 160;

  const hero = { sel: "blind", le: -6, curves: null, geom: null };
  hero.at = function (key, e) {
    return model(HN).radius(SCHEDS[key].mu, e);
  };

  function heroCurves() {
    const M = model(HN),
      out = {};
    for (const k of KEYS) {
      out[k] = [];
      for (let i = 0; i <= HSTEPS; i++) {
        const le = HLO + ((HHI - HLO) * i) / HSTEPS;
        out[k].push([le, M.radius(SCHEDS[k].mu, Math.pow(10, le))]);
      }
    }
    return out;
  }
  function ceil0(e) {
    return Math.min(1, Math.sqrt(e / (2 * 0.03)));
  }

  function renderHero() {
    const svg = $("#hero-chart");
    const sz = chartSize(svg, 250, 300);
    const Wd = sz.w,
      H = sz.h;
    const m = { l: 46, r: 10, t: 14, b: 42 };
    const pw = Wd - m.l - m.r,
      ph = H - m.t - m.b;
    const X = (le) => m.l + ((le - HLO) / (HHI - HLO)) * pw;
    const Y = (u) => m.t + (1 - u / 0.5) * ph;
    let s = "";
    for (const u of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) {
      s += '<line class="gridline" x1="' + m.l + '" x2="' + (Wd - m.r) + '" y1="' + Y(u) + '" y2="' + Y(u) + '"/>';
      s += '<text class="tick" x="' + (m.l - 7) + '" y="' + (Y(u) + 4) + '" text-anchor="end">' + (u === 0 ? "0" : u.toFixed(1)) + "</text>";
    }
    const step = pw < 380 ? 4 : 2;
    for (let k = HLO; k <= HHI; k += step) {
      s += '<line class="gridline" x1="' + X(k) + '" x2="' + X(k) + '" y1="' + Y(0) + '" y2="' + (Y(0) + 5) + '"/>';
      s += '<text class="tick" x="' + X(k) + '" y="' + (Y(0) + 18) + '" text-anchor="middle">' + pow10(k) + "</text>";
    }
    s += '<text class="axis-title" x="' + (m.l + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">Excess-risk budget ε (nats)</text>';
    s +=
      '<text class="axis-title" transform="translate(11 ' + (m.t + ph / 2) + ') rotate(-90)" text-anchor="middle">Largest mode-weight error</text>';

    // Universal ceiling from the full-mask guarantee, drawn while below 0.5.
    const cp = [];
    for (let i = 0; i <= HSTEPS; i++) {
      const le = HLO + ((HHI - HLO) * i) / HSTEPS,
        c = ceil0(Math.pow(10, le));
      if (c > 0.5) {
        cp.push([X(Math.log10(2 * 0.03 * 0.5 * 0.5)), Y(0.5)]);
        break;
      }
      cp.push([X(le), Y(c)]);
    }
    for (const k of KEYS) {
      const pts = hero.curves[k].map((p) => [X(p[0]), Y(p[1])]);
      s += '<path class="curve ' + SCHEDS[k].cls + '" data-k="' + k + '" d="' + pathFrom(pts) + '"/>';
    }
    s += '<path class="ceiling" id="hero-ceiling" d="' + pathFrom(cp) + '"/>';
    s += '<g id="hero-cross"></g>';
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '"/>';
    svg.setAttribute("viewBox", "0 0 " + Wd + " " + H);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
    hero.geom = { X: X, Y: Y, W: Wd, H: H, m: m, pw: pw };

    const hit = $(".hit", svg),
      tip = $("#hero-tip");
    const move = (ev) => {
      const box = svg.getBoundingClientRect();
      const x = (ev.clientX - box.left) * (Wd / box.width);
      hero.le = Math.min(HHI, Math.max(HLO, HLO + ((x - m.l) / pw) * (HHI - HLO)));
      updateHeroEps();
      const e = Math.pow(10, hero.le);
      tip.innerHTML =
        epsText(e) + KEYS.map((k) => '<br><i class="sw ' + SCHEDS[k].cls + '"></i> ' + SCHEDS[k].name + ": " + err(hero.at(k, e))).join("");
      placeTip(tip, box, X(hero.le) * (box.width / Wd), 210);
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => tip.classList.remove("on"));
    styleHeroSel();
    drawHeroCross();
  }

  function styleHeroSel() {
    $$("#hero-chart .curve").forEach((p) => p.classList.toggle("faint", p.dataset.k !== hero.sel));
    const c = $("#hero-ceiling");
    if (c) c.style.opacity = hero.sel === "s0" ? 1 : 0.25;
  }

  function drawHeroCross() {
    const g = hero.geom;
    if (!g) return;
    const e = Math.pow(10, hero.le),
      x = g.X(hero.le);
    let s = '<line class="cross" x1="' + x + '" x2="' + x + '" y1="' + g.Y(0.5) + '" y2="' + g.Y(0) + '"/>';
    const vals = {};
    for (const k of KEYS) {
      vals[k] = hero.at(k, e);
      s += '<circle class="dot ' + SCHEDS[k].cls + '" cx="' + x + '" cy="' + g.Y(vals[k]) + '" r="' + (k === hero.sel ? 5.5 : 3.5) + '"/>';
    }
    $("#hero-cross").innerHTML = s;
    $$(".price-row").forEach((row) => {
      const v = vals[row.dataset.row];
      $(".bar", row).style.width = ((100 * v) / 0.5).toFixed(2) + "%";
      $(".val", row).textContent = err(v);
    });
    $("#price-title").textContent = "Largest mode-weight error at " + epsText(e);
    $("#sched-claim").innerHTML = SCHEDS[hero.sel].claim(hero, e);
  }

  function updateHeroEps() {
    const sl = $("#hero-eps");
    sl.value = hero.le.toFixed(2);
    const t = epsText(Math.pow(10, hero.le));
    $("#hero-eps-out").textContent = t;
    sl.setAttribute("aria-valuetext", t);
    drawHeroCross();
  }

  function setSched(k) {
    hero.sel = k;
    const S = SCHEDS[k];
    $("#sched-name").textContent = S.name;
    $("#sched-sub").innerHTML = S.sub();
    $$(".price-row").forEach((row) => row.classList.toggle("dim", row.dataset.row !== k));
    styleHeroSel();
    drawHeroCross();
  }

  function initHero() {
    hero.curves = heroCurves();
    $$("#sched-picker input").forEach((inp) => inp.addEventListener("change", () => setSched(inp.value)));
    const sl = $("#hero-eps");
    sl.addEventListener("input", () => {
      hero.le = Number(sl.value);
      updateHeroEps();
    });
    hero.le = Number(sl.value);
    renderHero();
    updateHeroEps();
    setSched("blind");
  }

  /* ------------------------------------------------------------------ */
  /* Mechanism: posterior histograms, the KL split, and D_m against m     */
  /* ------------------------------------------------------------------ */

  const mech = { m: 6, lam: 0.75, curve: null, geom: null };
  const MN = 63,
    BINS = 40;

  function mechCurve() {
    const M = model(MN),
      kl = MIX.binKL(W, mech.lam),
      out = [];
    for (let m = 0; m < MN; m++) {
      const lD = M.logD(m, mech.lam);
      const lS = Math.log(kl) + M.profile(m).logU - Math.log(W * (1 - W));
      out.push({ m: m, lD: lD / Math.LN10, lS: lS / Math.LN10 });
    }
    return out;
  }

  function renderPost() {
    const svg = $("#post-chart");
    const sz = chartSize(svg, 200, 230);
    const Wd = sz.w,
      H = sz.h;
    const m = { l: 10, r: 10, t: 10, b: 38 };
    const pw = Wd - m.l - m.r,
      ph = H - m.t - m.b;
    const post = model(MN).posteriors(mech.m, mech.lam);
    const hp = new Float64Array(BINS),
      hq = new Float64Array(BINS);
    const bin = (b) => Math.min(BINS - 1, Math.max(0, Math.floor(b * BINS)));
    for (const c of post) {
      hp[bin(c.b)] += c.mass;
      hq[bin(c.bl)] += c.mass;
    }
    let top = 0;
    for (let i = 0; i < BINS; i++) top = Math.max(top, hp[i], hq[i]);
    const bw = pw / BINS;
    const X = (b) => m.l + b * pw;
    // Square-root heights keep small shares of contexts visible next to the spikes.
    const Y = (v) => m.t + ph - Math.sqrt(v / top) * ph;
    let s = '<line class="axis" x1="' + m.l + '" x2="' + (Wd - m.r) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph) + '"/>';
    for (let i = 0; i < BINS; i++) {
      if (hp[i] > 0)
        s +=
          '<rect class="hbar-p" x="' +
          (m.l + i * bw + 0.5).toFixed(2) +
          '" y="' +
          Y(hp[i]).toFixed(2) +
          '" width="' +
          (bw - 1).toFixed(2) +
          '" height="' +
          (m.t + ph - Y(hp[i])).toFixed(2) +
          '"/>';
    }
    for (let i = 0; i < BINS; i++) {
      if (hq[i] > 0)
        s +=
          '<rect class="hbar-q" x="' +
          (m.l + i * bw + bw * 0.22).toFixed(2) +
          '" y="' +
          Y(hq[i]).toFixed(2) +
          '" width="' +
          (bw * 0.56).toFixed(2) +
          '" height="' +
          (m.t + ph - Y(hq[i])).toFixed(2) +
          '"/>';
    }
    for (const b of [0, 0.25, 0.5, 0.75, 1]) {
      s += '<line class="gridline" x1="' + X(b) + '" x2="' + X(b) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph + 5) + '"/>';
      s += '<text class="tick" x="' + X(b) + '" y="' + (m.t + ph + 18) + '" text-anchor="middle">' + b + "</text>";
    }
    s += '<text class="axis-title" x="' + (m.l + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">Posterior probability of mode +</text>';
    svg.setAttribute("viewBox", "0 0 " + Wd + " " + H);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
  }

  function renderDm() {
    const svg = $("#dm-chart");
    const sz = chartSize(svg, 200, 230);
    const Wd = sz.w,
      H = sz.h;
    const m = { l: 50, r: 10, t: 10, b: 38 };
    const pw = Wd - m.l - m.r,
      ph = H - m.t - m.b;
    const C = mech.curve;
    let lo = 0;
    for (const c of C) lo = Math.min(lo, c.lD, c.lS);
    lo = Math.max(-40, Math.floor(lo / 4) * 4);
    const hi = 0;
    const X = (mm) => m.l + (mm / (MN - 1)) * pw;
    const Y = (l) => m.t + ((hi - Math.max(lo, Math.min(hi, l))) / (hi - lo)) * ph;
    let s = "";
    const yStep = hi - lo > 24 ? 8 : 4;
    for (let k = lo; k <= hi; k += yStep) {
      s += '<line class="gridline" x1="' + m.l + '" x2="' + (Wd - m.r) + '" y1="' + Y(k) + '" y2="' + Y(k) + '"/>';
      s += '<text class="tick" x="' + (m.l - 7) + '" y="' + (Y(k) + 4) + '" text-anchor="end">' + pow10(k) + "</text>";
    }
    for (let k = 0; k <= 60; k += pw < 300 ? 20 : 10) {
      s += '<line class="gridline" x1="' + X(k) + '" x2="' + X(k) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph + 5) + '"/>';
      s += '<text class="tick" x="' + X(k) + '" y="' + (m.t + ph + 18) + '" text-anchor="middle">' + k + "</text>";
    }
    s += '<text class="axis-title" x="' + (m.l + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">Visible tokens m (of 63)</text>';
    if (mech.lam === W) {
      s += '<text class="label" x="' + (m.l + pw / 2) + '" y="' + (m.t + ph / 2) + '" text-anchor="middle">Zero excess risk at every m</text>';
    } else {
      s += '<path class="dashed c-ink" d="' + pathFrom(C.map((c) => [X(c.m), Y(c.lS)])) + '"/>';
      s += '<path class="curve c-orange" d="' + pathFrom(C.map((c) => [X(c.m), Y(c.lD)])) + '"/>';
    }
    s += '<g id="dm-cross"></g>';
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '"/>';
    svg.setAttribute("viewBox", "0 0 " + Wd + " " + H);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
    mech.geom = { X: X, Y: Y, m: m, ph: ph };

    const hit = $(".hit", svg),
      tip = $("#dm-tip");
    const move = (ev) => {
      const box = svg.getBoundingClientRect();
      const x = (ev.clientX - box.left) * (Wd / box.width);
      const mm = Math.round(Math.min(MN - 1, Math.max(0, ((x - m.l) / pw) * (MN - 1))));
      if (mm !== mech.m) {
        mech.m = mm;
        $("#m-slider").value = mm;
        updateMech(false);
      }
      const c = C[mm];
      tip.innerHTML = "m = " + mm + "<br>" + tex("\\mathfrak D_m") + " = " + sci(Math.pow(10, c.lD)) + " nats";
      placeTip(tip, box, X(mm) * (box.width / Wd), 150);
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => tip.classList.remove("on"));
    drawDmCross();
  }

  function drawDmCross() {
    const g = mech.geom,
      c = mech.curve[mech.m];
    if (mech.lam === W) {
      $("#dm-cross").innerHTML = "";
      return;
    }
    $("#dm-cross").innerHTML =
      '<line class="cross" x1="' +
      g.X(c.m) +
      '" x2="' +
      g.X(c.m) +
      '" y1="' +
      g.m.t +
      '" y2="' +
      (g.m.t + g.ph) +
      '"/>' +
      '<circle class="dot c-orange" cx="' +
      g.X(c.m) +
      '" cy="' +
      g.Y(c.lD) +
      '" r="5"/>';
  }

  function renderSplit() {
    const M = model(MN),
      kl = MIX.binKL(W, mech.lam);
    const D = Math.exp(M.logD(mech.m, mech.lam));
    const frac = kl > 0 ? Math.min(1, D / kl) : 0;
    $("#split-title").innerHTML =
      "Mode-weight error " +
      tex("\\mathrm{kl}(w\\Vert\\lambda)") +
      " = " +
      sci(kl, 3) +
      " nats, split for masks that show " +
      mech.m +
      (mech.m === 1 ? " token" : " tokens");
    $("#split-seen").style.width = (100 * frac).toFixed(3) + "%";
    $("#split-seen-v").textContent = sci(D) + " nats (" + pct(frac) + ")";
    $("#split-abs-v").textContent = sci(Math.max(0, kl - D), 3) + " nats (" + pct(kl > 0 ? 1 - frac : 0) + ")";
    const U = M.U(mech.m);
    const rho = D / (U * kl);
    $("#mech-facts").innerHTML =
      "<span>Joint error " +
      tex("|w-\\lambda|") +
      " = <b>" +
      Math.abs(W - mech.lam).toFixed(2) +
      "</b> at every " +
      tex("m") +
      "</span>" +
      "<span>Residual uncertainty " +
      tex("\\operatorname{mmse}") +
      " = <b>" +
      sci(U) +
      "</b></span>" +
      "<span>Ratio " +
      tex("\\mathfrak D_m / (\\mathrm{kl}\\cdot\\operatorname{mmse})") +
      " = <b>" +
      (kl > 0 ? rho.toFixed(3) : "undefined at zero error") +
      "</b></span>";
  }

  function updateMech(recurve) {
    $("#m-out").textContent = "m = " + mech.m;
    $("#m-slider").setAttribute("aria-valuetext", mech.m + " visible tokens");
    $("#lam-out").textContent = "λ = " + mech.lam.toFixed(2) + " (true w = 0.50)";
    $("#lam-slider").setAttribute("aria-valuetext", "Model mode weight " + mech.lam.toFixed(2) + "; true weight 0.50");
    if (recurve || !mech.curve) {
      mech.curve = mechCurve();
      renderDm();
    } else drawDmCross();
    renderPost();
    renderSplit();
  }

  function initMech() {
    const ms = $("#m-slider"),
      ls = $("#lam-slider");
    mech.m = Number(ms.value);
    mech.lam = Number(ls.value);
    ms.addEventListener("input", () => {
      mech.m = Number(ms.value);
      updateMech(false);
    });
    ls.addEventListener("input", () => {
      mech.lam = Number(ls.value);
      updateMech(true);
    });
    updateMech(true);
  }

  /* ------------------------------------------------------------------ */
  /* Schedule lab: error within budget against low-visibility mass        */
  /* ------------------------------------------------------------------ */

  const SLO = -5,
    SHI = -1,
    SSTEPS = 24;
  const SS = [
    { s: 0, cls: "c-blue", name: "Full masks, " },
    { s: 1, cls: "c-green", name: "One visible token, " },
    { s: 4, cls: "c-violet", name: "Four visible tokens, " },
  ];
  const lab = { N: 1023, le: -4, lpi: -2, data: null, geom: null, raf: 0 };

  function base(N) {
    return (N - 1) / 2;
  }
  function mu(N, s, pi) {
    return [
      [base(N), 1 - pi],
      [s, pi],
    ];
  }

  function labData() {
    const M = model(lab.N),
      e = Math.pow(10, lab.le),
      out = { e: e, curves: [] };
    for (const ss of SS) {
      const pts = [];
      for (let i = 0; i <= SSTEPS; i++) {
        const lp = SLO + ((SHI - SLO) * i) / SSTEPS;
        pts.push([lp, M.radius(mu(lab.N, ss.s, Math.pow(10, lp)), e)]);
      }
      out.curves.push(pts);
    }
    out.blind = M.radius([[base(lab.N), 1]], e);
    return out;
  }

  function renderLab() {
    const svg = $("#sched-chart");
    const sz = chartSize(svg, 260, 320);
    const Wd = sz.w,
      H = sz.h;
    const m = { l: 50, r: 12, t: 12, b: 42 };
    const pw = Wd - m.l - m.r,
      ph = H - m.t - m.b;
    let minR = 0.5;
    for (const c of lab.data.curves) for (const p of c) minR = Math.min(minR, p[1]);
    const YLO = Math.max(-5, Math.min(-2, Math.floor(Math.log10(minR)))),
      YHI = Math.log10(0.5);
    const X = (lp) => m.l + ((lp - SLO) / (SHI - SLO)) * pw;
    const Y = (r) => m.t + ((YHI - Math.max(YLO, Math.min(YHI, Math.log10(Math.max(r, 1e-300))))) / (YHI - YLO)) * ph;
    let s = "";
    const ticks = [];
    const dec = YLO >= -2; // two decades or fewer: label in decimals, minor lines too
    for (let k = YLO; k <= -1; k++) {
      const v = Math.pow(10, k);
      ticks.push([v, dec ? String(Number(v.toPrecision(1))) : pow10(k)]);
      if (YLO >= -3) {
        ticks.push([2 * v, dec ? String(Number((2 * v).toPrecision(1))) : ""]);
        if (k < -1 || dec) ticks.push([5 * v, dec && k < -1 ? String(Number((5 * v).toPrecision(1))) : ""]);
      }
    }
    for (const [v, lab2] of ticks) {
      s +=
        '<line class="gridline" x1="' +
        m.l +
        '" x2="' +
        (Wd - m.r) +
        '" y1="' +
        Y(v) +
        '" y2="' +
        Y(v) +
        '"' +
        (lab2 ? "" : ' style="opacity:.5"') +
        "/>";
      if (lab2) s += '<text class="tick" x="' + (m.l - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + lab2 + "</text>";
    }
    s += '<line class="gridline" x1="' + m.l + '" x2="' + (Wd - m.r) + '" y1="' + Y(0.5) + '" y2="' + Y(0.5) + '"/>';
    s += '<text class="tick" x="' + (m.l - 7) + '" y="' + (Y(0.5) + 4) + '" text-anchor="end">0.5</text>';
    for (let k = SLO; k <= SHI; k++) {
      s += '<line class="gridline" x1="' + X(k) + '" x2="' + X(k) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph + 5) + '"/>';
      s += '<text class="tick" x="' + X(k) + '" y="' + (m.t + ph + 18) + '" text-anchor="middle">' + pow10(k) + "</text>";
    }
    s +=
      '<text class="axis-title" x="' + (m.l + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">Share of masks that show only s tokens, π</text>';
    s +=
      '<text class="axis-title" transform="translate(11 ' + (m.t + ph / 2) + ') rotate(-90)" text-anchor="middle">Largest mode-weight error</text>';

    const d = lab.data;
    s += '<path class="dashed c-orange" style="stroke: var(--orange)" d="M' + m.l + " " + Y(d.blind).toFixed(2) + "H" + (Wd - m.r) + '"/>';
    const cp = [];
    // The all-model bound can exceed this family's 0.5 radius. Start the
    // visible segment at the exact crossing instead of clamping it flat.
    const crossing = Math.log10(2 * d.e);
    if (crossing >= SLO && crossing <= SHI) cp.push([X(crossing), Y(0.5)]);
    for (let i = 0; i <= 80; i++) {
      const lp = SLO + ((SHI - SLO) * i) / 80;
      const bound = Math.sqrt(d.e / (2 * Math.pow(10, lp)));
      if (bound <= 0.5) cp.push([X(lp), Y(bound)]);
    }
    SS.forEach((ss, i) => {
      s += '<path class="curve ' + ss.cls + '" d="' + pathFrom(d.curves[i].map((p) => [X(p[0]), Y(p[1])])) + '"/>';
    });
    // Drawn on top: this bound approaches the full-mask curve at small error.
    s += '<path class="ceiling" d="' + pathFrom(cp) + '"/>';
    s += '<g id="lab-cross"></g>';
    s += '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '"/>';
    svg.setAttribute("viewBox", "0 0 " + Wd + " " + H);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
    lab.geom = { X: X, Y: Y, m: m, ph: ph, pw: pw, W: Wd };

    const hit = $(".hit", svg),
      tip = $("#sched-tip");
    const move = (ev) => {
      const box = svg.getBoundingClientRect();
      const x = (ev.clientX - box.left) * (Wd / box.width);
      lab.lpi = Math.min(SHI, Math.max(SLO, SLO + ((x - m.l) / pw) * (SHI - SLO)));
      lab.lpi = Math.round(lab.lpi * 100) / 100;
      const vals = drawLabCross();
      tip.innerHTML =
        "π = " + sci(Math.pow(10, lab.lpi)) + SS.map((ss, i) => '<br><i class="sw ' + ss.cls + '"></i> s = ' + ss.s + ": " + err(vals[i])).join("");
      placeTip(tip, box, X(lab.lpi) * (box.width / Wd), 140);
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => tip.classList.remove("on"));
    drawLabCross();
  }

  function drawLabCross() {
    const g = lab.geom,
      M = model(lab.N),
      pi = Math.pow(10, lab.lpi),
      e = lab.data.e;
    const x = g.X(lab.lpi);
    let s = '<line class="cross" x1="' + x + '" x2="' + x + '" y1="' + g.m.t + '" y2="' + (g.m.t + g.ph) + '"/>';
    const vals = SS.map((ss) => M.radius(mu(lab.N, ss.s, pi), e));
    SS.forEach((ss, i) => {
      s += '<circle class="dot ' + ss.cls + '" cx="' + x + '" cy="' + g.Y(vals[i]) + '" r="4.5"/>';
    });
    $("#lab-cross").innerHTML = s;
    $("#sched-mass").value = lab.lpi.toFixed(2);
    $("#sched-mass-out").textContent = "π = " + sci(pi) + " (" + pct(pi) + ")";
    $("#sched-mass").setAttribute("aria-valuetext", pct(pi) + " of masks leave s tokens visible");
    renderLabTable(vals, pi);
    return vals;
  }

  function renderLabTable(vals, pi) {
    const M = model(lab.N),
      e = lab.data.e,
      B = base(lab.N);
    const rows = SS.map((ss, i) => {
      const sch = mu(lab.N, ss.s, pi);
      return (
        '<tr><td class="nowrap"><i class="sw ' +
        ss.cls +
        '"></i> ' +
        tex("s = " + ss.s) +
        '</td><td class="num">' +
        err(vals[i]) +
        '</td><td class="num">' +
        sci(M.H(sch)) +
        '</td><td class="num">' +
        sci(M.halfTime(sch, ETA)) +
        "</td></tr>"
      );
    });
    const bl = [[B, 1]];
    rows.push(
      '<tr><td class="nowrap"><i class="sw c-orange"></i> Half visible</td><td class="num">' +
        err(lab.data.blind) +
        '</td><td class="num">' +
        sci(M.H(bl)) +
        '</td><td class="num">' +
        sci(M.halfTime(bl, ETA)) +
        "</td></tr>"
    );
    $("#sched-table tbody").innerHTML = rows.join("");
    $("#sched-caption").innerHTML =
      "At " + tex("\\pi = ") + sci(pi) + " and " + epsText(e) + ", with " + B + " of " + lab.N + " tokens visible otherwise";
    const ceil = Math.min(1, Math.sqrt(e / (2 * pi)));
    $("#sched-read").innerHTML = [
      '<li><i class="sw c-orange"></i><span><b>Half visible only.</b> A reweighted model can be off by ' +
        err(lab.data.blind) +
        " within this budget" +
        (lab.data.blind > 0.49 ? ", almost the maximum in this family." : ".") +
        "</span></li>",
      '<li><i class="sw c-green"></i><span><b>Leaving one token visible on ' +
        pct(pi) +
        " of masks</b> gives a largest mode-weight error of " +
        err(vals[1]) +
        ", without any full masks.</span></li>",
      '<li><i class="sw c-blue"></i><span><b>Full masks at the same share</b> give a family radius of ' +
        err(vals[0]) +
        ". The all-model TV bound is " +
        err(ceil) +
        (ceil > 0.5 ? ", above the plot’s 0.5 limit." : ".") +
        "</span></li>",
    ].join("");
  }

  function updateLabEps() {
    const t = epsText(Math.pow(10, lab.le));
    $("#sched-eps-out").textContent = t;
    $("#sched-eps").setAttribute("aria-valuetext", t);
  }

  function recomputeLab() {
    cancelAnimationFrame(lab.raf);
    lab.raf = requestAnimationFrame(() => {
      lab.data = labData();
      renderLab();
      $("#sched-status").textContent = "Base schedule shows " + base(lab.N) + " of " + lab.N + " tokens.";
    });
  }

  function initLab() {
    $$("#n-picker input").forEach((inp) =>
      inp.addEventListener("change", () => {
        lab.N = Number(inp.value);
        recomputeLab();
      })
    );
    const sl = $("#sched-eps");
    sl.addEventListener("input", () => {
      lab.le = Number(sl.value);
      updateLabEps();
      recomputeLab();
    });
    lab.le = Number(sl.value);
    const mass = $("#sched-mass");
    lab.lpi = Number(mass.value);
    mass.addEventListener("input", () => {
      lab.lpi = Number(mass.value);
      drawLabCross();
    });
    updateLabEps();
    lab.data = labData();
    renderLab();
    $("#sched-status").textContent = "Base schedule shows " + base(lab.N) + " of " + lab.N + " tokens.";
  }

  /* ------------------------------------------------------------------ */

  function initCopy() {
    const btn = $("#copy-bib");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const text = $("#bibtex").textContent;
      const done = () => {
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, selectText);
      else selectText();
    });
    function selectText() {
      const range = document.createRange();
      range.selectNodeContents($("#bibtex"));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      btn.textContent = "Press Ctrl+C";
    }
  }

  function initResize() {
    const watch = (el, fn) => {
      let lastW = 0,
        raf = 0;
      new ResizeObserver((entries) => {
        const w = Math.round(entries[0].contentRect.width);
        if (w === lastW) return;
        lastW = w;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(fn);
      }).observe(el);
    };
    watch($("#hero-wrap"), renderHero);
    watch($("#dm-wrap"), () => {
      renderDm();
      renderPost();
    });
    watch($("#sched-wrap"), renderLab);
  }

  function init() {
    renderStaticMath();
    initHero();
    initMech();
    initLab();
    initCopy();
    initResize();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
