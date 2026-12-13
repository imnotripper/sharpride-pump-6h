[![make.fun · u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/imnotripper/sharpride-pump-6h/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe/imnotripper/sharpride-pump-6h/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe)

# SharpRide II — Pump.fun Paper Sprint (Sharpest 6h)

Entry for the make.fun bounty
[u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe](https://make.fun/bounty/u-hamsyh-pump-fun-paper-sprint-sharpest-6h-67e30dbe):
10 SOL of paper money, pump.fun mints replayed over a fresh 6-hour
window after entries close, ranked by net PnL after fees (PnL > 0
qualifies for one of 8 paid places).

## Strategy

Reserve-gated traction continuation, the method that won the sibling
6h sprints (dev +0.99..+1.16 SOL): a coin is bought only once its
curve holds 20–60 SOL of real reserve and its tape shows net inflow
from ≥6 distinct buyers with price up 18–80% near its window high.
A 0.06 SOL probe, 0.12 SOL pyramid adds into +5% steps to a 0.5 SOL
per-coin ceiling (2.5 SOL total exposure), then mechanical exits:
10% hard stop, 25% trailing stop armed at +15%, 60-slot time exit.
Competing signals are ranked by inflow strength so scarce position
slots go to the strongest tape.

Tail-risk brakes aimed at the previous bot's stress-window left
tail (stress-20 median −1.18 SOL despite dev +1.164) were built
and ablated on this kit's dev window — and removed on evidence:
an MTM equity brake took dev +1.035 → −0.52 SOL, a realized-PnL
brake +0.585, a flow-reversal exit −0.55 (win rate 22% → 16%).
Only PnL > 0 qualifies and places rank by PnL, so trimming the
left tail at the cost of runner size lowers the paid-place
chance. Full ablation table in BUILD-NOTES.md.

## Layout

- `main.ts` — entrypoint (`node main.ts`, Node type-stripping)
- `strategy.ts` — the strategy, parameters in `DEFAULT_PARAMS`
- `vendor/makefun-bot.ts` — the kit's pumpfun-replay/v2 SDK
- `BUILD-NOTES.md` — design record and local grades

Deterministic: no clock, randomness, environment or network reads;
the grader's two executions are byte-identical.

## License

MIT — see [LICENSE](LICENSE).
