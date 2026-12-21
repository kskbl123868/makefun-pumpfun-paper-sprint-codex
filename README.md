[![make.fun bounty](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/kskbl123868/makefun-pumpfun-paper-sprint-codex/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a/kskbl123868/makefun-pumpfun-paper-sprint-codex/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a)

# Pump.fun 6H Paper Sprint

An entry for the make.fun bounty [Pump.fun 6H Paper Sprint (Dec 21)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-21-e01d521a). The bot starts with 10 paper SOL and trades only in the replay.

## Strategy

Launch transactions often arrive together. The main signal looks for sustained interest after that burst, when newcomers are buying alongside earlier participants. It measures activity over the last 50 slots on each mint. A wallet contributes to the newcomer count only on its first buy. A returning wallet must buy again at least 50 slots after its first purchase. It counts once while at least one such buy remains in the window.

- **Main entry.** Wait at least 180 slots from creation. Require 27–50 SOL of real reserves. The rolling window must contain at least 75 trades, 35 first-time buyers and 6 distinct returning buyers. Skip curves more than 35% below their peak implied price. At constant product, marginal price moves with the square of the virtual quote reserve.
- **Sizing.** Target up to 1.25 SOL per mint. With fewer than 14 distinct returning buyers, multiply the target by `(returning wallets / 14)²`. Reduce it further above 45 SOL of real reserves as the curve approaches completion. Recheck the signal for each of at most four buy attempts, with one order in flight per mint. Each buy respects the 1% reserve cap and allows up to 12% slippage.
- **Breadth.** Until 32 mints have qualifying buys, buy 0.011 SOL at a time on liquid launches aged 3–69 slots. Look for 10 new buyers and 6 SOL of reserves. After 30,000 elapsed slots with fewer than 25 mints, accept 4 buyers and 2 SOL for these small trades. Limit entry slippage to 6% and exit after five slots from the first observed holding. A mint can qualify later for the main signal.
- **Exits.** Estimate liquidation proceeds from visible reserves after sell and transaction fees. Exit on a 22% loss, a 30% fall from the best proceeds-to-cost ratio, 35 slots without a trade, or 480 slots in the main trade. Sell the entire holding and retry failed exits. Exits accept any price. A two-slot delay, failed orders and abrupt sales can push losses past the trigger.
- **Portfolio.** Count pending buys against cash, the five-position limit and a 2.5 SOL aggregate cost limit. Keep 0.05 SOL available for transaction fees. Scale the main target down linearly between 10% and 23% estimated portfolio drawdown. Small trades for breadth can still run. The harness closes positions at curve completion and at replay end.

## Results

The final local grade earned **+5.743475204 SOL** after fees on the kit's 24-hour dev sample. All trading guardrails passed. The bot had 101 fills and 42 qualifying round trips across 41 mints (minimum 20), with **4.31% maximum drawdown** (limit 50%). Seven orders were rejected and four transactions failed. Curve and transaction fees totaled 0.299782725 SOL. The double-fee replay earned +5.3790 SOL.

The top three coins contributed 68% of gross gains. Removing them leaves +1.64 SOL net, below the previous entry's +1.949 SOL dev score.

Both executions matched and the local regrade reproduced byte for byte. The local process driver used Node 24.22.1 with a temporary pipe adapter for the host's subprocess I/O restriction. The result hash is specific to this local grading environment. No transcript bundle was supplied, so the grader marked the run ranked but ineligible for prizes.

- Action log SHA-256 `23dbe4623cb5ff6de20ab85aac408dda9bb8f953c6dc19833c5d68711adcc3f6`
- Result SHA-256 `9b6d20c00a397c7c9c4af34597a8f14ebf9699ce506a0957c3af1df4c786b68b`

### Stress comparison

| Variant | Dev net SOL | Stress median SOL | Stress p10 SOL | Losing copies |
| --- | ---: | ---: | ---: | ---: |
| Pullback on active curves | +2.4031 | −2.01 | −2.48 | 15/20 (75%) |
| Size by repeat purchases | +7.0877 | −1.01 | −1.87 | 11/20 (55%) |
| **Distinct returning wallets** | +5.7435 | **−0.40** | **−1.29** | **13/19 (68.4%)** |

The distinct-wallet run was interrupted after 19 of 20 copies. Its figures use the rounded progress log and the kit's nearest-rank percentiles. The missing copy is excluded. On the same first 19 copies, repeat purchases had a better median (−0.12 SOL) and fewer losses (10/19), but a worse p10 (−1.75 SOL). I chose distinct wallets for the smaller downside in the worst copies.

**Overfitting risk is high.** All variants were developed on the same 24-hour sample. Stress copies remix that sample's trades and cannot establish an edge on a future six-hour window. In a separate diagnostic with a fresh account per six-hour quarter and replay seed 1, net PnL was +1.40, −0.02, +0.70 and +2.04 SOL, with 32–36 qualifying mints per quarter. The quiet quarter passed the trading guardrails and still lost money.

## Local grading

Use Node 22.18 or newer with the competition kit in the sibling directory shown below. There are no dependencies to install. The CLI starts `main.ts` and supplies the replay over standard input. `strategy.ts` contains the trading logic. `vendor/makefun-bot.ts` is the byte-identical SDK from the kit.

```sh
kit=../kit-pumpfun-paper-sprint-codex
cmp "$kit/sdk/ts/makefun-bot.ts" vendor/makefun-bot.ts
node "$kit/cli/makefun.mjs" grade-local --kit "$kit" --bot . --worktree --driver process
node "$kit/cli/makefun.mjs" grade-local --kit "$kit" --bot . --worktree --driver process --stress
```

Omit `--worktree` to grade the committed snapshot. The grader executes the bot twice and compares action logs. All timing in the strategy comes from replay slots. It reads no environment variables, wall clock, external data or random numbers.
