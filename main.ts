// SharpRide II — entrypoint for Pump.fun Paper Sprint: Sharpest 6h
// Trader Wins (free entry, 8 paid places, ranked by net PnL on a
// fresh 6-hour final window, PnL > 0 to qualify).
//
// Deterministic paper-trading bot on pumpfun-replay/v2: one JSON
// line per batch on stdin, at most one reply per batch, no clock /
// environment / randomness / network, so the grader's two executions
// produce byte-identical action logs.
//
// Strategy (strategy.ts): reserve-gated traction continuation —
// probe, pyramid adds into strength, hard stop / trailing stop /
// time exit, signals ranked by inflow strength. Equity-brake and
// flow-exit tail-risk variants were ablated on this kit and removed
// on evidence (BUILD-NOTES.md has the table and final grades).
//
// Run by the grader as `node /bot/main.ts` (Node strips the types).

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
