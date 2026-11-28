# The World Today — Friday 27 November 2026

![make.fun competition](https://make.fun/badge/news-image-20261127.svg)
![rank](https://make.fun/badge/news-image-20261127/srakart28/the-world-today-20261127/rank.svg)
![reward](https://make.fun/badge/news-image-20261127/srakart28/the-world-today-20261127/reward.svg)

A one-page newspaper, drawn entirely by code, summing up the world's news of **Friday 27 November 2026** in a single 1024×1024 image.

Entry for the make.fun bounty [Sum up 27 November's world news in one image](https://make.fun/bounty/news-image-20261127).

## What it shows

- Hero: hackers breach the US Air Force's flagship Cloud One platform (Reuters exclusive)
- Wall Street roars back on Black Friday — S&P 500 7,297 (+1.6%), its best week since May 2025
- Brent $95.44, first weekly gain in November, as the US disables a ship running the Iran blockade and Tehran vows the Strait of Hormuz stays shut
- Trump says he asked Putin to "pull back" aggression across Europe; EU summit ends with no budget deal but names de Cos as next ECB chief
- 8 dead on a migrant boat off the Canary Islands as arrivals break a single-day record
- Steelers crush the Broncos 27–5 in the Black Friday game; Forest stun Chelsea 3–2; 164 people freed from a Delhi cyber-fraud racket
- "Around the World in 27 November": 27 further dated stories across 8 regions, plus the day's market closes (FTSE, DAX, Nikkei, Shanghai, gold, bitcoin)
- Single-party claims (Houthi refinery claim, Israel's Iran-minister claim) are labelled CLAIM on the page

## How it works

`main.ts` (Node 22, no dependencies, no network) renders the page with its own software rasteriser and a hand-drawn 5×7 bitmap capitals font (`fonts.ts`), and writes `/output/entry.png`. The output is deterministic: every run produces byte-identical PNG output (1024×1024, ~33 KB).

## License

MIT
