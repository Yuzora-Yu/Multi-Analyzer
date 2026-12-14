# Held direction v1 (home.9)

The former TURN marker means a change in held direction on the attached chart's **confirmed native timeframe**. It is not an early local reversal or an entry signal. BULL/BEAR remains an independent confirmed-M1 initial-move hypothesis.

## Calculation and seed

The MAFlow definition is retained: confirmed three-left/three-right pivots, EMA5/144 ribbon agreement with rising/falling swing structure, ADX14 >= 20, eight-EMA width/ATR14 >= 0.25, two qualifying bars, and five-bar cooldown. A direction is held until an eligible opposite change. Lack of an opposite change does not prove the price will continue in the held direction.

The new `MATurnCore.mqh` implements the same causal recurrence with a saved state. On the first successful initialization it uses up to 1,000 confirmed bars, starting after the last unresolved history gap. It requires at least 144 bars. The initial zero-to-direction establishment is recorded as `bootstrap`, **not** drawn as a direction-change arrow. Genuine changes appear as `保持方向 上` / `保持方向 下`.

The EMA/Wilder sums, recurrences, pivot history, vote/cooldown state and processed-bar count persist across refresh and terminal restart. The seed does not advance with `HistoryBars` or the displayed lookback. The audit/render tail retains 2,048 bars; evicting a tail row does not reset the recurrence. Different first-ever initialization times can produce different seed-dependent directions. This update cannot recover the original first observations of home.8 or earlier.

## Local checkpoint and continuity

`MQL5/Files/MultiAnalyzerGold/HeldDirection/` stores a binary checkpoint scoped by native symbol, timeframe and calculation version, within that terminal's private files directory. It contains no account/position data. SHA256 covers header, fixed-size recurrence state and retained rows; size, scope, ABI, timestamps and state are checked on load. Writes use a temporary file and atomic replacement. An exclusive lease permits only one writer for a symbol/timeframe; a duplicate attachment holds this layer instead of creating a second history. P/EXIT and the other independently owned layers continue according to their own rules.

Each update compares overlapping retained OHLC with the terminal's confirmed bars. A changed OHLC, inserted bar or removed retained bar stops new held-direction calculations and preserves the original checkpoint and observation values. The conflict time is recorded. It does not rewrite old signals to agree with revised broker data. Volume/spread revisions alone do not change this price-only stream. Changes older than the available overlap cannot be independently detected by this check.

An unexplained new history gap, missing checkpoint bar, more than 8,192 pending bars, unsynchronized history, corrupt/unknown checkpoint or failed write holds this layer. A temporarily missing gap may recover when the complete native history arrives. Corruption and OHLC conflicts do not automatically reset or delete the original. Any deliberate new seed is a new stream and must be identified as such; do not erase the original to report a better history.

## Resuming after a recorded conflict (home.16)

Only a validated checkpoint with a recorded history conflict is eligible. The old stream ends at its recorded last bar. The conflict flag can mean an OHLC change, insertion or missing bar. It does not identify the cause. The original scope, bytes and render history are kept. The root writer lease applies across all generations.

On two synchronized reads of the latest 1,000 closed bars, the successor candidate must contain at least 144 bars strictly after the old last bar. Both reads must agree on all candidate timestamps and OHLC. Unknown gaps in the candidate, failed synchronization, a changing latest bar or partial reads postpone recovery. Volume and spread do not participate. A new generation starts from this independently validated suffix with a fresh recurrence and render baseline. Its first checkpoint is written under a separate SHA256 identity derived from the parent's scope, conflict time and last bar, without overwriting an existing file. It is read back before use. Later starts follow validated children under the same lease, up to 32 generations. Damaged checkpoints remain on hold.

The panel labels the active generation. The export adds `streamId`, `generation`, `parentLastBarServerTime` and `parentFaultBarServerTime`. An unavailable live direction is `null`. Historical changes reconstructed at initialization never receive backdated render stamps. The intervening period is not a continuous observed history.

## Rendering and AI export

`heldDirection` in AI exports identifies this stream separately from the unchanged rolling-window `frames[].bars[].direction` used by legacy P calculations. It includes timeframe, confirmed source time, fixed seed, processed count, status/persistence, genuine changes and bootstrap records, with their original source close and marker anchor.

On each attachment a baseline is established at the latest closed candle. Startup/reconstructed historical arrows have **unknown** first-render time (`null`). For later genuine changes, the first successful chart label/buffer render pass records broker server time, PC `TimeGMT`, and the then-current display candle. Subsequent redraws and restarts preserve these values. This is a render-pass observation, not proof the user saw a marker or received a notice. Broker wall clock is not UTC; PC UTC is not independently verified. Delayed rendering is visible from source confirmation versus first-render/display time. The record tail limit is explicit in the export.

This layer sends no new notifications, places no orders, and does not change BULL/BEAR, P, EXIT, Web/cloud conditions or frozen demo dependencies. Stable bookkeeping and clearer semantics are not evidence of improved predictive accuracy. A held direction can lag, conflict with a local move or fail after its marker.

## Verification

The shipped incremental functions are tested against the unchanged bulk oracle, rolling windows, restart/load, tail eviction, first-render retention, history revisions/gaps, corruption, exclusive writer and symbol/timeframe isolation. Binary IO control flow uses deterministic API adapters in Node; native MetaEditor compilation and actual MT5 checkpoint/export readback are verified separately. Native initialization also runs a 1,100-bar exact-definition self-test before reading broker data.
