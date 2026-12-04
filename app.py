from __future__ import annotations

import json
import time
from pathlib import Path
from threading import Lock

from flask import Flask, jsonify, render_template, request


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
STATE_FILE = DATA_DIR / "game_state.json"
STATE_LOCK = Lock()

CATALOG = {
    "carrot": {
        "name": "Carrot",
        "seed_price": 10,
        "sell_price": 30,
        "grow_seconds": 45,
        "harvests": 1,
    },
    "lettuce": {
        "name": "Lettuce",
        "seed_price": 35,
        "sell_price": 55,
        "grow_seconds": 75,
        "harvests": 2,
    },
    "tomato": {
        "name": "Tomato",
        "seed_price": 90,
        "sell_price": 125,
        "grow_seconds": 110,
        "harvests": 2,
    },
    "strawberry": {
        "name": "Strawberry bush",
        "seed_price": 220,
        "sell_price": 200,
        "grow_seconds": 150,
        "harvests": 3,
    },
    "golden_apple": {
        "name": "Golden Apple seed",
        "seed_price": 10000,
        "sell_price": 0,
        "grow_seconds": 120,
        "harvests": 1,
    },
}
MARKET_ORDERS = [
    {"crop_id": "carrot", "quantity": 4, "reward": 50},
    {"crop_id": "lettuce", "quantity": 4, "reward": 100},
    {"crop_id": "tomato", "quantity": 4, "reward": 160},
    {"crop_id": "strawberry", "quantity": 3, "reward": 240},
]

app = Flask(__name__)


def new_state() -> dict:
    return {
        "coins": 100,
        "seeds": {crop_id: 0 for crop_id in CATALOG},
        "harvest": {},
        "plots": [None for _ in range(12)],
        "market_order_index": 0,
        "market_order_progress": 0,
        "setup_complete": False,
        "garden_name": "",
        "gardener_name": "",
        "won": False,
    }


def read_state() -> dict:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not STATE_FILE.exists():
        state = new_state()
        write_state(state)
        return state
    try:
        state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if len(state.get("plots", [])) != 12:
            raise ValueError("Invalid garden plot count")
        for crop_id in CATALOG:
            state.setdefault("seeds", {}).setdefault(crop_id, 0)
        state.setdefault("harvest", {})
        state.setdefault("market_order_index", 0)
        state.setdefault("market_order_progress", 0)
        state.setdefault("setup_complete", False)
        state.setdefault("garden_name", "")
        state.setdefault("gardener_name", "")
        state.setdefault("won", False)
        return state
    except (OSError, json.JSONDecodeError, ValueError):
        state = new_state()
        write_state(state)
        return state


def write_state(state: dict) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    temporary_file = STATE_FILE.with_suffix(".tmp")
    temporary_file.write_text(json.dumps(state, indent=2), encoding="utf-8")
    temporary_file.replace(STATE_FILE)


def response(state: dict, status: int = 200):
    return jsonify({"state": state, "catalog": CATALOG, "marketOrders": MARKET_ORDERS}), status


def error(message: str, status: int = 400):
    return jsonify({"error": message}), status


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/api/state")
def get_state():
    with STATE_LOCK:
        return response(read_state())


@app.post("/api/setup")
def setup_garden():
    body = request.get_json(silent=True) or {}
    garden_name = body.get("gardenName")
    gardener_name = body.get("gardenerName", "")
    if not isinstance(garden_name, str) or not garden_name.strip():
        return error("Enter a name for your garden.")
    if not isinstance(gardener_name, str):
        gardener_name = ""
    garden_name = garden_name.strip()[:28]
    gardener_name = gardener_name.strip()[:20] or "Gardener"
    with STATE_LOCK:
        state = read_state()
        state["garden_name"] = garden_name
        state["gardener_name"] = gardener_name
        state["setup_complete"] = True
        write_state(state)
        return response(state)


@app.post("/api/buy")
def buy_seed():
    body = request.get_json(silent=True) or {}
    crop_id = body.get("cropId")
    if crop_id not in CATALOG:
        return error("That seed is not available.")
    with STATE_LOCK:
        state = read_state()
        if state["won"]:
            return error("The garden is complete. Start a new game to play again.")
        price = CATALOG[crop_id]["seed_price"]
        if state["coins"] < price:
            return error(f"You need {price} coins for this seed.")
        state["coins"] -= price
        state["seeds"][crop_id] += 1
        write_state(state)
        return response(state)


@app.post("/api/plant")
def plant_seed():
    body = request.get_json(silent=True) or {}
    crop_id = body.get("cropId")
    plot_index = body.get("plotIndex")
    if crop_id not in CATALOG or not isinstance(plot_index, int) or not 0 <= plot_index < 12:
        return error("Choose a seed and a valid empty plot.")
    with STATE_LOCK:
        state = read_state()
        if state["won"]:
            return error("The garden is complete. Start a new game to play again.")
        if state["plots"][plot_index] is not None:
            return error("That plot is already occupied.")
        if state["seeds"].get(crop_id, 0) < 1:
            return error("You do not have that seed in your inventory.")
        state["seeds"][crop_id] -= 1
        state["plots"][plot_index] = {
            "crop_id": crop_id,
            "harvests_left": CATALOG[crop_id]["harvests"],
            "ready_at": time.time() + CATALOG[crop_id]["grow_seconds"],
        }
        write_state(state)
        return response(state)


@app.post("/api/harvest")
def harvest_plot():
    body = request.get_json(silent=True) or {}
    plot_index = body.get("plotIndex")
    if not isinstance(plot_index, int) or not 0 <= plot_index < 12:
        return error("Choose a valid plot.")
    with STATE_LOCK:
        state = read_state()
        plot = state["plots"][plot_index]
        if plot is None:
            return error("This plot is empty.")
        if time.time() < plot["ready_at"]:
            return error("This plant is still growing.")
        crop_id = plot["crop_id"]
        if crop_id == "golden_apple":
            state["harvest"][crop_id] = state["harvest"].get(crop_id, 0) + 1
            state["plots"][plot_index] = None
            state["won"] = True
            write_state(state)
            return response(state)
        state["harvest"][crop_id] = state["harvest"].get(crop_id, 0) + 1
        plot["harvests_left"] -= 1
        if plot["harvests_left"] > 0:
            plot["ready_at"] = time.time() + CATALOG[crop_id]["grow_seconds"]
        else:
            state["plots"][plot_index] = None
        write_state(state)
        return response(state)


@app.post("/api/sell")
def sell_all():
    body = request.get_json(silent=True) or {}
    single_crop_id = body.get("cropId")
    quantity = body.get("quantity", 1)
    if single_crop_id is not None:
        if single_crop_id not in CATALOG or CATALOG[single_crop_id]["sell_price"] <= 0:
            return error("That crop cannot be sold.")
        if not isinstance(quantity, int) or quantity < 1:
            return error("Choose a valid quantity.")
    with STATE_LOCK:
        state = read_state()
        if state["won"]:
            return error("The garden is complete.")
        order_index = state["market_order_index"] % len(MARKET_ORDERS)
        order = MARKET_ORDERS[order_index]
        if single_crop_id is not None:
            available = state["harvest"].get(single_crop_id, 0)
            if available < quantity:
                return error("There is not enough harvest to sell.")
            total = quantity * CATALOG[single_crop_id]["sell_price"]
            order_quantity = quantity if single_crop_id == order["crop_id"] else 0
            state["harvest"][single_crop_id] -= quantity
            if state["harvest"][single_crop_id] == 0:
                del state["harvest"][single_crop_id]
        else:
            total = sum(
                amount * CATALOG[crop_id]["sell_price"]
                for crop_id, amount in state["harvest"].items()
                if crop_id in CATALOG
            )
            order_quantity = state["harvest"].get(order["crop_id"], 0)
            state["harvest"] = {}
        if total <= 0:
            return error("There is no harvest to sell yet.")
        delivered = min(
            max(0, order["quantity"] - state["market_order_progress"]),
            order_quantity,
        )
        state["market_order_progress"] += delivered
        order_bonus = order["reward"] if state["market_order_progress"] >= order["quantity"] else 0
        if order_bonus:
            state["market_order_index"] = (order_index + 1) % len(MARKET_ORDERS)
            state["market_order_progress"] = 0
        state["coins"] += total + order_bonus
        write_state(state)
        return jsonify({
            "state": state,
            "catalog": CATALOG,
            "marketOrders": MARKET_ORDERS,
            "sold": total,
            "orderBonus": order_bonus,
        })


@app.post("/api/reset")
def reset_game():
    with STATE_LOCK:
        previous = read_state()
        state = new_state()
        state["setup_complete"] = previous["setup_complete"]
        state["garden_name"] = previous["garden_name"]
        state["gardener_name"] = previous["gardener_name"]
        write_state(state)
        return response(state)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
