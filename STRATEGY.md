# BTC Ledger — Strategy

## Goal

Keep the BTC, not gamble it. The score is `final BTC × (1 − worst drawdown)`,
and every trade costs 0.3% each way, so the bot trades rarely and only on a
confirmed, sizeable trend. Holding BTC the whole time scores exactly 1.0 and
takes no prize; the bot must beat that without taking a deep drawdown.

## Rules (exact)

All prices are BTC-quoted 15-minute closes of ETH, SOL and RAY against BTC.
All arithmetic is integer (`BigInt`); no floats, no randomness, no clocks,
no network, no files — the two grading runs always agree.

- **Entry.** Per asset, keep the last 16 closes. Buy 25% of total holdings
  when the 1-hour average close (last 4 closes) runs at least **1.2%**
  (`BUY_BPS = 120`) above the 4-hour average close (last 16 closes).
  At most 2 assets held at once, so a broad alt sell-off can take at most
  ~50% of holdings down with it.
- **Exit.** Sell the whole position when any of these fires:
  - the 1-hour average falls back below the 4-hour average (trend broken), or
  - the close falls 3% below the fill open (`STOP_BPS = 300`).
- **Fill tracking.** An order decided on one line is assumed filled at the
  next candle's open (the harness's rule). The bot only counts a position as
  held when the very next step arrives; if a step is skipped, the order was
  rejected and nothing is held.
- **Otherwise hold.** No other trades.

## Why the 1.2% filter

The naive one-candle momentum baseline trades 440 times on the practice
window and scores 0.62 BTC — fee bleed kills it. A plain 1h/4h moving-average
cross with a 0.4% filter trades 24 times and scores 1.0089. Raising the entry
filter to 1.2% cuts the trades to 8: it skips the false starts in flat
markets and only buys trends that are already sizeable. The filter was chosen
on a smooth curve (40 bps → 1.0089, 80 → 1.0140, 100 → 1.0246,
120 → 1.0283, 150 → 1.0235, 200 → 1.0029), not a single lucky point.

## Backtest (practice window, 2026-12-01T00:15Z – 2026-12-04T00:00Z, 288 steps)

Official `grade-local` on the kit, `--driver process`:

| | score | final BTC | worst drawdown | trades | fees |
|---|---|---|---|---|---|
| This bot | **1.0283** | 1.0429 | 1.41% | 8 (ETH 2, SOL 2, RAY 4) | 0.0061 |
| Hold BTC | 1.0000 | 1.0000 | 0.00% | 0 | 0 |
| 1-candle momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 | 0.2324 |

Robustness checks on the same data (local engine replica, verified to
reproduce `grade-local` exactly on three bots):

| Scenario | score |
|---|---|
| Full practice window | 1.0283 |
| First half (alts flat vs BTC: ETH +0.06%, SOL −0.88%, RAY +0.39%) | 0.9958 |
| Second half (alts rally +8–9% vs BTC) | 1.0276 |
| Mirrored window (the whole alt/BTC move reversed: alts fall ~8%) | 0.9903 |

The bot loses ~0.4% in a flat market, gains ~2.8% in a rally, and loses
~1% even in a full reversal — because the 1.2% filter keeps it out of most
of the falling market (only 4 trades in the mirrored window).

## What was tried and rejected

- Tighter stop (1.5–2%): same or worse full score, no crash benefit beyond
  what the entry filter already gives.
- Trailing stop (1.5–3% from the best close): no improvement.
- Faster exits (sell on 4/8 or 4/12 MA cross, or close below the 1h average):
  exits fire during normal pullbacks inside a rally and give back the upside.
- Larger positions (30% per buy, or 3 assets at once): more drawdown, no
  score gain.
- Lower entry filter (0.2–0.8%): more trades, more fee bleed, worse in every
  regime.

## Limitations (honest)

- The practice window is 3 days (Dec 1–4). The final window (Dec 11–14) is
  a different 3 days; nothing here guarantees it behaves the same.
- The edge is trend persistence in alt/BTC ratios. If the final window has
  no trend that clears 1.2%, the bot may trade very few times — but the
  minimum-trade bar (≥1 filled trade) is met in every regime tested,
  including the mirrored crash (4 trades).
- No position sizing by volatility, no regime detection, no per-asset
  tuning: all three assets share one rule, deliberately, to avoid
  overfitting a 288-step window.
