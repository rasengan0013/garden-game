const SEED_ORDER = ["carrot", "lettuce", "tomato", "strawberry", "golden_apple"];
const IS_OFFLINE_FILE = location.protocol === "file:" || document.body.dataset.gameMode === "offline";
const LOCAL_SAVE_KEY = "grandpas-garden-save-v2";
const LOCAL_CATALOG = {
  carrot: { name: "Carrot", seed_price: 10, sell_price: 30, grow_seconds: 45, harvests: 1 },
  lettuce: { name: "Lettuce", seed_price: 35, sell_price: 55, grow_seconds: 75, harvests: 2 },
  tomato: { name: "Tomato", seed_price: 90, sell_price: 125, grow_seconds: 110, harvests: 2 },
  strawberry: { name: "Strawberry bush", seed_price: 220, sell_price: 200, grow_seconds: 150, harvests: 3 },
  golden_apple: { name: "Golden Apple seed", seed_price: 10000, sell_price: 0, grow_seconds: 120, harvests: 1 },
};
const LOCAL_MARKET_ORDERS = [
  { crop_id: "carrot", quantity: 4, reward: 50 },
  { crop_id: "lettuce", quantity: 4, reward: 100 },
  { crop_id: "tomato", quantity: 4, reward: 160 },
  { crop_id: "strawberry", quantity: 3, reward: 240 },
];
function cropAsset(cropId) {
  return "static/images/emoji/" + cropId + ".png";
}

let gameState = null;
let catalog = {};
let marketOrders = LOCAL_MARKET_ORDERS;
let selectedSeed = null;
let activeModal = null;
let toastTimer = null;

const plotLayer = document.querySelector("#plotLayer");
const inventoryLayer = document.querySelector("#inventoryLayer");
const coinCount = document.querySelector("#coinCount");
const modalBackdrop = document.querySelector("#modalBackdrop");
const modalTitle = document.querySelector("#modalTitle");
const modalContent = document.querySelector("#modalContent");
const gardenTitle = document.querySelector("#gardenTitle");
const sceneHint = document.querySelector("#sceneHint");
const toast = document.querySelector("#toast");

function freshLocalState() {
  return {
    coins: 100,
    seeds: Object.fromEntries(SEED_ORDER.map((id) => [id, 0])),
    harvest: {},
    plots: Array(12).fill(null),
    market_order_index: 0,
    market_order_progress: 0,
    setup_complete: false,
    garden_name: "",
    gardener_name: "",
    won: false,
  };
}

function readLocalState() {
  try {
    const saved = localStorage.getItem(LOCAL_SAVE_KEY);
    if (saved) {
      const state = JSON.parse(saved);
      if (Array.isArray(state.plots) && state.plots.length === 12) {
        state.market_order_index ??= 0;
        state.market_order_progress ??= 0;
        state.setup_complete ??= false;
        state.garden_name ??= "";
        state.gardener_name ??= "";
        return state;
      }
    }
  } catch (_) {
    // Continue with an in-memory game if this browser blocks local file storage.
  }
  return freshLocalState();
}

function saveLocalState(state) {
  try { localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(state)); } catch (_) { /* In-memory fallback. */ }
  return state;
}

function localResult(state, extra = {}) {
  return { state: saveLocalState(state), catalog: LOCAL_CATALOG, marketOrders: LOCAL_MARKET_ORDERS, ...extra };
}

function offlineApi(path, body = {}) {
  const state = readLocalState();
  if (path === "/api/state") return localResult(state);
  if (path === "/api/reset") {
    const resetState = freshLocalState();
    resetState.setup_complete = state.setup_complete;
    resetState.garden_name = state.garden_name;
    resetState.gardener_name = state.gardener_name;
    return localResult(resetState);
  }
  if (path === "/api/setup") {
    const gardenName = typeof body.gardenName === "string" ? body.gardenName.trim().slice(0, 28) : "";
    const gardenerName = typeof body.gardenerName === "string" ? body.gardenerName.trim().slice(0, 20) : "";
    if (!gardenName) throw new Error("Enter a name for your garden.");
    state.garden_name = gardenName;
    state.gardener_name = gardenerName || "Gardener";
    state.setup_complete = true;
    return localResult(state);
  }
  if (state.won) throw new Error("The garden is complete. Start a new game to play again.");

  if (path === "/api/buy") {
    const crop = LOCAL_CATALOG[body.cropId];
    if (!crop) throw new Error("That seed is not available.");
    if (state.coins < crop.seed_price) throw new Error(`You need ${crop.seed_price.toLocaleString("en-US")} coins for this seed.`);
    state.coins -= crop.seed_price;
    state.seeds[body.cropId] = (state.seeds[body.cropId] || 0) + 1;
    return localResult(state);
  }

  if (path === "/api/plant") {
    const { plotIndex, cropId } = body;
    if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= 12 || !LOCAL_CATALOG[cropId]) throw new Error("Choose a seed and a valid empty plot.");
    if (state.plots[plotIndex]) throw new Error("That plot is already occupied.");
    if ((state.seeds[cropId] || 0) < 1) throw new Error("You do not have that seed in your inventory.");
    state.seeds[cropId] -= 1;
    state.plots[plotIndex] = {
      crop_id: cropId,
      harvests_left: LOCAL_CATALOG[cropId].harvests,
      ready_at: Date.now() / 1000 + LOCAL_CATALOG[cropId].grow_seconds,
    };
    return localResult(state);
  }

  if (path === "/api/harvest") {
    const plot = state.plots[body.plotIndex];
    if (!Number.isInteger(body.plotIndex) || body.plotIndex < 0 || body.plotIndex >= 12 || !plot) throw new Error("This plot is empty.");
    if (Date.now() / 1000 < plot.ready_at) throw new Error("This plant is still growing.");
    const cropId = plot.crop_id;
    state.harvest[cropId] = (state.harvest[cropId] || 0) + 1;
    if (cropId === "golden_apple") {
      state.plots[body.plotIndex] = null;
      state.won = true;
    } else {
      plot.harvests_left -= 1;
      if (plot.harvests_left > 0) plot.ready_at = Date.now() / 1000 + LOCAL_CATALOG[cropId].grow_seconds;
      else state.plots[body.plotIndex] = null;
    }
    return localResult(state);
  }

  if (path === "/api/sell") {
    const singleCropId = body.cropId;
    let sold = 0;
    let orderQuantity = 0;
    if (singleCropId) {
      const crop = LOCAL_CATALOG[singleCropId];
      const quantity = body.quantity ?? 1;
      if (!crop || crop.sell_price <= 0) throw new Error("That crop cannot be sold.");
      if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Choose a valid quantity.");
      if ((state.harvest[singleCropId] || 0) < quantity) throw new Error("There is not enough harvest to sell.");
      sold = quantity * crop.sell_price;
      orderQuantity = singleCropId === LOCAL_MARKET_ORDERS[state.market_order_index % LOCAL_MARKET_ORDERS.length].crop_id ? quantity : 0;
      state.harvest[singleCropId] -= quantity;
      if (state.harvest[singleCropId] === 0) delete state.harvest[singleCropId];
    } else {
      sold = Object.entries(state.harvest).reduce((sum, [cropId, quantity]) => sum + quantity * (LOCAL_CATALOG[cropId]?.sell_price || 0), 0);
      orderQuantity = state.harvest[LOCAL_MARKET_ORDERS[state.market_order_index % LOCAL_MARKET_ORDERS.length].crop_id] || 0;
      state.harvest = {};
    }
    if (sold <= 0) throw new Error("There is no harvest to sell yet.");
    const orderIndex = state.market_order_index % LOCAL_MARKET_ORDERS.length;
    const order = LOCAL_MARKET_ORDERS[orderIndex];
    const delivered = Math.min(
      Math.max(0, order.quantity - state.market_order_progress),
      orderQuantity,
    );
    state.market_order_progress += delivered;
    const orderBonus = state.market_order_progress >= order.quantity ? order.reward : 0;
    if (orderBonus) {
      state.market_order_index = (orderIndex + 1) % LOCAL_MARKET_ORDERS.length;
      state.market_order_progress = 0;
    }
    state.coins += sold + orderBonus;
    return localResult(state, { sold, orderBonus });
  }
  throw new Error("Unknown game action.");
}

function formatTime(seconds) {
  const remaining = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return minutes ? `${minutes}m ${String(secs).padStart(2, "0")}s` : `${secs}s`;
}

async function api(path, body) {
  if (IS_OFFLINE_FILE) return offlineApi(path, body);
  const options = body === undefined
    ? { headers: { Accept: "application/json" } }
    : {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      };
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

async function refreshState() {
  const data = await api("/api/state");
  gameState = data.state;
  catalog = data.catalog;
  marketOrders = data.marketOrders || LOCAL_MARKET_ORDERS;
  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function getGrowthStage(plot) {
  const crop = catalog[plot.crop_id];
  const remaining = plot.ready_at - Date.now() / 1000;
  if (remaining <= 0) return "ready";
  const progress = 1 - Math.max(0, remaining) / crop.grow_seconds;
  return progress < 0.25 ? "seed" : "sprout";
}

function currentPlotLabel(plot) {
  if (!plot) return "Empty plot. Select a seed, then click to plant.";
  const crop = catalog[plot.crop_id];
  const remaining = plot.ready_at - Date.now() / 1000;
  const stage = getGrowthStage(plot);
  if (stage === "ready") return crop.name + " is ready. Click to harvest.";
  if (stage === "seed") return crop.name + " seeds are in the soil. Sprout in " + formatTime(remaining) + ".";
  return crop.name + " has sprouted. Ready in " + formatTime(remaining) + ".";
}

function renderPlots() {
  plotLayer.replaceChildren();
  for (let bedIndex = 0; bedIndex < 2; bedIndex += 1) {
    const bed = document.createElement("div");
    bed.className = "raised-bed";
    bed.setAttribute("role", "group");
    bed.setAttribute("aria-label", "Garden bed " + (bedIndex + 1));
    for (let cell = 0; cell < 6; cell += 1) {
      const index = bedIndex * 6 + cell;
      const plot = gameState.plots[index];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "plot-button " + (plot ? "is-planted" : "is-empty");
      const stage = plot ? getGrowthStage(plot) : "empty";
      button.dataset.stage = stage;
      const label = currentPlotLabel(plot);
      button.setAttribute("aria-label", `Plot ${index + 1}: ${label}`);
      button.title = label;
      if (plot) {
        const crop = catalog[plot.crop_id];
        const icon = document.createElement("span");
        icon.className = "crop-icon growth-" + stage;
        icon.setAttribute("aria-hidden", "true");
        if (stage === "seed") {
          icon.append(document.createElement("i"), document.createElement("i"));
        } else {
          const image = document.createElement("img");
          image.src = cropAsset(stage === "sprout" ? "sprout" : plot.crop_id);
          image.alt = "";
          icon.append(image);
        }
        button.append(icon);
        if (stage !== "ready") {
          const status = document.createElement("span");
          status.className = "crop-status crop-status-" + stage;
          const remaining = plot.ready_at - Date.now() / 1000;
          status.textContent = formatTime(remaining);
          button.append(status);
        }
      }
      button.addEventListener("click", () => onPlotClick(index));
      bed.append(button);
    }
    plotLayer.append(bed);
  }
}

function updatePlotTimers() {
  if (!gameState) return;
  const buttons = plotLayer.querySelectorAll(".plot-button");
  for (let index = 0; index < gameState.plots.length; index += 1) {
    const plot = gameState.plots[index];
    if (!plot) continue;
    const button = buttons[index];
    const stage = getGrowthStage(plot);
    if (button.dataset.stage !== stage) {
      renderPlots();
      return;
    }
    const remaining = plot.ready_at - Date.now() / 1000;
    const status = button.querySelector(".crop-status");
    if (status) status.textContent = formatTime(remaining);
    const label = currentPlotLabel(plot);
    button.setAttribute("aria-label", `Plot ${index + 1}: ${label}`);
    button.title = label;
  }
}

function renderInventory() {
  inventoryLayer.replaceChildren();
  const header = document.createElement("div");
  header.className = "inventory-header";
  const title = document.createElement("h2");
  title.className = "inventory-title";
  title.textContent = "Inventory";
  header.append(title);

  const slots = document.createElement("div");
  slots.className = "inventory-slots";
  const items = [];
  SEED_ORDER.forEach((cropId) => {
    const count = gameState.seeds[cropId] || 0;
    if (count > 0) items.push({ cropId, kind: "seed", count });
  });
  SEED_ORDER.forEach((cropId) => {
    const count = gameState.harvest[cropId] || 0;
    if (count > 0) items.push({ cropId, kind: "harvest", count });
  });
  items.forEach((item) => slots.append(createInventorySlot(item)));
  while (slots.children.length < 6) slots.append(createEmptyInventorySlot());
  inventoryLayer.append(header, slots);
}

function displayCropName(cropId) {
  return catalog[cropId].name.replace(/ seed$/i, "").replace(/ bush$/i, "");
}

function createInventorySlot(item) {
  const { cropId, kind, count } = item;
  const cropName = displayCropName(cropId);
  const isSeed = kind === "seed";
  const slot = document.createElement(isSeed ? "button" : "div");
  slot.className = `inventory-item ${isSeed ? "seed-item" : "harvest-item"} ${selectedSeed === cropId && isSeed ? "selected" : ""}`;
  if (isSeed) slot.type = "button";
  slot.setAttribute("aria-label", `${cropName} ${isSeed ? "seeds" : "harvest"}, ${count}`);
  slot.title = `${cropName} ${isSeed ? "seeds" : "harvest"}: ${count}`;
  slot.append(createInventoryIcon(cropId, isSeed));

  const name = document.createElement("span");
  name.className = "inventory-item-name";
  name.textContent = isSeed ? `${cropName} seeds` : cropName;
  slot.append(name, createInventoryAmount(count));

  if (isSeed) {
    slot.addEventListener("click", () => {
      selectedSeed = cropId;
      sceneHint.textContent = `${cropName} selected. Tap an empty plot.`;
      renderInventory();
    });
  } else {
    slot.setAttribute("role", "group");
  }
  return slot;
}

function createEmptyInventorySlot() {
  const slot = document.createElement("div");
  slot.className = "inventory-item empty-slot";
  slot.setAttribute("aria-hidden", "true");
  return slot;
}

function createInventoryIcon(cropId, isSeed) {
  const icon = document.createElement("span");
  icon.className = isSeed ? "seed-packet-icon" : "harvest-icon";
  icon.setAttribute("aria-hidden", "true");
  const image = document.createElement("img");
  image.src = cropAsset(cropId);
  image.alt = "";
  icon.append(image);
  return icon;
}

function createInventoryAmount(count) {
  const amount = document.createElement("span");
  amount.className = "inventory-amount";
  amount.textContent = String(count);
  return amount;
}

function render() {
  coinCount.textContent = gameState.coins.toLocaleString("en-US");
  gardenTitle.textContent = gameState.garden_name || "Grandpa's Garden";
  renderPlots();
  renderInventory();
  if (!gameState.setup_complete) openModal("welcome");
  else if (gameState.won) openModal("win");
  else if (activeModal === "buy") openModal("buy");
  else if (activeModal === "sell") openModal("sell");
}

async function onPlotClick(index) {
  const plot = gameState.plots[index];
  try {
    if (!plot) {
      if (!selectedSeed) {
        showToast("Choose a seed first.");
        return;
      }
      const data = await api("/api/plant", { plotIndex: index, cropId: selectedSeed });
      gameState = data.state;
      const name = catalog[selectedSeed].name;
      selectedSeed = gameState.seeds[selectedSeed] > 0 ? selectedSeed : null;
      sceneHint.textContent = selectedSeed ? `Planted ${name}. Tap another plot or seed.` : `Planted ${name}. Choose another seed.`;
      render();
      return;
    }
    if (plot.ready_at > Date.now() / 1000) {
      showToast(`${catalog[plot.crop_id].name} is still growing.`);
      return;
    }
    const data = await api("/api/harvest", { plotIndex: index });
    gameState = data.state;
    if (gameState.won) {
      activeModal = "win";
      render();
      return;
    }
    const crop = catalog[plot.crop_id];
    showToast(plot.harvests_left > 1 ? `Harvested ${crop.name}. It will grow again.` : `Harvested ${crop.name}.`);
    sceneHint.textContent = "Harvest added. Open Sell harvest to sell it.";
    render();
  } catch (error) {
    showToast(error.message);
  }
}

function openModal(name) {
  activeModal = name;
  modalBackdrop.hidden = false;
  document.querySelector("#closeModal").hidden = name === "welcome";
  modalContent.replaceChildren();
  if (name === "welcome") renderWelcomeModal();
  if (name === "buy") renderBuyModal();
  if (name === "sell") renderSellModal();
  if (name === "win") renderWinModal();
}

function closeModal() {
  if (gameState?.won || !gameState?.setup_complete) return;
  activeModal = null;
  modalBackdrop.hidden = true;
}

function renderWelcomeModal() {
  modalTitle.textContent = "Name Your Garden";
  const intro = document.createElement("p");
  intro.className = "welcome-copy";
  intro.textContent = "Give the garden a name and choose who will care for it.";

  const form = document.createElement("form");
  form.className = "welcome-form";
  const gardenField = document.createElement("label");
  gardenField.className = "welcome-field";
  gardenField.textContent = "Garden name";
  const gardenInput = document.createElement("input");
  gardenInput.className = "welcome-input";
  gardenInput.name = "gardenName";
  gardenInput.type = "text";
  gardenInput.maxLength = 28;
  gardenInput.required = true;
  gardenInput.placeholder = "For example, Grandpa's Garden";
  gardenInput.value = gameState.garden_name || "";
  gardenField.append(gardenInput);

  const gardenerField = document.createElement("label");
  gardenerField.className = "welcome-field";
  gardenerField.textContent = "Gardener's name (optional)";
  const gardenerInput = document.createElement("input");
  gardenerInput.className = "welcome-input";
  gardenerInput.name = "gardenerName";
  gardenerInput.type = "text";
  gardenerInput.maxLength = 20;
  gardenerInput.placeholder = "Gardener";
  gardenerInput.value = gameState.gardener_name === "Gardener" ? "" : (gameState.gardener_name || "");
  gardenerField.append(gardenerInput);

  const startButton = document.createElement("button");
  startButton.className = "sell-all-button welcome-start";
  startButton.type = "submit";
  startButton.textContent = "Start Garden";
  form.append(intro, gardenField, gardenerField, startButton);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const gardenName = gardenInput.value.trim();
    if (!gardenName) {
      gardenInput.focus();
      return;
    }
    try {
      const data = await api("/api/setup", { gardenName, gardenerName: gardenerInput.value.trim() });
      gameState = data.state;
      activeModal = null;
      modalBackdrop.hidden = true;
      render();
      showToast(gameState.gardener_name === "Gardener" ? `Welcome to ${gameState.garden_name}!` : `Welcome, ${gameState.gardener_name}!`);
    } catch (error) {
      showToast(error.message);
    }
  });
  modalContent.append(form);
  gardenInput.focus();
}

function renderBuyModal() {
  modalTitle.textContent = "Buy Seeds";
  const list = document.createElement("div");
  list.className = "seed-list";
  SEED_ORDER.forEach((cropId) => {
    const crop = catalog[cropId];
    const row = document.createElement("button");
    row.type = "button";
    row.className = "seed-row";
    row.disabled = gameState.coins < crop.seed_price;
    row.innerHTML = `<img class="row-icon" src="${cropAsset(cropId)}" alt=""><span><span class="row-name">${crop.name}</span><br><span class="row-detail">Grows in ${formatTime(crop.grow_seconds)}</span></span><span class="row-price"><i class="coin-dot" aria-hidden="true"></i>${crop.seed_price.toLocaleString("en-US")}</span>`;
    row.addEventListener("click", async () => {
      try {
        const data = await api("/api/buy", { cropId });
        gameState = data.state;
        selectedSeed = cropId;
        showToast(`${crop.name} added to your inventory.`);
        render();
      } catch (error) {
        showToast(error.message);
      }
    });
    list.append(row);
  });
  modalContent.append(list);
}

function renderSellModal() {
  modalTitle.textContent = "Sell Harvest";
  const order = marketOrders[gameState.market_order_index] || LOCAL_MARKET_ORDERS[0];
  const orderCrop = catalog[order.crop_id];
  const orderBanner = document.createElement("div");
  orderBanner.className = "market-order";
  const orderHeading = document.createElement("strong");
  orderHeading.textContent = "Market order";
  const orderTarget = document.createElement("span");
  orderTarget.textContent = `${orderCrop.name}: ${gameState.market_order_progress}/${order.quantity}`;
  const orderReward = document.createElement("b");
  orderReward.textContent = `Bonus +${order.reward}`;
  orderBanner.append(orderHeading, orderTarget, orderReward);
  modalContent.append(orderBanner);
  const rows = SEED_ORDER
    .filter((cropId) => cropId !== "golden_apple" && (gameState.harvest[cropId] || 0) > 0)
    .map((cropId) => {
      const crop = catalog[cropId];
      const quantity = gameState.harvest[cropId];
      return `<div class="harvest-row"><img class="row-icon" src="${cropAsset(cropId)}" alt=""><span class="row-name">${crop.name} × ${quantity}</span><span class="row-price"><i class="coin-dot" aria-hidden="true"></i>${(quantity * crop.sell_price).toLocaleString("en-US")}</span><button class="sell-one-button" type="button" data-crop-id="${cropId}" aria-label="Sell one ${crop.name}">Sell 1</button></div>`;
    });
  if (rows.length === 0) {
    const empty = document.createElement("div");
    empty.className = "modal-empty";
    empty.textContent = "No harvest yet.";
    modalContent.append(empty);
  } else {
    const list = document.createElement("div");
    list.className = "harvest-list";
    list.innerHTML = rows.join("");
    list.querySelectorAll(".sell-one-button").forEach((sellButton) => {
      sellButton.addEventListener("click", async () => {
        try {
          const cropId = sellButton.dataset.cropId;
          const data = await api("/api/sell", { cropId, quantity: 1 });
          gameState = data.state;
          const bonusMessage = data.orderBonus ? ` Market order complete: +${data.orderBonus} bonus!` : "";
          showToast(`Sold 1 ${catalog[cropId].name} for ${data.sold.toLocaleString("en-US")} coins.${bonusMessage}`);
          render();
        } catch (error) {
          showToast(error.message);
        }
      });
    });
    modalContent.append(list);
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sell-all-button";
  button.textContent = "Sell All";
  button.disabled = rows.length === 0;
  button.addEventListener("click", async () => {
    try {
      const data = await api("/api/sell", {});
      gameState = data.state;
      const bonusMessage = data.orderBonus ? ` Market order complete: +${data.orderBonus} bonus!` : "";
      showToast(`Sold harvest for ${data.sold.toLocaleString("en-US")} coins.${bonusMessage}`);
      closeModal();
      sceneHint.textContent = "Coins added. Choose more seeds.";
      render();
    } catch (error) {
      showToast(error.message);
    }
  });
  modalContent.append(button);
}

function renderWinModal() {
  modalTitle.textContent = "Grandpa's Dream";
  modalContent.innerHTML = '<div class="win-content"><div class="golden-apple"><img src="static/images/emoji/golden_apple.png" alt="Golden Apple"></div><h3>You grew the Golden Apple!</h3><p>Your grandfather’s dream has come true.</p><button class="sell-all-button" id="newGameButton" type="button">Play Again</button></div>';
  document.querySelector("#newGameButton").addEventListener("click", async () => {
    const data = await api("/api/reset", {});
    gameState = data.state;
    selectedSeed = null;
    activeModal = null;
    modalBackdrop.hidden = true;
    sceneHint.textContent = "Select a seed, then tap a plot.";
    render();
  });
}

document.querySelector("#buyHotspot").addEventListener("click", () => openModal("buy"));
document.querySelector("#sellHotspot").addEventListener("click", () => openModal("sell"));
document.querySelector("#closeModal").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (event) => {
  if (event.target === modalBackdrop) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});
document.querySelector("#resetGame").addEventListener("click", async () => {
  const data = await api("/api/reset", {});
  gameState = data.state;
  selectedSeed = null;
  activeModal = null;
  modalBackdrop.hidden = true;
  sceneHint.textContent = "Select a seed, then tap a plot.";
  showToast("New garden started with 100 coins.");
  render();
});

refreshState().catch((error) => showToast(error.message));
setInterval(updatePlotTimers, 1000);
