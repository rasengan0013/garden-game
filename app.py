import json
import os
import time
import uuid
from pathlib import Path
from threading import Lock

from flask import Flask, g, jsonify, request, send_file


# Per-browser save files.
BASE_DIR = Path(__file__).parent
DATA_DIR = Path(os.environ.get("GARDEN_DATA_DIR", BASE_DIR / "data"))
PLAYERS_DIR = DATA_DIR / "players"
STATE_LOCK = Lock()
PLAYER_COOKIE = "garden_player_id"

# Crop prices, first growth times, and fruit per plant.
CATALOG = {
    "carrot": {"name": "Carrot", "price": 10, "sale": 55, "time": 45, "fruit_count": 1},
    "lettuce": {"name": "Lettuce", "price": 35, "sale": 110, "time": 75, "fruit_count": 2},
    "tomato": {"name": "Tomato", "price": 90, "sale": 220, "time": 110, "fruit_count": 2},
    "strawberry": {"name": "Strawberry bush", "price": 220, "sale": 400, "time": 150, "fruit_count": 3},
    "golden_apple": {"name": "Golden Apple seed", "price": 10000, "sale": 0, "time": 30, "fruit_count": 1},
}
ORDERS = [
    {"crop": "carrot", "amount": 4, "bonus": 50},
    {"crop": "lettuce", "amount": 4, "bonus": 100},
    {"crop": "tomato", "amount": 4, "bonus": 160},
    {"crop": "strawberry", "amount": 3, "bonus": 240},
]

app = Flask(__name__)


# Give each browser a random ID, saved in an HttpOnly cookie.
@app.before_request
def identify_player():
    player_id = request.cookies.get(PLAYER_COOKIE, "")
    if len(player_id) != 32 or any(char not in "0123456789abcdef" for char in player_id.lower()):
        g.player_id = uuid.uuid4().hex
        g.new_player = True
    else:
        g.player_id = player_id.lower()
        g.new_player = False


@app.after_request
def save_player_cookie(response):
    if getattr(g, "new_player", False):
        response.set_cookie(
            PLAYER_COOKIE,
            g.player_id,
            max_age=60 * 60 * 24 * 365,
            httponly=True,
            secure=request.is_secure,
            samesite="Lax",
        )
    return response


def unlocked_crops(game):
    order_count = min(game["market_order_index"] + 1, len(ORDERS))
    unlocked = {order["crop"] for order in ORDERS[:order_count]}
    if game["market_order_index"] >= len(ORDERS):
        unlocked.add("golden_apple")
    return sorted(unlocked, key=lambda crop_id: CATALOG[crop_id]["price"])


# Create a fresh save, or load and update the existing JSON save.
def new_game():
    return {
        "coins": 100,
        "seeds": {crop_id: 0 for crop_id in CATALOG},
        "harvest": {},
        "plots": [None] * 12,
        "market_order_index": 0,
        "market_order_progress": 0,
        "setup_complete": False,
        "garden_name": "",
        "gardener_name": "",
        "won": False,
    }


def player_save_file(player_id):
    return PLAYERS_DIR / (player_id + ".json")


def load_game(player_id):
    """Load this browser's save and add any fields missing from older saves."""
    save_file = player_save_file(player_id)
    if not save_file.exists():
        return new_game()
    try:
        game = json.loads(save_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return new_game()

    if not isinstance(game, dict):
        return new_game()

    defaults = new_game()
    for key, value in defaults.items():
        game.setdefault(key, value)
    game["seeds"] = {**defaults["seeds"], **(game["seeds"] if isinstance(game["seeds"], dict) else {})}
    if not isinstance(game["harvest"], dict):
        game["harvest"] = {}
    if not isinstance(game["plots"], list) or len(game["plots"]) != 12:
        game["plots"] = [None] * 12
    return game


def save_game(game, player_id):
    PLAYERS_DIR.mkdir(parents=True, exist_ok=True)
    save_file = player_save_file(player_id)
    temp_file = save_file.with_suffix(".tmp")
    temp_file.write_text(json.dumps(game, indent=2), encoding="utf-8")
    temp_file.replace(save_file)


# Keep API responses in one consistent JSON format.
def game_reply(game, **extra):
    return jsonify({
        "state": game,
        "catalog": CATALOG,
        "marketOrders": ORDERS,
        "unlockedCrops": unlocked_crops(game),
        **extra,
    })


def error(message):
    return jsonify({"error": message}), 400


def valid_plot(index):
    return isinstance(index, int) and not isinstance(index, bool) and 0 <= index < 12


# Page and JSON API routes.
@app.get("/")
def home():
    return send_file(BASE_DIR / "offline.html")


@app.get("/api/state")
def get_state():
    with STATE_LOCK:
        game = load_game(g.player_id)
        return game_reply(game)


@app.post("/api/action")
def game_action():
    # Every action arrives as JSON and is checked here before changing the save.
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Send the game action as JSON.")

    action = data.get("action")
    with STATE_LOCK:
        game = load_game(g.player_id)
        extra = {}

        if action == "setup":
            garden = data.get("gardenName", "")
            gardener = data.get("gardenerName", "")
            if not isinstance(garden, str) or not garden.strip():
                return error("Enter a name for your garden.")
            game["garden_name"] = garden.strip()[:28]
            game["gardener_name"] = gardener.strip()[:20] if isinstance(gardener, str) else ""
            game["setup_complete"] = True

        elif action == "reset":
            game = new_game()

        else:
            if not game["setup_complete"]:
                return error("Name your garden first.")
            if game["won"]:
                return error("The garden is complete. Start a new game to play again.")

            crop_id = data.get("cropId")
            if action == "buy":
                if not isinstance(crop_id, str) or crop_id not in CATALOG:
                    return error("That seed is not available.")
                if crop_id not in unlocked_crops(game):
                    return error("Complete the market order to unlock that seed.")
                price = CATALOG[crop_id]["price"]
                if game["coins"] < price:
                    return error("You do not have enough coins.")
                game["coins"] -= price
                game["seeds"][crop_id] += 1

            elif action == "plant":
                index = data.get("plotIndex")
                if not isinstance(crop_id, str) or crop_id not in CATALOG or not valid_plot(index):
                    return error("Choose a seed and an empty plot.")
                if game["plots"][index] is not None:
                    return error("That plot is already occupied.")
                if game["seeds"].get(crop_id, 0) < 1:
                    return error("You do not have that seed.")
                game["seeds"][crop_id] -= 1
                game["plots"][index] = {
                    "crop_id": crop_id,
                    "harvests_left": CATALOG[crop_id]["fruit_count"],
                    "ready_at": time.time() + CATALOG[crop_id]["time"],
                }

            elif action == "harvest":
                index = data.get("plotIndex")
                if not valid_plot(index) or game["plots"][index] is None:
                    return error("Choose a planted plot.")
                plant = game["plots"][index]
                if time.time() < plant["ready_at"]:
                    return error("This plant is still growing.")
                crop_id = plant["crop_id"]
                game["harvest"][crop_id] = game["harvest"].get(crop_id, 0) + 1
                if crop_id == "golden_apple":
                    game["plots"][index] = None
                    game["won"] = True
                elif plant["harvests_left"] > 1:
                    plant["harvests_left"] -= 1
                else:
                    game["plots"][index] = None

            elif action == "sell":
                order_index = game["market_order_index"] % len(ORDERS)
                order = ORDERS[order_index]
                sold = 0
                delivered = 0
                if crop_id is not None:
                    if not isinstance(crop_id, str) or crop_id not in CATALOG or CATALOG[crop_id]["sale"] <= 0:
                        return error("That crop cannot be sold.")
                    if game["harvest"].get(crop_id, 0) < 1:
                        return error("You do not have that harvest.")
                    sold = CATALOG[crop_id]["sale"]
                    game["harvest"][crop_id] -= 1
                    delivered = 1 if crop_id == order["crop"] else 0
                else:
                    for item_id, amount in game["harvest"].items():
                        sold += amount * CATALOG[item_id]["sale"]
                    delivered = game["harvest"].get(order["crop"], 0)
                    if sold > 0:
                        game["harvest"] = {}
                if sold <= 0:
                    return error("No harvest to sell yet.")

                needed = order["amount"] - game["market_order_progress"]
                game["market_order_progress"] += min(needed, delivered)
                bonus = 0
                if game["market_order_progress"] >= order["amount"]:
                    bonus = order["bonus"]
                    game["market_order_index"] += 1
                    game["market_order_progress"] = 0
                game["coins"] += sold + bonus
                extra = {"sold": sold, "orderBonus": bonus}

            else:
                return error("Unknown game action.")

        save_game(game, g.player_id)
        return game_reply(game, **extra)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
