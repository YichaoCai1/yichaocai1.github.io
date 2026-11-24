<!-- raw-agenda-content -->

---

id: predictive
label: Predictive state
short: Concepts & future behavior
theme: violet
question: What must a predictor remember about the world?
summary: From concept identifiability to conversational memory and the distinctions needed for future use.
objective_title: Predict what comes next
structure_title: Recover meaningful distinctions
limits_title: Locate the boundary of the claim
design_title: Test future use
papers: [ipta, contextfact]
directions: [ntp, finite, agents]

---

## Objective

Next-token prediction rewards representations that support continuation prediction. The question is what internal distinctions that objective requires. In long-term conversation, a related question is which facts and context a memory must retain for later queries.

## Structure

Under explicit generative assumptions, next-token prediction can recover latent concept posterior structure, connecting prediction to interpretable concepts.

## Limits

A result for a specified generative process does not establish every form of predictive or action-ready state. One-step prediction leaves further questions about future behavior.

## Design

For conversational memory, preserve the context needed to interpret each fact and organize evidence across sessions. The ongoing agenda asks which distinctions persist under rollout. Future directions examine how capacity, precision, and action change the state that needs to be preserved.

## Scope

The published concept-posterior result relies on the generative assumptions in I Predict Therefore I Am. ContextFact provides empirical evidence about memory construction and retrieval on conversational benchmarks, without establishing predictive-state identifiability. The predictive-state, finite-capacity, and action-conditioned questions below remain ongoing work or future directions.

## Evidence ipta

Establishes concept-posterior identifiability under explicit assumptions on the data-generating process.

## Evidence contextfact

Studies what conversational memory must preserve for later queries. Context-preserving facts and source-grounded entity representations improve access to evidence across turns and sessions.

## Next

Which predictive distinctions survive recursion, compression, and intervention?
