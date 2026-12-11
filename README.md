# Grandpa's Garden

Grandpa's Garden is a small 2.5D greenhouse game. You play as a gardener continuing your grandfather's dream: grow and harvest the Golden Apple. Start with 100 coins, grow ordinary crops, sell them, and save 10,000 coins for the final seed. A focused playthrough takes about nine minutes.

## Play online

## [Play Grandpa's Garden](https://garden-game-fcei.onrender.com/)

## Team

- Ivan Intellegence
- Monochrome May
- Stubborn Srabon

## How to run

Install Python 3, then open a terminal in this folder and run:

```bash
py -3 -m pip install -r requirements.txt
py -3 app.py
```

Open `http://127.0.0.1:5000` in your browser. You can also double-click `start_game.bat` after Flask is installed. Keep the terminal open while playing. Opening `offline.html` directly will not run the game because game actions need the Flask server.

## How to play

1. Name the garden.
2. Buy carrot seeds first. Complete each market order to unlock the next crop.
3. Select a seed in the inventory and click an empty soil plot.
4. Wait for the crop to grow. The Golden Apple develops into a tree.
5. Pick ripe crops from the plant. Lettuce, tomato, and strawberry show all their produce at once; each picked item is ready immediately.
6. Sell one crop or the whole harvest at the right market. Complete market orders for bonus coins.
7. After the strawberry order unlocks it, save 10,000 coins and grow the Golden Apple.

The game has 12 plots, five seed types, growth timers, a six-slot wide inventory, multiple fruits per plant, single-item and full-inventory sales, and rotating market orders. Each browser receives a random ID cookie, and Flask stores its coins, seeds, harvest, plots, and garden name in a separate JSON file under `data/players/`. Reopening the game in the same browser keeps that save; another browser gets a new one. Clearing the browser cookies creates a new save. Player save files are kept out of Git. Render uses a temporary filesystem by default, so use a persistent disk or database if saves must survive redeploys and restarts.

## Technologies and structure

- `offline.html` contains the page structure and greenhouse scene.
- `static/style.css` styles the scene and adjusts it for smaller screens.
- `static/images/` contains the crop, seed, coin, and scene images.
- `static/game.js` draws the game and sends player actions to Flask as JSON.
- `app.py` validates game actions, updates the game state, and reads or writes the JSON save.
- `requirements.txt` lists Flask, the Python web framework used by the backend.

The browser loads the current save with `GET /api/state`. Player actions use `POST /api/action`. For example, buying a carrot sends:

```json
{"action":"buy","cropId":"carrot"}
```

The response contains the updated game state, seed prices, market orders, and unlocked crops. The browser uses that response to redraw the interface. Game rules and prices are checked on the server before the save file changes.

The game does not need an external data service. Crop details and market orders are defined by the project, and the player's changing game data is stored by Flask in the JSON save file.

## Crop prices

| Crop | Seed cost | Growth time | Fruit per plant | Sale value per fruit |
|---|---:|---:|---:|---:|
| Carrot | 10 | 45 sec | 1 | 55 |
| Lettuce | 35 | 1 min 15 sec | 2 | 110 |
| Tomato | 90 | 1 min 50 sec | 2 | 220 |
| Strawberry bush | 220 | 2 min 30 sec | 3 | 400 |
| Golden Apple | 10,000 | 30 sec | 1, final crop | — |
