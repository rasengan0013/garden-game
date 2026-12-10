# Grandpa's Garden

A small 2.5D greenhouse game about continuing Grandpa's dream: grow the Golden Apple. Start with 100 coins, grow and sell crops, and work toward the final seed.

[Play Grandpa's Garden](https://garden-game-fcei.onrender.com/)

## Team

- Ivan Intellegence
- Monochrome May
- Stubborn Srabon

## Run locally

Install Python 3, then run these commands in the project folder:

```bash
py -3 -m pip install -r requirements.txt
py -3 app.py
```

Open `http://127.0.0.1:5000` in your browser. The game needs Flask, so don't open `offline.html` directly.

## How to play

1. Name your garden.
2. Buy seeds and select one in the inventory.
3. Click an empty plot to plant it.
4. Harvest ripe crops and sell them for coins.
5. Save up for the Golden Apple and complete Grandpa's dream.

The game has 12 plots, five crops, growth stages, repeat harvests, single-crop sales, and market orders. Your coins, inventory, plots, and garden name are saved in `data/game_state.json`.

## Technologies

- HTML and CSS for the page and layout.
- Vanilla JavaScript for the game interface and interactions.
- Python with Flask for game rules and saved data.
- JSON over HTTP for communication between the browser and Flask (`GET /api/state`, `POST /api/action`).

There is no external data source; crop details and market orders are part of the game.
