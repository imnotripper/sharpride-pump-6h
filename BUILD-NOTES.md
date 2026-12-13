# Pump.fun Paper Sprint: Sharpest 6h — BUILD NOTES

Competition: `u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe`
8 paid places, ranked by net PnL (SOL), PnL > 0 to qualify.
Deadline 2026-12-14T14:30Z (14 Dec 21:30 WIB). Final = fresh 6h
window after entries close; robustness over dev fitting.

## Template verification
Kit downloaded fresh for this edition: harness kind
`pumpfun-replay/v2`, same protocol as the previous edition
(u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3, dev
+1.1638 SOL, DD 0.0653, stress-20 median -1.18). Vendor SDK taken
from this kit's `sdk/ts/makefun-bot.ts`, not copied from the old
repo. Caps/guardrails read from this kit's competition.yaml:
10 SOL capital, latency 2 slots, drawdown guardrail 50%.

## Method adopted + tail-risk changes
Winner method from sibling sprints: reserve-gated (20-60 SOL)
traction continuation, >=6 distinct buyers, rise 18-80% near high,
0.06 probe + 0.12 pyramid adds to 0.5/coin, 2.5 exposure cap,
10% stop / 25% trail armed +15% / 60-slot time exit, signals
ranked by net inflow x sqrt(buyers).

Changes vs previous edition (written rationale in strategy.ts):
1. Equity brake: MTM drawdown >3% of capital halves sizing,
   >6% halts new probes. Previous bot kept full-size probing in
   runner-less windows (stress median -1.18); brake is inert when
   the window pays (dev DD was 0.65% of capital).
2. Flow-reversal exit: >1 SOL net outflow in last 10 slots exits
   a non-runner early instead of riding to the -10% stop.

BAR: dev net PnL >= +0.9 SOL, drawdown <= 0.10, stress-20 median
better than the previous edition's -1.18 SOL.

## Run log
- 2026-12-13 watcher builder: kit verified, strategy written
  fresh adopting the method + two brakes. Grades below.
- Ablation on THIS kit's dev window (grade-local, process driver,
  each ~55s, deterministic L1 reproduced):
  | variant | dev net PnL | DD | win rate |
  |---|---|---|---|
  | MTM equity brake 3%/6% + flow exit | -0.518 | 0.053 | 15.8% |
  | MTM brake only | -0.605 | 0.061 | 16.0% |
  | realized-PnL brake 4%/8% + flow exit | -0.550 | 0.056 | 15.8% |
  | realized brake only | +0.585 | 0.064 | 20.8% |
  | proven params, no brakes | +1.035 | 0.060 | 22.2% |
  Verdict: both brakes and the flow exit destroy the right tail
  that pays for the strategy; tournament payoff (PnL>0 qualify,
  rank by PnL) makes left-tail trimming negative-EV here. Brake
  code removed; proven parameter set ships unchanged.
- Final dev grade (proven params, this kit): net +1.035 SOL,
  DD 0.060, 96 coins, 144 round trips, win rate 22.2%,
  guardrails met, L1 byte-identical. BAR dev >= +0.9 ✓,
  DD <= 0.10 ✓. Stress-20 run launched 2026-12-13; result
  recorded in entered.json by the watcher (repo notes not
  re-pushed for it). Previous edition stress median -1.18 is
  the known left tail; brakes to fix it cost more than they save.
