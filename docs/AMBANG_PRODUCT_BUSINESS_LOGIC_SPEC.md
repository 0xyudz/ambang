# Ambang Product Business Logic Specification

**Version:** 1.0  
**Date:** 2026-12-08  
**Repository:** https://github.com/0xyudz/ambang  
**Branch:** feature/phase-7-research (commit 6963800)

---

## Executive Summary

Ambang is a research and verification tool for liquidity providers on Solana. It analyzes committed pool snapshots and live market data to answer four independent questions, through four independently accessible modules.

The product does **not** make investment recommendations, rank venues, or authorize simulation on the strength of market data alone. It does provide evidence-backed investigation, honest comparability assessment, and explicit authorization boundaries.

---

## Product Purpose

**Core Mission:** Enable liquidity providers to investigate, challenge, and verify their assumptions about individual liquidity pools, positions, and strategies using committed evidence and live market data.

**What Ambang Does:**
- Loads a committed catalogue of pool snapshots with recorded evidence.
- Loads live market data for pools on Solana.
- Answers specific analytical questions through four independent modules.
- Preserves data provenance and freshness throughout.
- Enforces authorization boundaries (default-deny for simulation).
- Never fabricates missing data.

**What Ambang Does NOT Do:**
- Make investment recommendations.
- Rank venues or pools.
- Authorize simulation on market data alone.
- Fabricate or interpolate missing data.
- Provide portfolio management or risk assessment across multiple positions.
- Predict future market behavior.

---

## Target User Problems

1. **"Which evidence establishes this pool as safe?"** (Pool Risk Passport)
   - Users need to understand pool identity, ownership, withdrawal mechanisms, and mechanism classification.
   - They need to see what has been recorded, what is missing, and what limitations exist.

2. **"What regime was this pool in during the window?"** (Historical Market Analysis)
   - Users need to understand observed price, volume, and trade behavior in a specific time window.
   - They need to know whether historical data is complete or missing.

3. **"How would this position differ on a different venue?"** (Cross-Venue Intelligence)
   - Users need to compare the same token pair across different venues.
   - They need explicit assessment of which metrics are genuinely comparable.

4. **"For a position that lost money, which term of the arithmetic did the damage?"** (Strategy Autopsy)
   - Users need to understand strategy assumptions and trade-offs.
   - They need to see which simulations are authorized and which are not.

---

## Four Module Responsibilities

### Module 1: Discover — Find a Pool

**Primary Questions Answered:**
- What pools are available?
- Which pools match a search query?
- What is the overview of one pool?

**What It Shows:**
- Unified search across committed catalogue and live CoinGecko.
- Pool listing with filters (DEX, mechanism, capability, coverage).
- Pool detail pages with overview, capability status, and navigation options.
- Market data availability and freshness status.

**Input Data:**
- Committed pool catalogue (snapshots).
- Live CoinGecko pool search and detail endpoints (via bridge).
- Registry and evidence for capability classification.

**Output:**
- Filtered pool lists.
- Pool detail pages with capability status and evidence summary.
- Links to Planner, Intelligence, and Research modules.

**Authorization Behavior:**
- Shows all pools, committed and live.
- Labels capability status (simulation-available, research-only, data-unavailable).
- Never withholds a pool; instead, explains what cannot be done with it.

**What It Must NOT Include:**
- Simulation or position analysis (Planner's job).
- Detailed pool conditions or stability analysis (Intelligence's job).
- Evidence investigation or historical regime analysis (Research's job).
- Pool ranking or investment recommendations.

**Boundaries:**
- Discover is a search and overview tool.
- Pool selection here leads to Planner, Intelligence, or Research.
- It does not answer "what should I do with this pool?"

---

### Module 2: Planner — Plan an LP Position

**Primary Questions Answered:**
- What would this position return?
- How sensitive is the return to range width?
- What do the assumptions mean for this pool?

**What It Shows:**
- Two-step workflow: select pool, configure position.
- Position sizing form (size, range, fee tier, lookback window).
- Simulation results (fees, IL, return, etc.).
- Receipt (all parameters, verifiable result).
- Two analysis doors (Stability, Rolling) for authorized pools.

**Input Data:**
- Committed pool snapshot (selected in Discover).
- Position parameters (entered in Configurator).
- Simulation engine (core/engine/simulate.ts).
- Market data (OHLCV, trades, volume from snapshot).

**Output:**
- Simulation result with fees, IL, return, assumptions, and limitations.
- Receipt (URL-encoded parameters + result, verifiable by scripts/verify.mjs).
- Links to Stability and Rolling re-analysis screens.
- Link to Intelligence for context.

**Authorization Behavior:**
- Simulation available only for committed pools classified as "verified-supported".
- Six unresolved pools (R01) remain unresolved; simulation unavailable.
- Market data never authorizes simulation; classification is the only gate.
- Research-only pools show explicit refusal with rule ID.
- Two analysis doors (Stability, Rolling) withheld for research-only pools.

**What It Must NOT Include:**
- Pool ranking or recommendation.
- General market monitoring (Intelligence's job).
- Evidence investigation (Research's job).
- Fabricated simulation results for unauthorized pools.

**Boundaries:**
- Planner answers "what would this position return?"
- It does not answer "should I do this?" or "how does this compare to other venues?"

---

### Module 3: Intelligence — Understand Pool Conditions

**Primary Questions Answered:**
- What are the observed market conditions for this pool?
- How complete is the recorded data?
- How sensitive are simulation results to window and parameters?

**What It Shows:**
- 8 panels in 3 groups:
  - **Venue Group** (recorded): Exit dependency, wrapper basis.
  - **Record Group** (recorded): Trading hours, data coverage.
  - **Run Group** (simulated): Resolution gap, venue comparison, fee audit, score audit.
- Trading hours and data coverage status.
- Two analysis doors (Stability, Rolling) for re-running simulations across parameters.
- Basic / Advanced view toggle for detail level.

**Input Data:**
- Committed pool snapshots and recordings.
- Simulation results (from one run, carried in link).
- Registry and mechanism classification.

**Output:**
- 8 analytical panels showing observed conditions and run comparisons.
- Links to Stability and Rolling re-analysis screens.
- Advice on window completeness and data gaps.

**Authorization Behavior:**
- Shows recorded panels (exit, basis, hours, coverage) for all pools.
- Shows simulated panels (resolution, venues, fee-audit, score) only for authorized pools.
- Withholds Stability and Rolling doors for research-only or data-unavailable pools.
- Explains why each door is withheld (rule ID and reason).

**What It Must NOT Include:**
- General simulation (Planner's job).
- Pool ranking or recommendation.
- Historical regime analysis or long-term trends (Research's job).
- Fabricated metrics for missing data.

**Boundaries:**
- Intelligence answers "what are the observed conditions?"
- It does not answer "should I do this?" or "would this be better elsewhere?"
- It shows what a Planner simulation revealed, not what the future will be.

---

### Module 4: Research — Investigate Evidence

**Primary Questions Answered:**
- What evidence establishes this pool's identity?
- What regime was this pool in during a window?
- How do comparable pools on different venues differ?
- For a strategy that lost money, which assumption was wrong?

**Four Sub-Modules:**

#### 4.1 Pool Risk Passport
- **Question:** What evidence establishes this pool as safe?
- **What It Shows:**
  - Pool identity, ownership, token classification.
  - Available evidence and mechanism classification.
  - Risk observations and known limitations.
  - Coverage status and data freshness.
  - Links to registry entries and audit trails.
- **Authorization:** Available for all pools (committed and live-only).
- **Status:** WORKING (fully implemented).

#### 4.2 Historical Market Analysis
- **Question:** What regime was this pool in during the window?
- **What It Shows:**
  - Observed OHLCV, volume, trade activity.
  - Data freshness, completeness, and observation windows.
  - Coverage gaps and reason for gaps.
  - Time range selector (supported ranges: 1h, 4h, 24h, 48h).
- **Authorization:** Available for all committed pools.
- **Data:** Real CoinGecko data via bridge (~48h OHLCV, ~24h trades actual windows).
- **Status:** WORKING (fully implemented).

#### 4.3 Cross-Venue Intelligence
- **Question:** How do comparable pools on different venues differ?
- **What It Shows:**
  - Token pair selector and pool matching.
  - Comparison table with metrics (liquidity, volume, fee, creation date).
  - Explicit comparability label for every metric (comparable/partial/unavailable).
  - Reason for each comparability decision.
  - Single-pool explanations (why comparison unavailable).
- **Authorization:** Available for all pools; analytical tool, not simulation.
- **Comparability Rules:**
  - Comparable: both sources have valid data, observation windows aligned.
  - Partial: one source only, or windows differ, or protocol semantics differ.
  - Unavailable: no data from either source.
- **Status:** WORKING (fully implemented).

#### 4.4 Strategy Autopsy
- **Question:** For a position that lost money, which term of the arithmetic did the damage?
- **What It Shows:**
  - Strategy assumptions (pool, tokens, position size, range, fee).
  - Range sensitivity trade-offs (narrow/medium/wide scenarios).
  - Authorization status and reason.
  - Qualitative analysis for research-only pools.
  - Link to Planner for authorized simulation.
- **Authorization:** 
  - Authorized pools: full analysis available.
  - Research-only pools: qualitative analysis only, no numerical simulation.
- **Status:** WORKING (fully implemented).

**Research Module Boundaries:**
- Research answers "what evidence exists?" and "how do things compare?"
- It does not make recommendations or rank venues.
- It never issues simulation results for unauthorized pools.
- It explicitly labels which data is comparable and why.

---

## User Journey

```
Discover
  → Select pool (committed or live)
    → Planner (position analysis)
    → Intelligence (pool conditions)
    → Research (four modules)
      → Pool Risk Passport (pool identity)
      → Historical Market Analysis (regime analysis)
      → Cross-Venue Intelligence (venue comparison)
      → Strategy Autopsy (strategy assumptions)
```

**Key Properties:**
1. All four destinations are independently accessible from Discover pool selection.
2. Planner → Intelligence link (after simulation).
3. Intelligence → Stability / Rolling links (re-analysis doors).
4. Research modules have back-to-Research links.
5. Pool context propagates correctly across transitions.
6. Capability status visible at all decision points.

---

## Feature Ownership Matrix

| Feature | Owner | Input | Output | Authorization |
|---------|-------|-------|--------|-----------------|
| Pool search | Discover | Query text, filters | Filtered list | Show all, label capability |
| Pool detail | Discover | Pool address | Overview, capability, links | Show all, label reason |
| Pool selection | Discover | User choice | Pool address | No gate |
| Position form | Planner | Pool address, params | Form with defaults | No gate on form |
| Simulation | Planner | Pool snapshot, params | Receipt with result | Simulation-available only |
| Stability/Rolling | Intelligence | Simulation result | Re-run grid | Simulation-available only |
| Venue panel | Intelligence | Pool snapshot | Exit, basis data | Show all |
| Record panel | Intelligence | Pool recordings | Hours, coverage | Show all |
| Run panel | Intelligence | Simulation result | Resolution, venues, fee-audit, score | Simulation-available only |
| Passport | Research | Pool snapshot | Identity, evidence, risk, limitations | Show all |
| Historical Analysis | Research | Pool address, range | OHLCV, volume, trades, coverage | Show all committed |
| Cross-Venue Intelligence | Research | Token pair | Comparisons with labels | Show all, label comparability |
| Strategy Autopsy | Research | Pool snapshot | Assumptions, trade-offs | Qualitative for all, numerical for authorized |

---

## Shared Data and Service Boundaries

### Market Client (app/src/state/market-client.ts)
- **Responsibility:** Browser's only door to live CoinGecko data.
- **Rules:**
  - Browser never reaches CoinGecko directly.
  - All calls via bridge endpoint (`/api/market`).
  - Payloads verified before use.
  - Errors reported as sentences, not exceptions.
- **Used By:** Discover (live search), Intelligence (live pools), Research modules.

### Capability System (app/src/state/capability.ts)
- **Responsibility:** Determine what Ambang can do with a pool.
- **States:**
  - `simulation-available`: Classification authorized the engine.
  - `research-only`: Mechanism identified, but engine has no model, or rule refused.
  - `data-unavailable`: No snapshot; mechanism unidentifiable.
- **Used By:** All modules (Discover, Planner, Intelligence, Research).

### Snapshot Lookup (app/src/pages/position/useSnapshotLookup.ts)
- **Responsibility:** Load committed pool snapshots.
- **Used By:** Planner (Configurator, Result), Intelligence, Research.

### Registry and Evidence (core/registry/)
- **Responsibility:** Define mechanism support and authorization rules.
- **Used By:** Capability system, Planner engine, all modules.

---

## Authorization and Data Availability Behavior

### Default-Deny Principle
- Simulation is unavailable by default.
- Simulation available only for committed pools classified as `verified-supported`.
- Six unresolved pools (R01) remain unavailable.
- CoinGecko data never authorizes simulation; classification is the sole gate.

### Evidence Requirements
- Pool identity requires a committed snapshot.
- Mechanism classification requires snapshot + registry evidence.
- Simulation requires classification + Standard S evidence.
- Research available independently of authorization (Passport, Historical, Cross-Venue).

### Data Provenance and Freshness
- **Committed Data:** Recorded in snapshot, timestamp explicit.
- **Live Data:** Retrieved from CoinGecko, freshness calculated from `retrievedAt`.
- **Derived Metrics:** Labelled as derived; source identified.
- **Missing Data:** Shown as gap, never as zero; reason provided.

### Honest Missing-Data Behavior
- If OHLCV unavailable: "Data not available" (not a 0% return).
- If fee information unavailable: "Not available on Solana" (not a 0% fee).
- If historical trades incomplete: Observation window stated, gap explained.
- If venue comparison impossible: "Comparable/partial/unavailable" labelled explicitly.

### No Fabricated Simulation Outputs
- Research-only pools show qualitative analysis only.
- No numerical simulation issued for unauthorized pools.
- Planner and Intelligence explicitly withhold results for unauthorized pools.
- Strategy Autopsy explains why simulation is unavailable, not invents results.

---

## Explicit Out-of-Scope Features

The following are explicitly NOT Ambang's responsibility:

1. **Pool Ranking or Venue Ranking**
   - No "best" designation for DEXes or pools.
   - No normalized score hiding incompatible data.

2. **Investment Recommendations**
   - No advice on whether to open a position.
   - No "buy/sell/hold/avoid" labels.

3. **Portfolio Management**
   - No cross-position analysis.
   - No portfolio-level risk assessment.

4. **Future Market Prediction**
   - Historical analysis does not imply future behavior.
   - No volatility forecasting.

5. **Cross-Network Comparison**
   - Currently Solana-only (future expansion possible, but out of current scope).

6. **Fee Optimization**
   - No recommendations on fee tier selection (Planner shows trade-offs, not rankings).

7. **Mechanism Equivalence**
   - CLMM and DLMM handled as partially comparable (not equivalent).
   - Different protocol semantics are never normalized away.

---

## Rules Preventing Feature Overlap

### Rule 1: Discover Does Not Simulate
- Discover shows capability status and links.
- Planner owns simulation and results.

### Rule 2: Intelligence Does Not Rank or Recommend
- Intelligence shows observed conditions.
- Research shows evidence and cross-venue comparisons.

### Rule 3: Research Does Not Authorize Simulation
- Research provides evidence and qualitative analysis.
- Planner engine + classification gate own authorization.

### Rule 4: Planner Does Not Show Long-Term Trends
- Planner shows one-window simulation.
- Intelligence and Research show historical regime.

### Rule 5: All Modules Respect Default-Deny
- No feature bypasses authorization.
- No module weakens R01 or other gates.

### Rule 6: Comparability Always Explicit
- Every Research comparison labels comparability.
- No implicit or fabricated comparisons.

### Rule 7: Provenance Preserved Throughout
- Freshness status visible where data shown.
- Completeness reason provided for gaps.
- Origin (live/cached-live/committed) identified.

---

## Expected Inputs and Outputs Summary

| Module | Input | Output | Authorization |
|--------|-------|--------|-----------------|
| **Discover** | Query, filters | Filtered pools, links | Label capability |
| **Planner** | Pool snapshot, params | Receipt, result | Simulate-only |
| **Intelligence** | Snapshot, recordings | 8 panels, re-run links | Show all, withhold runs |
| **Research** | Snapshots, live data | Evidence, comparisons | Show all, explain limits |

---

## Success Criteria for Business Logic

An Ambang implementation satisfies this spec if:

1. ✅ **Four modules are independent:** Discover → Planner, Intelligence, Research (all separately accessible).
2. ✅ **Authorization gates are enforced:** Simulation unavailable for research-only pools; default-deny respected.
3. ✅ **Data provenance preserved:** Freshness, completeness, origin visible everywhere.
4. ✅ **Missing data honest:** Never fabricated; gaps explained.
5. ✅ **Comparability explicit:** Every Research comparison labelled (comparable/partial/unavailable).
6. ✅ **No ranking or recommendation:** Research shows facts, not advice.
7. ✅ **Pool context propagates:** Same pool identity across modules.
8. ✅ **Capability status visible:** Every decision point shows why feature is available or withheld.
9. ✅ **No feature overlap:** Each module owns its responsibility; no duplication.
10. ✅ **Registry integrity:** Commits to registry don't require application code changes.

---

## End of Specification

This document defines the intended product behavior and feature boundaries. See `AMBANG_IMPLEMENTATION_GAP_AUDIT.md` for the analysis of actual implementation against this spec.
