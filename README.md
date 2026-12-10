# Grandpa's Garden

Grandpa's Garden is a small 2.5D greenhouse game. You play as a gardener continuing your grandfather's dream: grow and harvest the Golden Apple. Start with 100 coins, grow ordinary crops, sell them, and save 10,000 coins for the final seed.

## Play online

[Play Grandpa's Garden](https://garden-game-fcei.onrender.com/)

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

## Deploy on Render

Push this folder to your GitHub repository. In Render, choose **New → Web Service** and connect that repository. Set the root directory to the folder containing `app.py` and use these settings:

- Runtime: `Python 3`
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn app:app --bind 0.0.0.0:$PORT`

After the deploy finishes, open the `onrender.com` address shown on the service page. Render's filesystem is temporary by default, so the JSON save can reset after a restart or deploy. To keep saves, attach a persistent disk mounted at `/var/data` and add the environment variable `GARDEN_DATA_DIR=/var/data`. Render currently offers persistent disks on paid services.

## How to play

1. Name the garden.
2. Buy seeds from the left shop.
3. Select a seed in the inventory and click an empty soil plot.
4. Wait for the seed, sprout, and ripe crop stages.
5. Harvest crops. Lettuce, tomato, and strawberry bushes grow back after picking.
6. Sell one crop or the whole harvest at the right market. Complete market orders for bonus coins.
7. Buy and grow the Golden Apple to finish Grandpa's dream.

The game has 12 plots, five seed types, growth timers, a six-slot wide inventory, repeat harvests, single-item and full-inventory sales, and rotating market orders. The server saves the coins, seeds, harvest, plots, and garden name in `data/game_state.json`. That file is created the first time the game starts and is kept out of Git so each copy gets its own save.

## Technologies and structure

- `offline.html` contains the page structure and greenhouse scene.
- `static/style.css` styles the scene and adjusts it for smaller screens.
- `static/game.js` draws the game and sends player actions to Flask as JSON.
- `app.py` validates game actions, updates the game state, and reads or writes the JSON save.
- `requirements.txt` lists Flask, the Python web framework used by the backend.

The browser loads the current save with `GET /api/state`. Player actions use `POST /api/action`. For example, buying a carrot sends:

```json
{"action":"buy","cropId":"carrot"}
```

The response contains the updated game state, seed prices, and market orders. The browser uses that response to redraw the interface. Game rules and prices are checked on the server before the save file changes.

The game does not need an external data service. Crop details and market orders are defined by the project, and the player's changing game data is stored by Flask in the JSON save file.

## Crop prices

| Crop | Seed cost | Growth time | Harvests per planting | Sale value per harvest |
|---|---:|---:|---:|---:|
| Carrot | 10 | 45 sec | 1 | 30 |
| Lettuce | 35 | 1 min 15 sec | 2 | 55 |
| Tomato | 90 | 1 min 50 sec | 2 | 125 |
| Strawberry bush | 220 | 2 min 30 sec | 3 | 200 |
| Golden Apple | 10,000 | 2 min | 1, final crop | — |

