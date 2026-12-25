# 廣東麻雀計分 | HK Mahjong Scorer

A mobile-friendly, bilingual (**繁體中文 / English**) Hong Kong Mahjong scorekeeper and 13-tile faan calculator built with Next.js and TypeScript.

**Live demo:** [hk-mahjong-scorer.vercel.app](https://hk-mahjong-scorer.vercel.app)

## Features

- **Custom match rules (`/setup`)**
  - 3-faan minimum with **8 / 10 / 13 faan** cap options
  - Cap payouts from **$32 to $2,048**
  - **Half-doubling** or **full-doubling** payout progression
  - **Full discard** (discarder pays 100%) or **split discard** (50% / 25% / 25%)
  - Optional dealer, prevailing wind, streak, and 4-wind circle tracking

- **Live scoreboard & round recording (`/match`)**
  - 4-seat scoreboard with live balances, wind/dealer badges, streak count, and expandable payout table
  - Record **Discard**, **Self-Draw**, **Bao Self-Draw**, **Multi-Win** (Double/Triple Win), **Draw**, **False Win** penalties, and **manual zero-sum** entries
  - **Direct total faan input:** `−` / numeric keypad input / `+` alongside quick preset buttons in both single-winner and Multi-Win modes, with automatic `maxFaan` payout capping (preserving raw faan notes), `minFaan` validation, and live mode-aware payout previews
  - Edit, delete (with inline confirmation), or undo the last round with automatic recalculation of round numbers, winds, dealers, and streaks

- **Built-in Hong Kong Mahjong faan calculator (`HkFaanCalcModal`)**
  - **Tile Analyzer (`點牌自動算`):** tap 14 winning tiles, melds (`上`, `碰`, `明槓`, `暗槓`), flowers, and win conditions (`自摸`, `槓上開花`, `海底撈月`, `搶槓`, `單吊坎坎糊`, `天糊`, `地糊`)
  - **Quick Picker (`速選番種`):** fast chip-based scoring with mutual-exclusion conflict rules and HK terminology (e.g., `九子連環`, `混幺九` paired with `對對糊`)
  - **Configurable house rules (`計法`):** toggle `門前清`, `有花` / `無花`, `平糊`, stacking rules, and 0-flower bonus — saved locally in `localStorage`
  - Live faan total (with cap indicator), pattern breakdown, and discard / self-draw payout preview
  - **One-tap handoff to Record Round:** from standalone mode, tap **代入記錄此局** (`Record Round`) once a hand meets `minFaan` to open Record Round pre-filled with the calculated faan (including raw capped total), pattern breakdown note, and win type (`自摸` / `出銃`), or launch inline for any winner inside Record Round

- **Debt settlement (`/summary`)**
  - Automatically computes simplified, minimum-transfer payouts from final balances

- **Local-first & bilingual**
  - Instant `zh-HK` / English language toggle
  - Zero backend or login required — matches and house rules persist in `localStorage`
  - Web app manifest and custom icon for adding to a phone home screen

## Tech Stack

- **Framework:** Next.js (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Linting:** ESLint
- **Hosting:** Vercel

## Local Development

```bash
git clone [https://github.com/raddithon/hk-mahjong-scorer.git](https://github.com/raddithon/hk-mahjong-scorer.git)
cd hk-mahjong-scorer
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Verification

```bash
npx tsc --noEmit && npm run lint && npm run build
```

## Project Structure

```text
app/
  page.tsx                 # Landing page
  setup/page.tsx           # Player seats & match rule setup
  match/page.tsx           # Scoreboard, round history & calculator
  summary/page.tsx         # Final standings & debt settlement
  manifest.ts              # PWA manifest
components/
  HkFaanCalcModal.tsx      # 13-tile analyzer & Quick Picker modal
  RecordRoundModal.tsx     # Round entry & edit modal
  MahjongTile.tsx          # Tile rendering
  LangProvider.tsx         # Bilingual context & toggle
lib/
  scoring.ts               # Payout tables, round deltas & debt simplification
  hkAnalyzer.ts            # Hand parser & faan rule engine
  hkTiles.ts               # Tile definitions & sorting helpers
  table.ts                 # Wind rotation, dealer & streak logic
  storage.ts               # localStorage persistence helpers
  i18n.ts                  # zh-HK / EN strings
```
