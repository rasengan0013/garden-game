const $ = (selector) => document.querySelector(selector);
const plotLayer = $("#plotLayer"), inventory = $("#inventoryLayer");
const backdrop = $("#modalBackdrop"), modalTitle = $("#modalTitle");
const modalContent = $("#modalContent"), closeButton = $("#closeModal");
const fullscreenButton = $("#fullscreenButton");
const music = $("#backgroundMusic"), soundButton = $("#soundButton");
const popSound = new Audio("static/audio/action-pop.mp3");
let crops = {}, cropIds = [], orders = [], unlockedCrops = [];
let game, selectedSeed = "", activeModal = "", toastTimer, soundOn = true;
music.volume = 0.25;
popSound.volume = 0.2;

function playMusic() {
  if (soundOn && music.paused) music.play().catch(() => {});
}

function playPop() {
  popSound.currentTime = 0;
  popSound.play().catch(() => {});
}

// The saved game and prices are sent as JSON, a standard data exchange format, by the Flask app.
async function loadPage() {
  try {
    const response = await fetch("/api/state");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load the game.");
    game = result.state;
    crops = result.catalog;
    cropIds = Object.keys(crops).sort((a, b) => crops[a].price - crops[b].price);
    orders = result.marketOrders;
    unlockedCrops = result.unlockedCrops;
    draw();
    setInterval(updateTimers, 1000);
  } catch (error) {
    showToast("Start the Flask app, then open http://127.0.0.1:5000.");
  }
}

// Send a player's action to Flask. Flask checks it and saves the new state.
async function sendAction(action, data = {}) {
  try {
    const response = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The action did not work.");
    game = result.state;
    unlockedCrops = result.unlockedCrops;
    playPop();
    return result;
  } catch (error) {
    showToast(error.message);
    return null;
  }
}

function image(path) { return "static/images/" + path + ".svg"; }
function icon(id) { return image("plants/" + id); }
const treeIcons = {
  sapling: "golden_sapling",
  young_tree: "golden_young_tree",
  mature_tree: "golden_mature_tree",
  ready: "golden_apple_tree"
};

// Small display helpers and functions that draw the garden.
function timeText(seconds) {
  seconds = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(seconds / 60), rest = seconds % 60;
  return minutes ? minutes + "m " + String(rest).padStart(2, "0") + "s" : rest + "s";
}

function stage(plot) {
  const left = plot.ready_at - Date.now() / 1000;
  if (left <= 0) return "ready";
  const progress = 1 - left / crops[plot.crop_id].time;
  if (plot.crop_id === "golden_apple") {
    if (progress < 0.2) return "seed";
    if (progress < 0.4) return "sapling";
    if (progress < 0.7) return "young_tree";
    return "mature_tree";
  }
  return progress < 0.25 ? "seed" : "sprout";
}

function drawPlots() {
  let html = "";
  for (let bed = 0; bed < 2; bed++) {
    html += '<div class="raised-bed" aria-label="Garden bed">';
    for (let cell = 0; cell < 6; cell++) {
      const index = bed * 6 + cell, plot = game.plots[index];
      const plantStage = plot ? stage(plot) : "empty";
      let plant = "";
      if (plot) {
        const isTree = plot.crop_id === "golden_apple";
        const id = plantStage === "seed" ? "seed" : isTree ? treeIcons[plantStage] :
          plantStage === "sprout" ? "sprout" :
          plantStage === "ready" && crops[plot.crop_id].fruit_count > 1
            ? plot.crop_id + "_ready_" + plot.harvests_left : plot.crop_id;
        const sizeClass = plantStage === "seed" ? " seed-icon" : isTree ? " tree-icon" : "";
        plant = '<span class="crop-icon' + sizeClass + '"><img src="' + icon(id) + '" alt=""></span>';
      }
      const timer = plot && plantStage !== "ready"
        ? '<span class="crop-status">' + timeText(plot.ready_at - Date.now() / 1000) + "</span>" : "";
      html += '<button class="plot-button" data-plot="' + index + '" data-stage="' + plantStage + '">' + plant + timer + "</button>";
    }
    html += "</div>";
  }
  plotLayer.innerHTML = html;
}

function inventoryItem(id, isSeed, count) {
  const name = crops[id].name.replace(" seed", "").replace(" bush", "");
  const label = isSeed ? name + " seeds" : name;
  const tag = isSeed ? "button" : "div";
  const css = isSeed ? "seed-item" : "harvest-item";
  const selected = id === selectedSeed && isSeed ? " selected" : "";
  const data = isSeed ? ' data-seed="' + id + '" type="button"' : "";
  const itemIcon = isSeed ? "seed-packet-icon" : "harvest-icon";
  return "<" + tag + ' class="inventory-item ' + css + selected + '"' + data + ">" +
    '<span class="' + itemIcon + '"><img src="' + icon(id) + '" alt=""></span>' +
    '<span class="inventory-item-name">' + label + '</span>' +
    '<span class="inventory-amount">' + count + "</span></" + tag + ">";
}

function drawInventory() {
  const items = [];
  for (const id of cropIds) {
    if (game.seeds[id]) items.push(inventoryItem(id, true, game.seeds[id]));
    if (game.harvest[id]) items.push(inventoryItem(id, false, game.harvest[id]));
  }
  while (items.length < 6) items.push('<div class="inventory-item empty-slot"></div>');
  inventory.innerHTML = '<div class="inventory-header"><h2 class="inventory-title">Inventory</h2></div>' +
    '<div class="inventory-slots">' + items.join("") + "</div>";
}

function draw() {
  $("#coinCount").textContent = game.coins.toLocaleString("en-US");
  $("#gardenTitle").textContent = game.garden_name || "Grandpa's Garden";
  drawPlots();
  drawInventory();
  if (!game.setup_complete) openModal("welcome");
  else if (game.won) openModal("win");
  else if (activeModal) openModal(activeModal);
  else backdrop.hidden = true;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

// Build the welcome, shop, market, and ending windows.
function openModal(name) {
  if (!game) return;
  activeModal = name;
  backdrop.hidden = false;
  $("#modalPanel").classList.toggle("welcome-panel", name === "welcome");
  closeButton.hidden = name === "welcome";
  modalContent.innerHTML = "";

  if (name === "welcome") {
    modalTitle.textContent = "Start a New Chapter";
    modalContent.innerHTML = '<form class="welcome-form" id="gardenForm">' +
      '<div class="welcome-intro"><img class="welcome-apple" src="' + icon("golden_apple") + '" alt="">' +
      '<p class="welcome-copy">Grandpa dreamed of growing a Golden Apple. After he passed, his greenhouse and unfinished dream were left to you.</p></div>' +
      '<label class="welcome-field">Your name<input class="welcome-input" name="playerName" maxlength="18" required placeholder="Type your name" autocomplete="given-name"></label>' +
      '<div class="garden-preview"><span class="garden-preview-label">Your garden</span>' +
      '<strong id="gardenNamePreview" aria-live="polite">My Garden</strong></div>' +
      '<button class="sell-all-button welcome-start" type="submit">Start Journey</button></form>';
    const form = $("#gardenForm");
    const savedName = game.gardener_name || game.garden_name.replace(/['’]s Garden$/i, "");
    form.elements.playerName.value = savedName;
    const preview = $("#gardenNamePreview");
    const updatePreview = () => { preview.textContent = gardenNameFor(form.elements.playerName.value); };
    form.elements.playerName.addEventListener("input", updatePreview);
    updatePreview();
  } else if (name === "buy") {
    modalTitle.textContent = "Buy Seeds";
    const orderName = crops[orders[game.market_order_index % orders.length].crop].name;
    let rows = "";
    for (const id of cropIds) {
      const crop = crops[id];
      const unlocked = unlockedCrops.includes(id);
      const detail = unlocked ? "Grows in " + timeText(crop.time) : "Complete " + orderName + " order";
      rows += '<button class="seed-row" data-buy="' + id + '"' +
        (!unlocked || game.coins < crop.price ? " disabled" : "") + '><img class="row-icon" src="' + icon(id) + '" alt="">' +
        '<span><span class="row-name">' + crop.name + '</span><br><span class="row-detail">' + detail +
        '</span></span><span class="row-price"><img class="coin-dot" src="' + image("coin") + '" alt="">' +
        crop.price.toLocaleString("en-US") + "</span></button>";
    }
    modalContent.innerHTML = '<div class="seed-list">' + rows + "</div>";
  } else if (name === "sell") {
    showSell();
  } else if (name === "win") {
    modalTitle.textContent = "Grandpa's Dream";
    modalContent.innerHTML = '<div class="win-content"><div class="golden-apple"><img src="' + icon("golden_apple") +
      '" alt="Golden Apple"></div><h3>You grew the Golden Apple!</h3>' +
      '<p>Your grandfather’s dream has come true.</p>' +
      '<button class="sell-all-button" data-play-again>Play Again</button></div>';
  }
}

function showSell() {
  modalTitle.textContent = "Sell Harvest";
  const order = orders[game.market_order_index % orders.length];
  let rows = "";
  for (const id of cropIds) {
    const amount = game.harvest[id] || 0;
    if (!amount || !crops[id].sale) continue;
    rows += '<div class="harvest-row"><img class="row-icon" src="' + icon(id) + '" alt="">' +
      '<span class="row-name">' + crops[id].name + " × " + amount + '</span><span class="row-price"><img class="coin-dot" src="' + image("coin") + '" alt="">' +
      (amount * crops[id].sale).toLocaleString("en-US") + '</span><button class="sell-one-button" data-sell="' + id + '">Sell 1</button></div>';
  }
  const list = rows ? '<div class="harvest-list">' + rows + '</div>' : '<div class="modal-empty">No harvest yet.</div>';
  modalContent.innerHTML = '<div class="market-order"><strong>Market order</strong><span>' +
    crops[order.crop].name + ": " + game.market_order_progress + "/" + order.amount +
    '</span><b>Bonus +' + order.bonus + "</b></div>" + list +
    '<button class="sell-all-button" data-sell-all' + (rows ? "" : " disabled") + ">Sell All</button>";
}

// Send each change to Flask; the server returns the modified game state.
async function plantOrHarvest(index) {
  const plot = game.plots[index];
  if (!plot) {
    if (!selectedSeed) return showToast("Choose a seed first.");
    if (!await sendAction("plant", { plotIndex: index, cropId: selectedSeed })) return;
    if (!game.seeds[selectedSeed]) selectedSeed = "";
    draw();
    return;
  }
  if (plot.ready_at > Date.now() / 1000) return showToast("This plant is still growing.");
  if (!await sendAction("harvest", { plotIndex: index })) return;
  draw();
  if (!game.won) showToast("Harvest added to inventory.");
}

async function buySeed(id) {
  if (!await sendAction("buy", { cropId: id })) return;
  selectedSeed = id;
  draw();
  showToast(crops[id].name + " added to your inventory.");
}

async function sellHarvest(id) {
  const result = await sendAction("sell", id ? { cropId: id } : {});
  if (!result) return;
  if (!id) activeModal = "";
  draw();
  showToast("Sold for " + result.sold.toLocaleString("en-US") + " coins" +
    (result.orderBonus ? ". Bonus: " + result.orderBonus : "") + ".");
}

async function startGarden(event) {
  event.preventDefault();
  playMusic();
  const form = event.target;
  const playerName = form.elements.playerName.value.trim();
  if (!await sendAction("setup", {
    gardenName: gardenNameFor(playerName),
    gardenerName: playerName
  })) return;
  activeModal = "";
  draw();
}

function gardenNameFor(name) {
  const cleanName = name.trim();
  return cleanName ? cleanName + "'s Garden" : "My Garden";
}

async function playAgain() {
  if (!await sendAction("reset")) return;
  music.pause();
  music.currentTime = 0;
  selectedSeed = "";
  activeModal = "";
  draw();
}

// Refresh the visible timer once per second.
function updateTimers() {
  if (!game) return;
  const buttons = plotLayer.querySelectorAll(".plot-button");
  for (let i = 0; i < game.plots.length; i++) {
    const plot = game.plots[i];
    if (!plot) continue;
    const button = buttons[i];
    if (button.dataset.stage !== stage(plot)) return drawPlots();
    const timer = button.querySelector(".crop-status");
    if (timer) timer.textContent = timeText(plot.ready_at - Date.now() / 1000);
  }
}

// Button clicks in the scene call the matching game action.
plotLayer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-plot]");
  if (!button || activeModal) return;
  plantOrHarvest(Number(button.dataset.plot));
});
inventory.addEventListener("click", (event) => {
  const button = event.target.closest("[data-seed]");
  if (!button) return;
  selectedSeed = button.dataset.seed;
  drawInventory();
});
modalContent.addEventListener("submit", startGarden);
modalContent.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.buy) buySeed(button.dataset.buy);
  if (button.dataset.sell) sellHarvest(button.dataset.sell);
  if (button.hasAttribute("data-sell-all")) sellHarvest("");
  if (button.hasAttribute("data-play-again")) playAgain();
});
$("#buyHotspot").addEventListener("click", () => openModal("buy"));
$("#sellHotspot").addEventListener("click", () => openModal("sell"));
closeButton.addEventListener("click", () => { activeModal = ""; backdrop.hidden = true; });
fullscreenButton.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
    showToast(isIPhone ? "In Safari, tap Share, then Add to Home Screen." : "Full screen is unavailable here.");
  }
});
soundButton.addEventListener("click", () => {
  soundOn = !soundOn;
  if (soundOn && game?.setup_complete) playMusic();
  else music.pause();
  const label = soundOn ? "Mute music" : "Play music";
  soundButton.setAttribute("aria-label", label);
  soundButton.setAttribute("aria-pressed", soundOn);
  soundButton.title = label;
});
document.addEventListener("fullscreenchange", () => {
  const isFullscreen = Boolean(document.fullscreenElement);
  const label = isFullscreen ? "Exit full screen" : "Open full screen";
  fullscreenButton.setAttribute("aria-pressed", isFullscreen);
  fullscreenButton.setAttribute("aria-label", label);
  fullscreenButton.title = label;
});
$("#resetGame").addEventListener("click", playAgain);
backdrop.addEventListener("click", (event) => {
  if (event.target === backdrop && game.setup_complete && !game.won) {
    activeModal = ""; backdrop.hidden = true;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && game.setup_complete && !game.won) {
    activeModal = ""; backdrop.hidden = true;
  }
});

loadPage();
