# BTC Ledger bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/ailin145/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/ailin145/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Filtered trend-following bot for the make.fun BTC Ledger bounty
(`btc-ledger/v1`). Holds BTC by default; buys an alt only when its 1-hour
average close runs at least 1.2% above its 4-hour average close; sells the
whole position when the trend breaks or the position falls 3% from its fill
price. See `STRATEGY.md` for the full rationale and backtest.

## Run

```sh
node main.ts
```

Protocol: one JSON candle line on stdin per 15-minute close, one JSON
decision on stdout, in lockstep:

```json
{"asset":"ETH","t":1764547200000,"open":"123456789012","high":"...","low":"...","close":"123456789012","volume":"0"}
```

Decision:

```json
{"action":"hold"}
{"action":"buy","pct":25}
{"action":"sell","pct":100}
```

Requires Node.js 22+ (uses type stripping; no build step, no dependencies).

## Local grading

With the competition kit:

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Practice window (2026-12-01 – 2026-12-04): score **1.0283 BTC**,
final 1.0429, worst drawdown 1.41%, 8 trades, fees 0.0061 BTC.

## License

MIT — see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=3sebwzw4&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
