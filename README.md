# Grandpa's Garden

A small 2.5D greenhouse gardening game. Start with 100 coins, buy seeds, plant them in one of 12 plots, harvest crops, and sell the harvest. Save 10,000 coins to plant the Golden Apple and complete Grandpa's dream.

## Team

- Ivan Intellegence
- Monochrome May
- Stubborn Srabon

## Main features

- Seed shop and market open as separate dimmed modal windows.
- Twelve clickable garden plots.
- First visit lets the player name the garden and its gardener.
- Seed inventory, crop growth timers, and repeat harvests.
- Harvest all crops with one **Sell All** action.
- A rotating market order pays a bonus when you deliver the requested crop quantity.
- Sell one harvested crop at a time or sell the full harvest together.
- Game state is saved by the Flask server in `data/game_state.json`.
- The Golden Apple seed costs 10,000 coins; harvesting it completes the game.
- The economy is paced for about 20 minutes of steady play with all 12 plots in use. Crop timers continue while the game is closed.

## Technologies

- HTML and CSS
- Vanilla JavaScript with JSON requests
- Python and Flask
- JSON file storage

## Project documents

- [Game poster](docs/Grandpas-Garden-Poster.pdf)
- [Paper prototype](docs/grandpas-garden-paper-prototype.pdf)
- [Presentation pitch](docs/Grandpas-Garden-Pitches.md)

## Run locally

Install Python 3, then install dependencies and start the game from the project folder:

   ```bash
   py -3 -m pip install -r requirements.txt
   py -3 app.py
   ```

Open `http://127.0.0.1:5000` in a browser and keep the server terminal open. On Windows, `start_game.bat` starts the game after Flask is installed. To play without the Python server, open `offline.html`.

## Controls

- Click **BUY SEEDS** and click a seed row to buy it.
- Click a seed in the bottom inventory to select it.
- Click an empty plot to plant. Click a ripe crop to harvest it.
- Click **SELL HARVEST**, then choose **Sell 1** for an individual crop or **Sell All** for everything.
- Click **Start over** below the scene to reset the saved game.

## Crop balance

| Crop | Seed cost | Growth time | Harvests per planting | Sale value per harvest |
|---|---:|---:|---:|---:|
| Carrot | 10 | 45 sec | 1 | 30 |
| Lettuce | 35 | 1 min 15 sec | 2 | 55 |
| Tomato | 90 | 1 min 50 sec | 2 | 125 |
| Strawberry bush | 220 | 2 min 30 sec | 3 | 200 |
| Golden Apple | 10,000 | 2 min | 1 (final harvest) | — |

Market orders rotate through carrots, lettuce, tomatoes, and strawberries. Sell the requested quantity to earn an extra 50–240 coins, then a new order appears.

