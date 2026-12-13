// SharpRide II — traction continuation for pump.fun bonding curves,
// re-validated on this edition's kit (brakes ablated out, below).
//
// Winner-method basis (sibling 6h sprints, dev +0.99..+1.16 SOL,
// drawdown 0.065..0.078, ~96 coins): most coins fade, a handful run
// several x, and the repeatable edge is short continuation once a
// coin shows real traction — then letting the rare runner pay for
// the many small losers. Fees (~1.25% curve a side + tx fee) punish
// dust and a buy may spend at most 1% of real reserve, so entries
// wait for a reserve band where a stake can matter after fees.
// Exits are mechanical: hard stop, trailing stop once armed (the
// trail banks the runner), time limit for stalls. Sizing is
// asymmetric: small probe, pyramid adds only into strength, per-coin
// and total-exposure ceilings. Competing signals are ranked by
// inflow strength (net inflow x sqrt(distinct buyers)).
//
// Tail-risk brakes were built and ablated on this kit's dev
// window, and both were REMOVED on evidence (BUILD-NOTES.md):
//  - Mark-to-market equity brake (halve sizing past 3% DD, halt
//    probes past 6%): dev +1.035 -> -0.52 SOL. Fresh probes mark
//    down by fees/slippage immediately, so the brake throttles
//    exactly the early window where runners are found.
//  - Realized-PnL brake (cash + positions at cost, 4%/8%): dev
//    +0.585 SOL. Still binds after a mid-window realized dip and
//    halves the runner sizing that pays for everything.
//  - Flow-reversal exit (>1 SOL net outflow in 10 slots): dev
//    -0.55 SOL, win rate 22% -> 16%. Outflow prints are normal
//    profit-taking before continuation, not reversal.
// The tournament logic agrees with the ablation: only PnL > 0
// qualifies and places rank by PnL, so left-tail trimming that
// costs right-tail size lowers the chance of a paid place; a
// -1.18 stress median and a -0.6 one pay the same (nothing).
// Drawdown guardrail (50%) is never approached (dev DD 0.06).
// So this edition ships the proven parameter set unchanged,
// re-validated on this kit, with the brake code removed.
//
// Deterministic: no clock, randomness, I/O or environment reads.
// Insertion-ordered maps + total-order tie-breaks make the two
// graded executions byte-identical.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  lookback: number;
  minNetInflowSol: number;
  minBuys: number;
  minBuyers: number;
  minRise: number;
  maxRise: number;
  nearHighShare: number;
  reserveFloorSol: number;
  reserveCeilSol: number;
  probeSol: number;
  addSol: number;
  coinCapSol: number;
  addStep: number;
  dustFloorSol: number;
  buySlipBps: number;
  stopLoss: number;
  trailGiveback: number;
  trailArmGain: number;
  maxHoldSlots: number;
  stallGain: number;
  cooldownSlots: number;
  maxEntriesPerCoin: number;
  exposureCapSol: number;
}

export const DEFAULT_PARAMS: Params = {
  lookback: 30,
  minNetInflowSol: 1,
  minBuys: 3,
  minBuyers: 6,
  minRise: 0.18,
  maxRise: 0.8,
  nearHighShare: 0.9,
  reserveFloorSol: 20,
  reserveCeilSol: 60,
  probeSol: 0.06,
  addSol: 0.12,
  coinCapSol: 0.5,
  addStep: 0.05,
  dustFloorSol: 0.01,
  buySlipBps: 500,
  stopLoss: 0.1,
  trailGiveback: 0.25,
  trailArmGain: 0.15,
  maxHoldSlots: 60,
  stallGain: 0.1,
  cooldownSlots: 100,
  maxEntriesPerCoin: 2,
  exposureCapSol: 2.5,
};

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125; // protocol 95 bps + creator 30 bps

interface Print {
  slot: number;
  isBuy: boolean;
  sol: number;
  wallet: string;
  price: number;
}

interface Tape {
  seenCreate: boolean;
  prints: Print[];
  entriesUsed: number;
  cooldownUntil: number;
}

interface Held {
  openedSlot: number;
  peakValueSol: number;
  spentSol: number;
  lastBuyPrice: number;
  exitSent: boolean;
  everFilled: boolean;
}

export function createStrategy(params: Params = DEFAULT_PARAMS): Bot {
  const p = params;
  const tapes = new Map<Pubkey, Tape>();
  const book = new Map<Pubkey, Held>();
  const keepSlots = p.lookback + 5;

  const tapeFor = (mint: Pubkey): Tape => {
    let tape = tapes.get(mint);
    if (tape === undefined) {
      tape = { seenCreate: false, prints: [], entriesUsed: 0, cooldownUntil: -1 };
      tapes.set(mint, tape);
    }
    return tape;
  };

  const entryStrength = (tape: Tape, now: number, reserveSol: number): number | null => {
    if (!tape.seenCreate) return null;
    if (reserveSol < p.reserveFloorSol || reserveSol > p.reserveCeilSol) return null;
    const windowStart = now - p.lookback;
    const windowMid = now - p.lookback / 2;
    let anchorPrice = 0;
    let netInflow = 0;
    let freshInflow = 0;
    let buyCount = 0;
    let highPrice = 0;
    let lastPrice = 0;
    const buyers = new Set<string>();
    for (const print of tape.prints) {
      if (print.slot <= windowStart) {
        anchorPrice = print.price;
        continue;
      }
      if (anchorPrice === 0) anchorPrice = print.price;
      const signed = print.isBuy ? print.sol : -print.sol;
      netInflow += signed;
      if (print.slot > windowMid) freshInflow += signed;
      if (print.isBuy) {
        buyCount += 1;
        buyers.add(print.wallet);
      }
      if (print.price > highPrice) highPrice = print.price;
      lastPrice = print.price;
    }
    if (buyCount < p.minBuys || buyers.size < p.minBuyers) return null;
    if (netInflow < p.minNetInflowSol || freshInflow <= 0) return null;
    if (anchorPrice <= 0 || lastPrice <= 0) return null;
    const rise = lastPrice / anchorPrice - 1;
    if (rise < p.minRise || rise > p.maxRise) return null;
    if (lastPrice < highPrice * p.nearHighShare) return null;
    return netInflow * Math.sqrt(buyers.size);
  };

  const recentFlow = (tape: Tape, now: number, slots: number): number => {
    let net = 0;
    for (let i = tape.prints.length - 1; i >= 0; i -= 1) {
      const print = tape.prints[i]!;
      if (print.slot <= now - slots) break;
      net += print.isBuy ? print.sol : -print.sol;
    }
    return net;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const tradedNow: Pubkey[] = [];
      const tradedSet = new Set<Pubkey>();
      for (const event of batch.events) {
        if (event.event === 'CreateEvent') {
          tapeFor(event.mint).seenCreate = true;
        } else if (event.event === 'TradeEvent') {
          tapeFor(event.mint).prints.push({
            slot: event.slot,
            isBuy: event.is_buy,
            sol: Number(event.sol_amount) / LAMPORTS,
            wallet: event.user,
            price: Number(event.virtual_quote_reserves) / Number(event.virtual_token_reserves),
          });
          if (!tradedSet.has(event.mint)) {
            tradedSet.add(event.mint);
            tradedNow.push(event.mint);
          }
        }
      }
      for (const mint of tradedNow) {
        const prints = tapes.get(mint)!.prints;
        let drop = 0;
        while (drop < prints.length && prints[drop]!.slot <= now - keepSlots) drop += 1;
        if (drop > 0) prints.splice(0, drop);
      }

      const marks = new Map(batch.marks.map((mark) => [mark.mint, mark] as const));
      const pendingCount = new Map<Pubkey, number>();
      const sellPending = new Set<Pubkey>();
      for (const pending of state.pending.values()) {
        pendingCount.set(pending.order.mint, (pendingCount.get(pending.order.mint) ?? 0) + 1);
        if (pending.order.side === 'sell') sellPending.add(pending.order.mint);
      }

      const orders: OrderInput[] = [];
      const orderCap = state.hello.caps.max_orders_per_batch;
      const txFeeSol = Number(state.txFeeLamports()) / LAMPORTS;

      // Mark every held position once: exit value drives the exits.
      const exitValues = new Map<Pubkey, number>();
      for (const [mint, holding] of state.positions) {
        const curve = state.curves.get(mint);
        if (curve === undefined) continue;
        const mark = marks.get(mint);
        const vq = mark ? Number(mark.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
        const vt = mark ? Number(mark.virtual_token_reserves) : Number(curve.virtual_token_reserves);
        const tokens = Number(holding.token_amount);
        const value = ((tokens * vq) / (vt + tokens) / LAMPORTS) * (1 - CURVE_FEE) - txFeeSol;
        exitValues.set(mint, value);
      }

      // Exits first, always.
      for (const [mint, entry] of book) {
        const holding = state.positions.get(mint);
        if (holding === undefined) {
          if (!pendingCount.has(mint)) {
            book.delete(mint);
            const tape = tapeFor(mint);
            if (entry.everFilled) {
              tape.cooldownUntil = now + p.cooldownSlots;
            } else {
              tape.entriesUsed = Math.max(0, tape.entriesUsed - 1);
            }
          }
          continue;
        }
        entry.everFilled = true;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const exitValueSol = exitValues.get(mint);
        if (exitValueSol === undefined) continue;
        const costSol = Number(holding.cost_lamports) / LAMPORTS;
        if (exitValueSol > entry.peakValueSol) entry.peakValueSol = exitValueSol;

        let shouldExit = entry.exitSent;
        if (!shouldExit && exitValueSol < costSol * (1 - p.stopLoss)) shouldExit = true;
        if (
          !shouldExit &&
          entry.peakValueSol >= costSol * (1 + p.trailArmGain) &&
          exitValueSol < entry.peakValueSol * (1 - p.trailGiveback)
        ) {
          shouldExit = true;
        }
        if (!shouldExit && now - entry.openedSlot > p.maxHoldSlots && exitValueSol < costSol * (1 + p.stallGain)) {
          shouldExit = true;
        }
        if (!shouldExit || sellPending.has(mint) || orders.length >= orderCap) continue;
        entry.exitSent = true;
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: 10_000 });
      }

      let freeSol = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let exposureSol = 0;
      for (const [mint, entry] of book) {
        const chainCost = Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS;
        exposureSol += Math.max(entry.spentSol, chainCost);
      }

      const candidates: { mint: Pubkey; strength: number }[] = [];
      const adds: Pubkey[] = [];
      for (const mint of tradedNow) {
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete || pendingCount.has(mint)) continue;
        const tape = tapes.get(mint)!;
        const entry = book.get(mint);
        const reserveSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (entry === undefined) {
          if (tape.entriesUsed >= p.maxEntriesPerCoin || now < tape.cooldownUntil) continue;
          const strength = entryStrength(tape, now, reserveSol);
          if (strength !== null) candidates.push({ mint, strength });
        } else {
          if (entry.exitSent || !entry.everFilled) continue;
          if (entry.spentSol >= p.coinCapSol - p.dustFloorSol) continue;
          if (state.positions.get(mint) === undefined) continue;
          if (reserveSol > p.reserveCeilSol) continue;
          const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
          if (price < entry.lastBuyPrice * (1 + p.addStep)) continue;
          if (recentFlow(tape, now, p.lookback) < 0) continue;
          adds.push(mint);
        }
      }
      candidates.sort((a, b) => b.strength - a.strength || (a.mint < b.mint ? -1 : 1));

      const placeBuy = (mint: Pubkey, wantSol: number): number => {
        const reserveCapSol = (Number(state.maxBuyLamports(mint)) / LAMPORTS) * 0.97;
        let amount = Math.min(reserveCapSol, wantSol, p.exposureCapSol - exposureSol);
        if (amount > freeSol - txFeeSol) amount = freeSol - txFeeSol;
        if (amount < p.dustFloorSol || orders.length >= orderCap) return 0;
        orders.push({
          side: 'buy',
          mint,
          quote_lamports: BigInt(Math.floor(amount * LAMPORTS)),
          max_slippage_bps: p.buySlipBps,
        });
        freeSol -= amount + txFeeSol;
        exposureSol += amount;
        return amount;
      };

      // Adds into proven positions before new probes.
      for (const mint of adds) {
        if (orders.length >= orderCap) break;
        const entry = book.get(mint)!;
        const curve = state.curves.get(mint)!;
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const filled = placeBuy(mint, Math.min(p.addSol, p.coinCapSol - entry.spentSol));
        if (filled > 0) {
          entry.spentSol += filled;
          entry.lastBuyPrice = price;
        }
      }
      for (const candidate of candidates) {
        if (orders.length >= orderCap || slotsLeft <= 0) break;
        const curve = state.curves.get(candidate.mint)!;
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const filled = placeBuy(candidate.mint, Math.min(p.probeSol, p.coinCapSol));
        if (filled > 0) {
          book.set(candidate.mint, {
            openedSlot: now,
            peakValueSol: 0,
            spentSol: filled,
            lastBuyPrice: price,
            exitSent: false,
            everFilled: false,
          });
          tapes.get(candidate.mint)!.entriesUsed += 1;
          slotsLeft -= 1;
        }
      }
      return orders;
    },
  };
}
