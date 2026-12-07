---
layout: essay
title: "From predicting the pieces to learning the whole"
date: 2026-12-06
description: Why a model can predict missing tokens well while getting the proportions of its data wrong, and how the mask schedule affects what the loss can detect.
tags: representation-learning
author: Yichao Cai
read_time: 12
lang: en
essay: true
lang_zh_url: /zh/blog/
permalink: /blog/2026/mode-blindness/
extra_stylesheets:
  - /assets/vendor/katex/katex.min.css
  - /assets/css/mode-blindness.css
extra_scripts:
  - /assets/vendor/katex/katex.min.js
  - /assets/vendor/katex/contrib/auto-render.min.js
  - /assets/js/posts/mode-blindness/mixture.js
  - /assets/js/posts/mode-blindness/page.js
---

Suppose a corpus contains equal amounts of code and prose, and a model describes each kind of text correctly but assigns three-quarters of its probability to code. The proportions are wrong, so we might expect the mistake to show up in its masked-prediction loss. Whether it does, however, depends on how much context the model gets to see.

Once the visible context identifies a passage as code, its completion depends mainly on the distribution within that regime. Changing how often code occurs in the corpus may then have little effect on the missing-token predictions. The same reasoning applies to prose, allowing the model to predict well within both regimes while getting their relative frequencies wrong.

Javen Qinfeng Shi and I study this gap in [_An Identifiability Theory of Masked Prediction: Mode Blindness and Mask Schedules_](https://arxiv.org/abs/2608.01383). We ask how far a model's distribution can be from the data when its masked-prediction loss is nearly optimal. In this post, I will use a simple mixture model to explain why that distance depends on the mask schedule. [The accompanying code](https://github.com/YichaoCai1/Masked-Prediction-Identifiability) contains the paper's experiments.

## The role of visible context

To see why context matters, recall that masked prediction hides part of an example and asks the model to predict it from what remains. The mask schedule chooses which coordinates are visible, so it determines the collection of prediction tasks on which the model is trained.

A short context may leave the model uncertain about whether it is completing code or prose. Its belief about the overall proportions still affects the prediction in that case, because either regime remains plausible. As the context reveals which regime produced the passage, those proportions have less influence on the completion.

Recovering the whole corpus distribution requires learning both the distribution _within_ each regime and how often each regime occurs. To separate these two requirements, our construction holds the first fixed and changes only the second. Every candidate remains a valid joint distribution with mutually compatible conditionals, so the mismatch arises even under this consistency requirement.

We call this lack of sensitivity to the global weights **mode blindness**. The paper's mode-pinning assumption makes precise the idea that sufficiently large visible contexts identify the mode with high confidence. Under that assumption, a fixed error in the global mode weight can incur exponentially small excess risk.

The interactive example below follows this construction using the paper's synthetic two-mode distribution: biased coin sequences conditioned on the sign of their sum. Leave the model's mode weight at 0.75, while the true weight is 0.5, and gradually reveal more tokens. The mode-weight error stays fixed throughout, but the prediction loss falls as the context makes the mode easier to recognize.

{% include posts/mode-blindness-mechanism.liquid %}

Throughout this analysis, the loss scores the **whole masked block jointly**, using conditionals induced by one joint distribution. This choice will matter when we turn to recovery guarantees. Losses that score each missing token separately can also suffer mode blindness, but their full-mask term does not provide the same control of the joint distribution.

## Decomposing the joint error

The figure leaves us with a puzzle: the model's global error stays fixed while the prediction loss becomes very small. The KL chain rule explains how both can happen at once. Keeping the within-mode distributions fixed, write the data distribution and a model with different mode weights as

$$
p = w p^+ + (1-w)p^-,
\qquad
q_\lambda = \lambda p^+ + (1-\lambda)p^-.
$$

Because the two components have disjoint supports and their internal distributions stay fixed, the total variation distance between the data and the model is exactly $\lvert w-\lambda\rvert$. In the opening example, this gives an error of $1/4$, regardless of which coordinates are masked.

To relate this global mismatch to the prediction loss, consider a masked set $K$ and its visible complement $V$. The KL chain rule gives

$$
\underbrace{\mathrm{kl}(w\Vert\lambda)}_{\text{joint mismatch}}
=
\underbrace{D_{\mathrm{KL}}(p_V\Vert q_{\lambda,V})}_{\text{mismatch in visible contexts}}
+
\underbrace{\mathfrak D_K(p\Vert q_\lambda)}_{\text{masked-prediction excess risk}}.
$$

The decomposition separates the mismatch in the visible contexts from the mismatch in predictions conditioned on those contexts. Training averages only the last term over the mask schedule; it does not score the probability that the model assigns to the visible context itself. Once the context identifies the mode, almost all of the joint mismatch can appear in the visible-context term, leaving very little for the prediction loss to detect.

This explains why the remaining signal depends on **residual mode uncertainty**, the uncertainty about the mode after seeing the context. If that context has already settled the mode, changing its prior weight barely changes the posterior. When the mode remains unresolved, however, the prior weight still affects the prediction, giving the loss a way to detect the wrong proportions.

<details class="mode-blindness-detail" markdown="1">
<summary>The posterior calculation</summary>

Let $\beta_V(x_V)$ be the posterior probability of mode $+$ under the data distribution. Reweighting shifts its log-odds by $\operatorname{logit}\lambda-\operatorname{logit}w$, which has little effect on a posterior already near 0 or 1 when the shift is bounded.

We measure the uncertainty that remains through the expected posterior variance,

$$
\operatorname{mmse}_p(Z\mid X_V)
=\mathbb E_p[\beta_V(1-\beta_V)].
$$

This quantity equals $w(1-w)$ when nothing is visible and vanishes when the context always identifies the mode. Averaging it over the schedule gives the sensitivity scale in the paper's two-sided bounds, which relate excess risk to

$$
\mathrm{kl}(w\Vert\lambda)\,
\mathbb E_{K\sim\mu}[\operatorname{mmse}_p(Z\mid X_{K^\complement})],
$$

uniformly over a fixed compact interval of mode weights containing the truth. The constants depend on that interval, as specified by the mode-sensitivity theorem in Section 5.2 of the paper.

</details>

## From identifiability to stable recovery

The decomposition explains why the loss can miss a global error, but we still need to quantify how much error can remain at a given loss level. Classical identifiability asks whether zero excess risk forces the model to equal the data distribution. Since training uses finite samples and approximate optimization, the corresponding question at a small, nonzero excess risk is just as relevant.

The **identifiability modulus** gives a quantitative answer by measuring the largest possible error among admissible models whose excess risk is at most $\varepsilon$:

$$
\mathfrak A^\mu_{\mathrm{TV}}(p,\varepsilon)
=\sup\left\{D_{\mathrm{TV}}(p,q):
q\in\mathcal Q(p),\ \mathfrak D_\mu(p\Vert q)\leq\varepsilon\right\}.
$$

Here $\mu$ is the mask schedule, and $\mathcal Q(p)$ contains joint distributions that cover the data's support. The constraint limits excess risk, the extra expected log loss incurred by using the model instead of the true distribution. Among the models that meet it, we measure error in total variation: the largest difference between the probabilities the two distributions assign to an event.

As the loss budget varies, the modulus traces a curve describing the stability of recovery. If the curve is already large at a tiny budget, near-optimal prediction still permits substantial distributional error. An objective may therefore identify the data distribution exactly at zero while requiring an extremely small excess risk before it guarantees a small error.

The plot below uses the reweighting family to make this distinction concrete. Each colored curve shows an attainable error within that family and therefore gives a **lower bound** on the full modulus. Comparing a schedule that always leaves half the sequence visible with schedules that sometimes reveal one token or none shows how strongly the curve depends on the conditioning context.

{% include posts/mode-blindness-modulus.liquid %}

<details class="mode-blindness-detail" markdown="1">
<summary>How these curves relate to the theorem</summary>

Under mode pinning, a schedule whose smallest visible context has size $v_{\min}$ permits a constant error once the excess-risk budget reaches an exponentially small scale:

$$
\mathfrak A^\mu_{\mathrm{TV}}(p,\varepsilon)
\geq\frac{1-c_0}{2}
\qquad\text{for }\varepsilon\geq C e^{-c v_{\min}}.
$$

The constants come from the paper's assumptions, with $c_0$ bounding the true mode weights away from the endpoints. The same construction forces block approximate-tensorization constants to grow at least exponentially with $v_{\min}$, so recovery bounds based on those constants weaken as the minimum visible-context size grows.

The interactive calculation searches over $\lambda\in(0,1)$, while the paper's plotted experiments use $\lambda\in[1/4,3/4]$. With $w=1/2$, this wider search lets the interactive curves approach error $1/2$, whereas the paper's curves saturate at $1/4$. The two searches agree below $1/4$ and are exact within their specified families. Computing the full modulus would require searching over all admissible models.

</details>

## Restoring sensitivity through the mask schedule

The same mechanism that causes mode blindness suggests how to restore sensitivity. If the schedule includes contexts that leave the mode uncertain, predictions on those contexts will still depend on the global proportions. The loss can then distinguish models with different mode weights.

Such masks need not hide everything: in the paper's mixture, leaving one or four tokens visible retains enough uncertainty to restore the signal. The general result assumes that low-visibility contexts preserve this uncertainty. Under that assumption, assigning probability $\pi_s(\mu)$ to masks with at most $s$ visible tokens gives a recovery bound of order $\sqrt{\varepsilon/\pi_s(\mu)}$ **within the reweighting family**.

Recovering the mode weights still leaves open the possibility of errors elsewhere in the distribution. Full masking addresses this broader problem under the joint-block objective, because with nothing visible the model must predict the entire example. If full masks occur with probability $\pi_0>0$, then

$$
D_{\mathrm{KL}}(p\Vert q)\leq\frac{\mathfrak D_\mu(p\Vert q)}{\pi_0},
\qquad
D_{\mathrm{TV}}(p,q)\leq\sqrt{\frac{\varepsilon}{2\pi_0}}.
$$

The guarantee now holds for every admissible model, including those with errors beyond mode reweighting. Positive full-mask probability is necessary for such **distribution-free linear KL control**, though particular data distributions can admit recovery guarantees without full masks. This is also where the choice of loss matters: a factorized per-token loss scores only individual-token marginals at the full mask, and those marginals do not generally determine the joint distribution.

The next experiment compares these interventions by moving a fraction of the schedule to masks that leave little context visible, while the remaining masks leave half the sequence visible. Adjust that fraction to compare the effect of leaving one or four tokens visible with hiding everything.

{% include posts/mode-blindness-schedule.liquid %}

Restoring this signal comes with harder prediction tasks. In the $N=1023$ mixture, the conditional entropies with 1, 2, or 4 visible tokens are only 0.21%, 0.35%, and 0.58% below the full-mask value, so much of the difficulty of predicting with no context remains. These masks restore sensitivity to the mode weights, but deciding how often to use them when training a neural network requires more than the recovery bounds alone.

<details class="mode-blindness-detail" markdown="1">
<summary>Why the same signal matters for optimization</summary>

The residual uncertainty also helps explain how quickly the mode weight can be learned. Parameterizing the model's weight as $\lambda=\sigma(a)$, the risk curvature at the truth within this family is

$$
H_\mu=\mathbb E_{K\sim\mu}[\operatorname{mmse}_p(Z\mid X_{K^\complement})].
$$

Local linearization predicts that gradient descent takes about $\log 2/(\eta H_\mu)$ steps to halve the error. A small residual uncertainty therefore means both a weak response to mode-weight error and slow local optimization in this model.

At $N=63$, the predicted half-time under the half-visible schedule is $1.11\times10^9$ steps, and neither population gradient descent nor any of five stochastic runs reaches the threshold within $10^5$ steps. Moving one mask in ten to leave a single token visible reduces the prediction to 770 steps. The observed recovery times are close to this prediction: 776 for population gradient descent and a median of 900 for stochastic gradient descent, with learning rate $\eta=0.1$.

Because these experiments optimize only the mixture weight while keeping the within-mode distributions fixed, they isolate the effect of the schedule on this particular direction of error.

</details>

<details class="mode-blindness-detail" markdown="1">
<summary>How common schedules allocate low-visibility masks</summary>

For a fixed number $s$ of visible tokens and growing sequence length $N$, the paper derives the following behavior for $\pi_s(\mu)$:

| Schedule                                                         | Low-visibility probability                              |
| ---------------------------------------------------------------- | ------------------------------------------------------- |
| Always leaves a fixed fraction visible                           | Zero for sufficiently large $N$                         |
| Independently masks each token at a fixed rate $t_0\in(0,1)$     | $\Theta(N^s t_0^N)$                                     |
| Draws a masking rate from a density continuous and positive at 1 | $\Theta(1/N)$; exactly $(s+1)/(N+1)$ for a uniform rate |
| Includes full masking with fixed positive probability            | $\Theta(1)$                                             |

A masking rate bounded away from 1 gives an exponentially small upper bound, but the sharper $\Theta(N^{s-1}t_{\max}^N)$ expression requires a regular density that is positive at its upper endpoint. A cap alone does not imply this rate; Appendix E gives the assumptions and derivations.

These probabilities describe the schedule's allocation of contexts. To determine its sensitivity to mode weights, we also need to know how quickly those contexts identify the mode in the data being modeled.

</details>

## Evidence from synthetic mixtures and natural text

The synthetic mixture lets us examine the mechanism without having to estimate the relevant expectations. At $N=1023$ and a fixed joint error of $1/4$, exact computation gives an excess risk of $1.44\times10^{-1}$ with nothing visible, falling to $4.33\times10^{-173}$ with 767 tokens visible. The global error is unchanged across these settings; what changes is how much of it the masked loss can detect.

The paper then changes the mask schedule and measures optimization within the same family to test the recovery predictions. Keeping the component distributions fixed makes it possible to relate the observed changes directly to the schedule's effect on the mode-weight signal.

<figure>
  <a href="{{ '/assets/img/posts/mode-blindness/synthetic-experiments.png' | relative_url }}">
    <img src="{{ '/assets/img/posts/mode-blindness/synthetic-experiments.png' | relative_url }}" width="1690" height="992" loading="lazy" alt="Four synthetic experiments: excess risk decreases with visibility, low-visibility masks reduce admissible mode-weight error, and optimization recovery times agree with the curvature prediction." data-zoomable>
  </a>
  <figcaption>Figure 2 from the paper. Excess risk decreases with visibility, low-visibility masks reduce the admissible mode-weight error, and measured recovery times agree with the curvature prediction. All experiments keep the component distributions fixed. Click the image for a larger view.</figcaption>
</figure>

<details class="mode-blindness-detail" markdown="1">
<summary>Further numerical checks</summary>

The fitted decay rates approach the reference rate $-\tfrac12\log(1-\theta^2)$, coming within 0.27% at $N=1023$. The sensitivity scale also tracks the exact loss across 98 settings with $w=1/2$: the ratio of excess risk to $\mathrm{kl}(w\Vert\lambda)\operatorname{mmse}$ stays between 4.000 and 4.408.

At $N=1023$, adding 1% full masks increases the excess risk of a fixed reweighting by about $4.8\times10^{112}$ relative to the half-visible schedule. To express the effect in sampling terms, the paper estimates how many masked examples are needed for a mode-weight error of $1/4$ to shift the average loss by one standard error. That count falls from $5.9\times10^{115}$ to $1.6\times10^4$ when about one mask in $N$ hides everything. The calculation concerns the controlled distribution and does not provide a sample-complexity guarantee for a trained language model.

</details>

For natural text, the first question is how quickly visible context identifies a meaningful regime. Unlike in the synthetic mixture, the true posterior is unavailable, so the remaining uncertainty has to be estimated. We examined it by comparing code with prose and German with English.

<figure>
  <a href="{{ '/assets/img/posts/mode-blindness/natural-text-uncertainty.png' | relative_url }}">
    <img src="{{ '/assets/img/posts/mode-blindness/natural-text-uncertainty.png' | relative_url }}" width="1647" height="511" loading="lazy" alt="Estimated residual label uncertainty decreases with visible text length for code versus prose and German versus English." data-zoomable>
  </a>
  <figcaption>Figure 8 from the paper. Estimated residual label uncertainty decreases as more text becomes visible. Short and long contexts use separate estimators; bands extend to the held-out Brier score.</figcaption>
</figure>

Estimated uncertainty falls about 183-fold for code and prose between 1 and 1,024 visible tokens, and about 91-fold for German and English up to 256 tokens. Although both comparisons show a decline, its form differs from the exponential behavior of the synthetic construction: over the reliable range, power laws with exponents between $-1.15$ and $-0.94$ fit better than exponentials.

This difference needs to be interpreted with care because the measurements use fitted predictors as proxies for the true posterior. They neither establish nor rule out exponential decay of the true uncertainty. Their role is to examine the data geometry assumed by the theory; they leave mode-weight recovery in a trained masked language model untested.

## Implications for mask design

In my [earlier post on InfoNCE]({{ '/blog/2026/what-does-infonce-do-to-representation-geometry/' | relative_url }}), I asked which properties a learning objective actually constrains. Masked prediction brings this question to the conditioning context: once the context identifies a regime, predicting the rest of the example may provide little information about that regime's overall frequency. Interpreting a low prediction loss therefore requires understanding both which contexts the schedule reveals and what those contexts tell us about the data.

The theory makes this dependence precise for population objectives over distributions, with low-visibility recovery bounds restricted to the reweighting family. Its mode-pinning assumption requires all sufficiently large visible sets to reveal the mode reliably, which can be restrictive when information is unevenly distributed across coordinates. With more than two modes, the relevant uncertainty is described by a posterior covariance matrix. These qualifications leave open the problem of extending recovery guarantees to broader model classes and practical training.

For mask-schedule design, this suggests paying attention to whether the prediction tasks still depend on the global distinctions we want the model to learn. In the mixture example, we can assess that dependence exactly by measuring the uncertainty each context leaves unresolved. The practical challenge is to retain enough of these informative tasks while also learning the distributions within modes.

---

**Paper:** [An Identifiability Theory of Masked Prediction: Mode Blindness and Mask Schedules](https://arxiv.org/abs/2608.01383) · [PDF](https://arxiv.org/pdf/2608.01383)

**Paper authors:** Yichao Cai and Javen Qinfeng Shi, Australian Institute for Machine Learning, Adelaide University · Responsible AI Research Centre

**Code:** [Masked-Prediction-Identifiability](https://github.com/YichaoCai1/Masked-Prediction-Identifiability)

<details class="mode-blindness-detail" markdown="1">
<summary>Related reading and citation</summary>

- [Promises and pitfalls of generative masked language modeling](https://openreview.net/forum?id=BTkaKA74mS), Li et al., ICML 2024. Joint recovery bounds through block approximate tensorization.
- [Statistical efficiency of score matching: the view from isoperimetry](https://openreview.net/forum?id=TD7AnQjNzR6), Koehler, Heckett and Risteski, ICLR 2023. Recovery through functional inequalities, including failures to recover mixture weights.
- [Block factorization of the relative entropy via spatial mixing](https://doi.org/10.1007/s00220-021-04237-1), Caputo and Parisi, Communications in Mathematical Physics, 2021. The block factorization underlying approximate tensorization.
- [Understanding masked autoencoders via hierarchical latent variable models](https://doi.org/10.1109/CVPR52729.2023.00765), Kong et al., CVPR 2023. How masking choices affect latent-variable recovery.

```bibtex
@article{cai2026identifiability,
  title   = {An Identifiability Theory of Masked Prediction:
             Mode Blindness and Mask Schedules},
  author  = {Cai, Yichao and Shi, Javen Qinfeng},
  journal = {arXiv preprint arXiv:2608.01383},
  year    = {2026}
}
```

</details>
