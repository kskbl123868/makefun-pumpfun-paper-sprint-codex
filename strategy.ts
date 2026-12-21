import type { Bot, OrderInput } from './vendor/makefun-bot.ts'

const SOL = 1_000_000_000
const MIN_BUY = 10_000_000n
const params = {
  age: 180, depth: 27, ceiling: 50, maxDrop: 0.35,
  trades: 75, arrivals: 35, minReturning: 6, fullSizeReturning: 14, window: 50, stake: 1.25,
  stop: 0.22, trail: 0.30, hold: 480,
}

// Each first purchase counts once in the mint's lifetime. In the rolling
// window we measure the arrival rate separately from subsequent purchases.
class Activity {
  buyers = new Map<string, number>()
  flow: { slot: number, fresh: boolean, returning: string | undefined }[] = []
  newcomers = 0
  returning = new Map<string, number>()
  peak = 0
  probed = false
  entries = 0

  observe(slot: number, user: string, buy: boolean, reserve: number, window: number) {
    const first = this.buyers.get(user)
    const fresh = buy && first === undefined
    if (fresh) {
      this.buyers.set(user, slot)
      this.newcomers++
    }
    // Count each returning wallet once. The counter keeps it in the window
    // until its last purchase expires, even when it submitted several buys.
    const returning = buy && first !== undefined && slot - first >= window ? user : undefined
    if (returning) this.returning.set(user, (this.returning.get(user) ?? 0) + 1)
    this.flow.push({ slot, fresh, returning })
    this.peak = Math.max(this.peak, reserve)
    while (this.flow[0].slot <= slot - window) {
      const expired = this.flow.shift()!
      if (expired.fresh) this.newcomers--
      if (expired.returning) {
        const n = this.returning.get(expired.returning)!
        if (n === 1) this.returning.delete(expired.returning)
        else this.returning.set(expired.returning, n - 1)
      }
    }
  }
}

type Plan = { start: number, peak: number, probe: boolean, exiting: boolean }

export function makeTrader(): Bot {
  const p = params
  const market = new Map<string, Activity>()
  const plans = new Map<string, Plan>()
  const traded = new Set<string>()
  let highWater = 0
  let firstSlot: number | undefined
  return {
    onBatch(state, batch) {
      const { slot, positions, curves } = state
      firstSlot ??= slot
      const { caps, fees } = state.hello
      const tx = state.txFeeLamports()
      const keep = 1 - (fees.protocol_bps_fallback + fees.creator_bps_fallback) / 10_000

      const moved = new Set<string>()
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') market.set(e.mint, new Activity())
        if (e.event === 'TradeEvent') {
          market.get(e.mint)?.observe(slot, e.user, e.is_buy, Number(e.virtual_quote_reserves), p.window)
          moved.add(e.mint)
        }
        if (e.event === 'CompleteEvent') market.delete(e.mint)
      }
      for (const f of batch.fills) {
        if (f.status === 'filled' && f.side === 'buy' && BigInt(f.quote_lamports) >= MIN_BUY) {
          traded.add(f.mint)
        }
      }

      // A pending exit neither frees a position nor releases its cost budget.
      const busy = new Set<string>()
      let deployed = 0n
      for (const { order } of state.pending.values()) {
        busy.add(order.mint)
        if (order.side === 'buy') deployed += BigInt(order.quote_lamports)
      }
      const orders: OrderInput[] = []
      let free = state.freeCashLamports() - 50_000_000n
      let equity = Number(state.cash)
      for (const [mint, pos] of positions) {
        deployed += pos.cost_lamports
        const c = curves.get(mint)!
        // Estimate proceeds using visible reserves and the constant-product sell quote.
        const gross = c.virtual_quote_reserves * pos.token_amount / (c.virtual_token_reserves + pos.token_amount)
        const value = Number(gross) * keep - Number(tx)
        equity += value
        const multiple = value / Number(pos.cost_lamports)
        let plan = plans.get(mint)
        if (!plan) {
          plan = { start: slot, peak: 1, probe: market.get(mint)?.entries === 0, exiting: false }
          plans.set(mint, plan)
        }
        plan.peak = Math.max(plan.peak, multiple)
        if (multiple < 1 - p.stop || multiple < plan.peak * (1 - p.trail) ||
            slot - plan.start >= (plan.probe ? 5 : p.hold) || slot - c.reserves_slot >= 35) {
          plan.exiting = true
        }
        // Keep the exit latched through a failed transaction or a bounce.
        if (plan.exiting && !busy.has(mint) && orders.length < caps.max_orders_per_batch) {
          orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 })
          busy.add(mint)
          free -= tx
        }
      }
      for (const mint of plans.keys()) if (!positions.has(mint)) plans.delete(mint)
      highWater = Math.max(highWater, equity)
      const drawdown = 1 - equity / highWater
      // Taper large orders from 10% drawdown to zero at 23%.
      const scale = Math.max(0, Math.min(1, (0.23 - drawdown) / 0.13))
      let spaces = caps.max_open_positions - state.committedPositionCount()
      for (const mint of moved) {
        if (orders.length >= caps.max_orders_per_batch) break
        const t = market.get(mint)
        const pos = positions.get(mint)
        if (!t || busy.has(mint) || plans.get(mint)?.probe || t.entries >= 4) continue
        if (!pos && (spaces <= 0 || t.entries > 0)) continue

        const c = curves.get(mint)!
        const age = slot - c.created_slot!
        const reserve = Number(c.real_quote_reserves) / SOL
        // At fixed k, marginal price is proportional to virtual quote squared.
        const pullback = 1 - (Number(c.virtual_quote_reserves) / t.peak) ** 2
        const active = age >= p.age && reserve >= p.depth && reserve <= p.ceiling &&
          t.flow.length >= p.trades && t.newcomers >= p.arrivals &&
          t.returning.size >= p.minReturning && pullback <= p.maxDrop
        // Spread the minimum turnover across liquid launches. In a quiet
        // window, ease only the small-order criteria if breadth is lagging.
        const quiet = slot - firstSlot > 30_000 && traded.size < 25
        const probe = !t.probed && traded.size < 32 && age >= 3 && age < 70 &&
          reserve >= (quiet ? 2 : 6) && t.newcomers >= (quiet ? 4 : 10)
        if (!active && !probe) continue

        // A single wave of new buyers earns a small initial allocation. Require
        // returning demand for full size and discount the upside near completion.
        const demand = Math.min(1, t.returning.size / p.fullSizeReturning)
        const headroom = Math.min(1, (85 - reserve) / 40)
        const target = active ? p.stake * scale * demand * demand * headroom : 0.011
        const remaining = BigInt(Math.floor(target * SOL)) - (pos?.cost_lamports ?? 0n)
        const cap = state.maxBuyLamports(mint)
        const spend = remaining < cap ? remaining : cap
        if (spend < MIN_BUY || free < spend + tx || deployed + spend > 2_500_000_000n) continue
        orders.push({ side: 'buy', mint, quote_lamports: spend, max_slippage_bps: active ? 1200 : 600 })
        if (active) t.entries++
        else t.probed = true
        if (!pos) spaces--
        free -= spend + tx
        deployed += spend
      }
      return orders
    },
  }
}
