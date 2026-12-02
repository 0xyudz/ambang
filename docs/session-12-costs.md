# Session 12 — cost model with depth-based slippage estimate

## Files: six, not four

The contract lists four. `slippage-estimate.ts` and `swap-cost.ts` are not type
files, so `check:arch` requires a test for each. Six files, at the README's
per-session ceiling.

Tests live in `tests/unit/engine/costs/`, mirroring `core/engine/costs/`.

## `rebalanceCount` counts transitions, not days

`docs/brief/03-engine.md` §6 says:

> `rebalanceCount` is the number of days price exited the range during the
> simulation.

Read literally, a position that leaves once and stays out for 30 days is charged
`swapCost * 2 * 30` — sixty swap costs for one decision. `countExits` (session 10)
counts **transitions**, and that is what feeds this module. A rebalance is an
action taken once, not a cost that accrues daily.

The brief's own formula, `rebalanceCount * C_rebal`, only makes sense with the
transition count: `C_rebal` is already `C_entry + C_exit` for one round trip.

## Test 7 scenario, calibrated by measurement

The first two scenarios I built did **not** flip the sign, and the reason is worth
recording: impermanent loss from a 20% price move swamps the fee on a $500 position
in a low-volume pool, so `net` was already negative *before* costs. A test that
only asserts "negative with costs" would have passed while proving nothing.

The working scenario needs the price to **return** to near its entry so IL stays
small, while the position **leaves the range repeatedly** so rebalance costs
accumulate. Measured:

```
position $1,000   TVL $50,000   volume $10,000/day   fee tier 0.25%
range +-1% -> [99, 101]         window 30 days       3 exits

share        = 1000 / (50000 + 1000)                 = 0.0196078431
fee total    = 30 days x volume x tier x share x frac = 8.8235294118
IL           = |constantProductIl(100, 105)| x 1000  = 0.2974862478
entry        = 1000 x (0.0025 x 0.5 + 0.001) + 0.02   = 2.27
exit         = same function                         = 2.27
rebalances   = countExits(...)                       = 3
rebal cost   = 2.27 x 2 x 3                          = 13.62

net without costs = 8.8235294118 - 0.2974862478                          =  8.5260431639
net with costs    = 8.8235294118 - 0.2974862478 - 2.27 - 2.27 - 13.62    = -9.6339568361
```

The rebalance cost alone (13.62) exceeds the entire fee (8.82). That is the
headline and it is asserted separately.

The scenario is built from the real session 9–11 modules — `shareOfPool`,
`computeFeeSeries`, `constantProductIl`, `computeBounds`, `countExits` — so no
number in the test is invented. The arithmetic is in the test file's header so a
reader can check it on one line each.

## The sign assertion alone is too weak, and the sabotage proved it

Removing the `* 2` from `computeRebalanceCost` — the most likely bug in this
module — leaves `net` **still negative** (−2.83 instead of −9.63). The sign-flip
test passed under that sabotage.

So the sign flip is not sufficient evidence, and the test file does not rely on it
alone. What caught the sabotage was:

| Assertion | Catches the missing `* 2` |
|---|---|
| `matches the hand-computed values` (13.62) | yes |
| `charges two swap costs per rebalance` (2.27 → 4.54) | yes |
| `the rebalance cost alone is larger than the fee` | yes |
| `net without costs > 0 && net with costs < 0` | **no** |

The sign flip is kept because the contract asks for it and it states the product's
claim, but the magnitude assertions are what actually hold the code down.

## Guard-driven change: `estimateSlippage` validation

Written as four sequential `if` blocks, the validator hit `complexity: 9` against
a limit of 8, and `check:guards` failed. The fix was a table of
`[name, value, inRange]` triples — the same shape `swap-cost.ts` uses — not a
raised limit.

## Design notes

**Slippage is charged on the whole position, not on `swappedFraction`.** The swap
fee applies only to the fraction that is actually swapped; slippage applies to the
whole position because moving it into a new shape has a price impact regardless of
how much of it was already in the right ratio. At a 0.25% fee tier, a $10,000 zap
pays $25 in swap fees where a manual entry pays $12.50 — a real cost difference,
asserted as exactly $1.25 on the test's $1,000 position.

**The cap is visible in the return value.** When the raw estimate exceeds the cap,
the returned value equals the cap exactly, so the caller can detect it with
`slippagePct === cap` and label the figure as clamped. A cap that hid itself would
turn "this trade is too large for the pool" into "this trade costs 5%".

**`estimateSlippage` accepts `coefficient = 0`.** It means "no slippage modelled",
which is a legitimate configuration, and it returns `0`.

**No `costs/total-cost.ts`.** As the contract requires, `simulate()` in session 13
assembles the total. Adding a fourth module that also assembles it would create
two sources of truth for the same sum.

## Sabotage checks

| Sabotage | Tests failed |
|---|---|
| `swapCost * rebalanceCount` (dropped the exit leg) | **6 of 13** |
| Ignore `swappedFraction` in the swap fee | **7** across two files |
| Remove `Math.min(raw, cap)` | **3 of 17** |

The third is the sharpest: without the cap, a $10,000,000 position in a $1,000,000
pool reports **500% slippage**. That is not a large number, it is an impossible
one, and the assertion `pct <= cap` is what turns it into a failure.

## Test 7

`test 7 — costs flip the net sign on a low-volume pool > is positive without costs and negative with them`
passes by name, as required.

## Verification

```
lint        clean
typecheck   clean
test        640 passed (34 files)   — 599 before this session
check:arch  layer purity 38 files / file size 89 files, largest 322 /
            test coverage 31 source files, 25 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```
