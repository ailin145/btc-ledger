// BTC Ledger bot: filtered trend-following with a per-position stop-loss.
//
// Idea (score = final BTC x (1 - worst drawdown), fee 0.3% per trade):
//   - Hold is worth exactly 1.0 BTC and takes no prize, so the bot must trade,
//     but every round trip costs 0.6% in fees, so it must trade rarely and only
//     on a confirmed trend. The naive one-candle momentum baseline trades 440
//     times on the practice window and scores 0.62 BTC, mostly fee bleed.
//   - Per asset, buy 25% of total holdings when the 1-hour average close runs
//     at least 1.2% above the 4-hour average close (trend up, confirmed and
//     sizeable), sell everything when the 1-hour average falls back below the
//     4-hour average (trend broken), when the position is down 3% from its
//     fill price, or when it gives back TRAIL_BPS from its best close since
//     the fill (TRAIL_BPS is 0, off, in this entry).
//   - At most 2 assets held at once, so a broad alt sell-off cannot take more
//     than ~50% of holdings down with it.
//   - All arithmetic is integer (BigInt); no randomness, no floats, no clocks:
//     the two grading runs always agree.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON line in per candle, one JSON
// decision out, in lockstep. Grader runs `node /bot/main.ts`.

const STEP_MS = 15 * 60_000;
const FAST_N = 4; // 1 hour of closes (entry trend)
const SLOW_N = 16; // 4 hours of closes (entry trend)
// Exit moving averages: sell when the exit-fast average falls below the
// exit-slow average. Defaults equal the entry pair (plain cross); a shorter
// exit pair sells out faster when a trend turns.
const EXIT_FAST_N = 4;
const EXIT_SLOW_N = 16;
// EXIT_MODE 0 = sell on exit-MA cross; 1 = sell when the close falls below
// the exit-fast average.
const EXIT_MODE = 0;
const BUY_PCT = 25;
const SELL_PCT = 100;
const MAX_POSITIONS = 2;
// Buy only when fast average exceeds slow average by at least this many bps.
// 120 bps (1.2%) is the filter that earns the score: at 40 bps the bot
// chases every 1-hour/4-hour cross and bleeds fees on false starts in flat
// markets; at 120 bps it only buys a confirmed, sizeable trend, so in the
// practice window it trades 8 times (not 24), keeps a 0.4% loss in the flat
// half, and loses only ~1% even when the whole alt/BTC move is reversed.
const BUY_BPS = 120;
// Sell the whole position when its close falls this many bps below its fill open.
const STOP_BPS = 300;
// Trailing stop: sell when the close falls this many bps below the highest
// close seen since the fill (0 = off). Locks in gains in a rally and caps
// losses in a reversal, unlike the fixed entry stop above.
const TRAIL_BPS = 0;
// Sell on trend break when the 1-hour average falls below the 4-hour average
// by at least this many bps (0 = any cross below; higher = more hysteresis).
const SELL_BPS = 0;
const HOLD = '{"action":"hold"}\n';

interface AssetView {
  closes: bigint[]; // last MAXN closes, oldest first
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
  entryOpen: bigint | null; // fill open of the current position (this line's open)
  peakClose: bigint | null; // highest close since the fill (trailing stop)
}

// Longest moving-average window the bot needs (entry slow or exit slow).
const MAXN = Math.max(SLOW_N, EXIT_SLOW_N);

const views = new Map<string, AssetView>();
let heldCount = 0;

function viewFor(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) {
    v = { closes: [], held: false, pending: null, entryOpen: null, peakClose: null };
    views.set(asset, v);
  }
  return v;
}

/** Sum of the last n closes (n <= closes.length), as BigInt. */
function sumLast(closes: bigint[], n: number): bigint {
  let s = 0n;
  for (let i = closes.length - n; i < closes.length; i++) s += closes[i];
  return s;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const v = viewFor(asset as string);
  const now = t as number;
  const o = BigInt(open as string);
  const k = BigInt(close as string);

  // The order decided on this asset's previous line filled at this candle's
  // open only when this is the very next step; otherwise it was rejected.
  if (v.pending !== null) {
    if (now === v.pending.t + STEP_MS) {
      if (v.pending.side === 'buy') {
        v.held = true;
        heldCount += 1;
        v.entryOpen = o;
        v.peakClose = o;
      } else {
        v.held = false;
        heldCount -= 1;
        v.entryOpen = null;
        v.peakClose = null;
      }
    } else {
      // Rejected (gap): nothing changes. A buy that never filled leaves
      // nothing held; a sell that never filled leaves the position held.
    }
    v.pending = null;
  }

  v.closes.push(k);
  if (v.closes.length > MAXN) v.closes.shift();
  if (v.closes.length < MAXN) return HOLD;

  const fastSum = sumLast(v.closes, FAST_N); // sum of last FAST_N closes
  const slowSum = sumLast(v.closes, SLOW_N); // sum of last SLOW_N closes
  // fastAvg = fastSum/FAST_N, slowAvg = slowSum/SLOW_N.
  // Buy when fastAvg >= slowAvg * (1 + BUY_BPS/10000):
  //   fastSum/FAST_N >= slowSum/SLOW_N * (10000+BUY_BPS)/10000
  //   <=> fastSum * (SLOW_N*10000) >= slowSum * (FAST_N*(10000+BUY_BPS))
  const buyThresh = slowSum * BigInt(FAST_N * (10000 + BUY_BPS));
  // Exit: exit-fast average below exit-slow average by at least SELL_BPS
  // (mode 0), or the close below the exit-fast average (mode 1).
  const exitFast = sumLast(v.closes, EXIT_FAST_N);
  const exitSlow = sumLast(v.closes, EXIT_SLOW_N);
  const trendBroken =
    EXIT_MODE === 1
      ? k * BigInt(EXIT_FAST_N * 10000) < exitFast * BigInt(10000 - SELL_BPS)
      : exitFast * BigInt(EXIT_SLOW_N * 10000) < exitSlow * BigInt(EXIT_FAST_N * (10000 - SELL_BPS));
  const stopHit =
    v.held && v.entryOpen !== null && k * 10000n < v.entryOpen * BigInt(10000 - STOP_BPS);
  if (v.held && v.peakClose !== null && k > v.peakClose) v.peakClose = k;
  const trailHit =
    v.held &&
    TRAIL_BPS > 0 &&
    v.peakClose !== null &&
    k * 10000n < v.peakClose * BigInt(10000 - TRAIL_BPS);

  if (!v.held && heldCount < MAX_POSITIONS && fastSum * BigInt(SLOW_N * 10000) >= buyThresh) {
    v.pending = { side: 'buy', t: now };
    return `{"action":"buy","pct":${BUY_PCT}}\n`;
  }
  if (v.held && (trendBroken || stopHit || trailHit)) {
    v.pending = { side: 'sell', t: now };
    return `{"action":"sell","pct":${SELL_PCT}}\n`;
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  const out = decide(line);
  if (!process.stdout.write(out)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
