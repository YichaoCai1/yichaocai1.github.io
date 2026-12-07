/* Exact population computations for the conditioned-product mixture used in
   the experiments of Cai & Shi (2026), "An Identifiability Theory of
   Masked Prediction: Mode Blindness and Mask Schedules".

   Data: x in {-1,+1}^N, N odd. Under nu_tau the coordinates are i.i.d. with
   nu_tau(X_i = tau) = (1 + theta)/2. Mode tau keeps nu_tau conditioned on
   tau * sum(x) > 0, and p = w p+ + (1 - w) p-. The reweighting witnesses are
   q_lambda = lambda p+ + (1 - lambda) p-, with D_TV(p, q_lambda) = |w - lambda|.

   Everything depends on a visible set only through its size m and the number
   j of visible +1 spins, so each expectation is an exact sum over j = 0..m,
   evaluated in log space so that discrepancies as small as 1e-300 survive. */
(function (root) {
  'use strict';

  const LOG2 = Math.log(2);

  function logaddexp(a, b) {
    if (a === -Infinity) return b;
    if (b === -Infinity) return a;
    return a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));
  }
  function logsumexp(arr, n) {
    let mx = -Infinity;
    for (let i = 0; i < n; i++) if (arr[i] > mx) mx = arr[i];
    if (mx === -Infinity) return -Infinity;
    let s = 0;
    for (let i = 0; i < n; i++) s += Math.exp(arr[i] - mx);
    return mx + Math.log(s);
  }
  function logit(u) { return Math.log(u) - Math.log1p(-u); }
  function sigmoid(z) { return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)); }
  // softplus(x) = log(1 + e^x), stable
  function sp(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }
  // log of sigma(z) * sigma(-z), the posterior variance of a mode with logit z
  function logVar(z) { const a = Math.abs(z); return -a - 2 * Math.log1p(Math.exp(-a)); }
  function binKL(w, l) { // binary kl(w || l)
    let s = 0;
    if (w > 0) s += w * Math.log(w / l);
    if (w < 1) s += (1 - w) * Math.log((1 - w) / (1 - l));
    return s;
  }

  /* log kl( sigma(z) || sigma(z + d) ): the binary KL between a posterior with
     logit z and the same posterior after a logit shift d. */
  function logKLshift(z, d) {
    if (!isFinite(z) || d === 0) return -Infinity;
    if (z < 0) { z = -z; d = -d; }
    const u = Math.exp(-z);
    if (Math.abs(d) < 1e-3) {
      const t = d * d / 2 + ((u - 1) / (1 + u)) * d * d * d / 6;
      return logVar(z) + Math.log(t);
    }
    if (z > 30 && z + d > 30) {
      // Posterior pinned near 1 under both: kl = u (e^{-d} - 1 + d) (1 + O(u)).
      return -z + Math.log(Math.expm1(-d) + d);
    }
    const kl = sp(-z - d) - sp(-z) + d / (1 + Math.exp(z));
    if (kl > 0) return Math.log(kl);
    return logVar(z) + Math.log(d * d / 2);
  }

  function Model(N, theta, w) {
    if (N % 2 !== 1) throw new Error('N must be odd');
    this.N = N; this.theta = theta; this.w = w;
    this.la = Math.log((1 + theta) / 2);
    this.lb = Math.log((1 - theta) / 2);
    this.L0 = this.la - this.lb;
    this.logitW = logit(w);
    const lf = new Float64Array(N + 2);
    for (let i = 2; i <= N + 1; i++) lf[i] = lf[i - 1] + Math.log(i);
    this.lf = lf;
    this.half = (N + 1) / 2;
    this.logZ = this.logTail(N)[this.half];
    this.cache = new Map();
  }

  Model.prototype.logC = function (n, k) { return this.lf[n] - this.lf[k] - this.lf[n - k]; };

  // t[k] = log P(Bin(n, (1+theta)/2) >= k), k = 0..n+1
  Model.prototype.logTail = function (n) {
    const t = new Float64Array(n + 2);
    t[n + 1] = -Infinity;
    for (let k = n; k >= 0; k--) {
      t[k] = logaddexp(t[k + 1], this.logC(n, k) + k * this.la + (n - k) * this.lb);
    }
    return t;
  };

  /* Profile of visible size m: for each count j of visible +1 spins,
     lp[j] = log p_V(j) (summed over the C(m, j) configurations) and
     ell[j] = log p+_V(x_V) / p-_V(x_V) for any such configuration. */
  Model.prototype.profile = function (m) {
    let pr = this.cache.get(m);
    if (pr) return pr;
    const N = this.N, n = N - m, T = this.logTail(n);
    const lw = Math.log(this.w), lw1 = Math.log1p(-this.w);
    const tail = k => (k <= 0 ? 0 : k > n ? -Infinity : T[k]);
    const lp = new Float64Array(m + 1), ell = new Float64Array(m + 1), lv = new Float64Array(m + 1);
    for (let j = 0; j <= m; j++) {
      const c = this.logC(m, j);
      const lpos = c + j * this.la + (m - j) * this.lb + tail(this.half - j) - this.logZ;
      const lneg = c + (m - j) * this.la + j * this.lb + tail(this.half - (m - j)) - this.logZ;
      lp[j] = logaddexp(lw + lpos, lw1 + lneg);
      ell[j] = lpos - lneg;
      lv[j] = lp[j] + logVar(this.logitW + ell[j]);
    }
    const logU = logsumexp(lv, m + 1);
    pr = { m, lp, ell, logU, U: Math.exp(logU) };
    this.cache.set(m, pr);
    return pr;
  };

  // log D_m(lambda) = log E_{X_V ~ p_V} kl(beta_V || beta_{lambda,V})   (KL chain rule),
  // parameterized by the logit shift d = logit(lambda) - logit(w).
  Model.prototype.logDshift = function (m, d) {
    const pr = this.profile(m);
    const buf = new Float64Array(m + 1);
    for (let j = 0; j <= m; j++) buf[j] = pr.lp[j] + logKLshift(this.logitW + pr.ell[j], d);
    return logsumexp(buf, m + 1);
  };
  Model.prototype.logD = function (m, lam) { return this.logDshift(m, logit(lam) - this.logitW); };
  Model.prototype.D = function (m, lam) { return Math.exp(this.logD(m, lam)); };
  Model.prototype.U = function (m) { return this.profile(m).U; };

  /* Posterior histogram data for the mechanism figure: contexts drawn from p_V, their
     posterior under p and under q_lambda. */
  Model.prototype.posteriors = function (m, lam) {
    const pr = this.profile(m), d = logit(lam) - this.logitW, out = [];
    for (let j = 0; j <= m; j++) {
      const z = this.logitW + pr.ell[j];
      out.push({ mass: Math.exp(pr.lp[j]), b: sigmoid(z), bl: sigmoid(z + d) });
    }
    return out;
  };

  /* A schedule is a list of [visible size m, probability]. */
  Model.prototype.logDmuShift = function (sched, d) {
    const buf = sched.map(([m, pi]) => Math.log(pi) + this.logDshift(m, d));
    return logsumexp(buf, buf.length);
  };
  Model.prototype.logDmu = function (sched, lam) { return this.logDmuShift(sched, logit(lam) - this.logitW); };
  // Curvature of the risk in the logit a = logit(lambda) at the truth: H_mu = E_mu mmse.
  Model.prototype.H = function (sched) {
    return sched.reduce((s, [m, pi]) => s + pi * this.U(m), 0);
  };
  // Predicted gradient-descent half-time log 2 / (eta H_mu)
  Model.prototype.halfTime = function (sched, eta) { return LOG2 / (eta * this.H(sched)); };

  /* Largest mode-weight error sup{|w - lambda| : D_mu(p || q_lambda) <= eps},
     with lambda ranging over (lo, hi). D_mu is monotone on each side of w, so
     bisect on log of the logit offset. Returns TV = |w - lambda|. */
  Model.prototype.radius = function (sched, eps, lo, hi) {
    lo = lo == null ? 0 : lo; hi = hi == null ? 1 : hi;
    // With w = 1/2 and the full interval, reflection symmetry makes both sides equal.
    const symmetric = this.w === 0.5 && lo === 1 - hi;
    const le = Math.log(eps), a0 = this.logitW;
    const aMax = 2 * this.L0 * this.N + 60;
    const side = sgn => {
      const edge = sgn > 0 ? hi : lo;
      const aEdge = edge <= 0 ? -aMax : edge >= 1 ? aMax : logit(edge);
      const dMax = Math.abs(aEdge - a0);
      const at = t => this.logDmuShift(sched, sgn * Math.exp(t));
      let tHi = Math.log(dMax);
      if (at(tHi) <= le) return Math.abs(sigmoid(a0 + sgn * dMax) - this.w);
      let tLo = Math.log(1e-14);
      if (at(tLo) > le) return 0;
      for (let i = 0; i < 48; i++) {
        const mid = (tLo + tHi) / 2;
        if (at(mid) <= le) tLo = mid; else tHi = mid;
      }
      return Math.abs(sigmoid(a0 + sgn * Math.exp(tLo)) - this.w);
    };
    return symmetric ? side(1) : Math.max(side(1), side(-1));
  };

  const api = { Model, logit, sigmoid, binKL, logsumexp, logKLshift };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MIX = api;
})(typeof self !== 'undefined' ? self : this);
