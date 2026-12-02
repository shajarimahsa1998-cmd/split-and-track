import { loadState, saveState, clearStoredState } from "./storage.js";
import {
  CATEGORIES,
  calculateExpenseShares,
  calculateBalances,
  calculateSuggestedSettlements,
  calculateCategorySpending,
  getSplitLabel,
  formatCurrency,
  roundToCents
} from "./calculations.js";

const totalOutflowEl = document.getElementById("totalOutflow");
const youNetBalanceEl = document.getElementById("youNetBalance");
const youNetSubtextEl = document.getElementById("youNetSubtext");
const memberCountEl = document.getElementById("memberCount");

const addMemberForm = document.getElementById("addMemberForm");
const memberNameInput = document.getElementById("memberNameInput");
const balancesGridEl = document.getElementById("balancesGrid");
const suggestionsListEl = document.getElementById("suggestionsList");

const budgetForm = document.getElementById("budgetForm");
const budgetMonthInput = document.getElementById("budgetMonthInput");
const budgetCategoryInput = document.getElementById("budgetCategoryInput");
const budgetLimitInput = document.getElementById("budgetLimitInput");
const budgetProgressListEl = document.getElementById("budgetProgressList");
const categoryBreakdownListEl = document.getElementById("categoryBreakdownList");

const expenseForm = document.getElementById("expenseForm");
const descInput = document.getElementById("descInput");
const amountInput = document.getElementById("amountInput");
const categoryInput = document.getElementById("categoryInput");
const paidByInput = document.getElementById("paidByInput");
const splitTypeInput = document.getElementById("splitTypeInput");
const participantsContainer = document.getElementById("participantsContainer");
const customSplitContainer = document.getElementById("customSplitContainer");
const dateInput = document.getElementById("dateInput");

const descError = document.getElementById("descError");
const amountError = document.getElementById("amountError");
const splitError = document.getElementById("splitError");

const settlementForm = document.getElementById("settlementForm");
const settleFromInput = document.getElementById("settleFromInput");
const settleToInput = document.getElementById("settleToInput");
const settleAmountInput = document.getElementById("settleAmountInput");
const settleDateInput = document.getElementById("settleDateInput");
const settleError = document.getElementById("settleError");

const searchActivityInput = document.getElementById("searchActivityInput");
const filterCategoryEl = document.getElementById("filterCategory");
const sortActivitySelect = document.getElementById("sortActivitySelect");
const undoBannerEl = document.getElementById("undoBanner");
const undoMessageEl = document.getElementById("undoMessage");
const undoDeleteBtn = document.getElementById("undoDeleteBtn");
const expenseListEl = document.getElementById("expenseList");
const emptyStateEl = document.getElementById("emptyState");
const clearAllBtn = document.getElementById("clearAllBtn");

let state = loadState();
let activeCategory = "All";
let searchQuery = "";
let sortOrder = "date-desc";
let lastDeleted = null;
let undoTimer = null;

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function currentMonthKey() {
  return todayISO().slice(0, 7);
}

function setDefaultDates() {
  const today = todayISO();
  if (dateInput && !dateInput.value) dateInput.value = today;
  if (settleDateInput && !settleDateInput.value) settleDateInput.value = today;
  if (budgetMonthInput && !budgetMonthInput.value) {
    budgetMonthInput.value = currentMonthKey();
  }
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = String(text ?? "");
  return div.innerHTML;
}

function getSelectedParticipants() {
  if (!participantsContainer) return [...state.members];
  const checked = Array.from(
    participantsContainer.querySelectorAll('input[type="checkbox"]:checked')
  ).map((cb) => cb.value);

  return checked.length > 0 ? checked : [...state.members];
}

function renderCustomSplitInputs() {
  if (!customSplitContainer || !splitTypeInput) return;

  const splitType = splitTypeInput.value;
  const participants = getSelectedParticipants();

  if (splitType === "equal" || participants.length === 0) {
    customSplitContainer.classList.add("hidden");
    customSplitContainer.innerHTML = "";
    if (splitError) splitError.textContent = "";
    return;
  }

  const unitLabel = splitType === "percent" ? "%" : "€";
  const totalAmt = parseFloat(amountInput?.value) || 0;
  const defaultVal =
    splitType === "percent"
      ? (100 / participants.length).toFixed(2)
      : (totalAmt / participants.length).toFixed(2);

  customSplitContainer.classList.remove("hidden");
  customSplitContainer.innerHTML = participants
    .map(
      (person) => `
      <div class="custom-split-row">
        <span>${escapeHtml(person)} (${unitLabel})</span>
        <input
          type="number"
          step="0.01"
          min="0"
          data-member="${escapeHtml(person)}"
          class="custom-split-input"
          value="${defaultVal}"
        />
      </div>
    `
    )
    .join("");
}

function renderMemberSelectsAndParticipants() {
  const optionsHtml = state.members
    .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
    .join("");

  if (paidByInput) {
    const prevPaidBy = paidByInput.value;
    paidByInput.innerHTML = optionsHtml;
    paidByInput.value = state.members.includes(prevPaidBy) ? prevPaidBy : state.members[0];
  }

  if (settleFromInput) {
    const prevFrom = settleFromInput.value;
    settleFromInput.innerHTML = optionsHtml;
    settleFromInput.value = state.members.includes(prevFrom) ? prevFrom : state.members[0];
  }

  if (settleToInput) {
    const prevTo = settleToInput.value;
    settleToInput.innerHTML = optionsHtml;
    if (state.members.includes(prevTo)) {
      settleToInput.value = prevTo;
    } else if (state.members.length > 1) {
      settleToInput.value = state.members[1];
    }
  }

  if (participantsContainer) {
    const prevChecked = new Set(
      Array.from(
        participantsContainer.querySelectorAll('input[type="checkbox"]:checked')
      ).map((cb) => cb.value)
    );

    participantsContainer.innerHTML = state.members
      .map((member) => {
        const checked = prevChecked.size === 0 || prevChecked.has(member) ? "checked" : "";
        return `
          <label class="participant-pill">
            <input type="checkbox" value="${escapeHtml(member)}" ${checked} />
            <span>${escapeHtml(member)}</span>
          </label>
        `;
      })
      .join("");
  }

  renderCustomSplitInputs();
}

function collectCustomValues() {
  const values = {};
  let sum = 0;
  if (!customSplitContainer) return { values, sum };

  customSplitContainer.querySelectorAll(".custom-split-input").forEach((input) => {
    const member = input.dataset.member;
    const val = roundToCents(parseFloat(input.value) || 0);
    values[member] = val;
    sum = roundToCents(sum + val);
  });
  return { values, sum };
}

function renderSuggestions(netBalances) {
  if (!suggestionsListEl) return;

  const suggestions = calculateSuggestedSettlements(netBalances);

  if (suggestions.length === 0) {
    suggestionsListEl.innerHTML =
      `<p class="suggestions-empty">Everyone is settled up—no repayments needed.</p>`;
    return;
  }

  suggestionsListEl.innerHTML = suggestions
    .map(
      (s, index) => `
      <div class="suggestion-card">
        <div class="suggestion-text">
          <span class="suggestion-route">${escapeHtml(s.from)} → ${escapeHtml(s.to)}</span>
          <span class="suggestion-amount">${formatCurrency(s.amount)}</span>
        </div>
        <button
          type="button"
          class="btn btn-primary btn-settle-now"
          data-index="${index}"
        >
          Settle
        </button>
      </div>
    `
    )
    .join("");
}

function renderBudgetsAndBreakdown() {
  const monthKey = budgetMonthInput?.value || currentMonthKey();
  const { totals, grandTotal } = calculateCategorySpending(state.expenses, monthKey);
  const monthBudgets = state.budgets[monthKey] || {};

  if (budgetProgressListEl) {
    const budgetedCategories = CATEGORIES.filter((cat) => (monthBudgets[cat] || 0) > 0);

    if (budgetedCategories.length === 0) {
      budgetProgressListEl.innerHTML =
        `<p class="suggestions-empty">No budgets set for ${escapeHtml(monthKey)} yet. Use the form above to set a limit.</p>`;
    } else {
      budgetProgressListEl.innerHTML = budgetedCategories
        .map((cat) => {
          const limit = monthBudgets[cat];
          const spent = totals[cat] || 0;
          const pct = Math.min(100, (spent / limit) * 100);
          const rawPct = Math.round((spent / limit) * 100);

          let fillClass = "";
          if (rawPct >= 100) fillClass = "progress-over";
          else if (rawPct >= 80) fillClass = "progress-warn";

          return `
            <div class="budget-row">
              <div class="budget-meta">
                <strong>${escapeHtml(cat)}</strong>
                <span>${formatCurrency(spent)} / ${formatCurrency(limit)} (${rawPct}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${fillClass}" style="width: ${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  if (categoryBreakdownListEl) {
    categoryBreakdownListEl.innerHTML = CATEGORIES.map((cat) => {
      const spent = totals[cat] || 0;
      const sharePct = grandTotal > 0 ? Math.round((spent / grandTotal) * 100) : 0;

      return `
        <div class="breakdown-row">
          <div class="breakdown-meta">
            <span>${escapeHtml(cat)}</span>
            <span>${formatCurrency(spent)} (${sharePct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${sharePct}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }
}

function renderKpisAndBalances() {
  const { totalOutflow, youBalance, netBalances } = calculateBalances(state);

  if (totalOutflowEl) totalOutflowEl.textContent = formatCurrency(totalOutflow);
  if (memberCountEl) memberCountEl.textContent = String(state.members.length);

  if (youNetBalanceEl) {
    youNetBalanceEl.textContent = formatCurrency(youBalance);
    youNetBalanceEl.className = "kpi-value";
    if (youBalance > 0) {
      youNetBalanceEl.classList.add("balance-pos");
      if (youNetSubtextEl) youNetSubtextEl.textContent = "Others owe you overall";
    } else if (youBalance < 0) {
      youNetBalanceEl.classList.add("balance-neg");
      if (youNetSubtextEl) youNetSubtextEl.textContent = "You owe others overall";
    } else {
      youNetBalanceEl.classList.add("balance-zero");
      if (youNetSubtextEl) youNetSubtextEl.textContent = "All settled up";
    }
  }

  if (balancesGridEl) {
    balancesGridEl.innerHTML = state.members
      .map((member) => {
        const bal = netBalances[member] ?? 0;
        let statusClass = "balance-zero";
        let statusText = "Settled";

        if (bal > 0) {
          statusClass = "balance-pos";
          statusText = `Gets back ${formatCurrency(bal)}`;
        } else if (bal < 0) {
          statusClass = "balance-neg";
          statusText = `Owes ${formatCurrency(Math.abs(bal))}`;
        }

        return `
          <div class="balance-chip">
            <span class="balance-name">${escapeHtml(member)}</span>
            <span class="balance-value ${statusClass}">${formatCurrency(bal)}</span>
            <span class="kpi-subtext">${statusText}</span>
          </div>
        `;
      })
      .join("");
  }

  renderSuggestions(netBalances);
  renderBudgetsAndBreakdown();
}

function matchesSearch(item, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (item.kind === "settlement") {
    return (
      String(item.from || "").toLowerCase().includes(q) ||
      String(item.to || "").toLowerCase().includes(q) ||
      "settlement".includes(q)
    );
  }
  return (
    String(item.description || "").toLowerCase().includes(q) ||
    String(item.paidBy || "").toLowerCase().includes(q) ||
    String(item.category || "").toLowerCase().includes(q)
  );
}

function sortItems(items, order) {
  const copy = [...items];
  switch (order) {
    case "date-asc":
      return copy.sort((a, b) => new Date(a.date) - new Date(b.date));
    case "amount-desc":
      return copy.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
    case "amount-asc":
      return copy.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
    case "date-desc":
    default:
      return copy.sort((a, b) => new Date(b.date) - new Date(a.date));
  }
}

function renderFeed() {
  if (!expenseListEl || !emptyStateEl) return;

  const currentSearch = (searchActivityInput?.value ?? searchQuery).trim();
  const category = filterCategoryEl ? filterCategoryEl.value : activeCategory;
  const order = sortActivitySelect ? sortActivitySelect.value : sortOrder;

  const combined = [
    ...state.expenses.map((e) => ({ ...e, kind: "expense" })),
    ...state.settlements.map((s) => ({ ...s, kind: "settlement" }))
  ];

  const filtered = sortItems(
    combined.filter((item) => {
      const catMatch =
        category === "All" || (item.kind === "expense" && item.category === category);
      return catMatch && matchesSearch(item, currentSearch);
    }),
    order
  );

  expenseListEl.innerHTML = "";

  if (filtered.length === 0) {
    emptyStateEl.style.display = "block";
    return;
  }

  emptyStateEl.style.display = "none";

  filtered.forEach((item) => {
    const row = document.createElement("article");
    row.className = "expense-item";

    if (item.kind === "settlement") {
      row.innerHTML = `
        <div class="expense-main">
          <span class="expense-title">${escapeHtml(item.from)} → ${escapeHtml(item.to)}</span>
          <div class="expense-meta">
            <span class="badge settlement-badge">Settlement</span>
            <span>${escapeHtml(item.date)}</span>
          </div>
        </div>
        <div class="expense-right">
          <div class="expense-amounts">
            <div class="expense-total">${formatCurrency(item.amount)}</div>
            <div class="expense-split-note">Repayment logged</div>
          </div>
          <button
            type="button"
            class="btn-delete"
            data-kind="settlement"
            data-id="${escapeHtml(item.id)}"
            title="Delete settlement"
          >✕</button>
        </div>
      `;
    } else {
      const shares = calculateExpenseShares(item, state.members);
      const shareSummary = Object.entries(shares)
        .filter(([, v]) => v > 0)
        .map(([person, v]) => `${person}: ${formatCurrency(v)}`)
        .join(" · ");

      row.innerHTML = `
        <div class="expense-main">
          <span class="expense-title">${escapeHtml(item.description)}</span>
          <div class="expense-meta">
            <span class="badge">${escapeHtml(item.category)}</span>
            <span>Paid by ${escapeHtml(item.paidBy)}</span>
            <span>•</span>
            <span>${escapeHtml(item.date)}</span>
          </div>
          <div class="expense-split-note">${escapeHtml(shareSummary || getSplitLabel(item))}</div>
        </div>
        <div class="expense-right">
          <div class="expense-amounts">
            <div class="expense-total">${formatCurrency(item.amount)}</div>
            <div class="expense-split-note">${escapeHtml(getSplitLabel(item))}</div>
          </div>
          <button
            type="button"
            class="btn-delete"
            data-kind="expense"
            data-id="${escapeHtml(item.id)}"
            title="Delete expense"
          >✕</button>
        </div>
      `;
    }

    expenseListEl.appendChild(row);
  });
}

function showUndoBanner(kind, item, index) {
  if (!undoBannerEl || !undoMessageEl) return;
  lastDeleted = { kind, item, index };

  const label =
    kind === "settlement" ? `${item.from} → ${item.to}` : item.description || "Expense";
  undoMessageEl.textContent = `Deleted "${label}".`;
  undoBannerEl.classList.remove("hidden");

  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    lastDeleted = null;
    undoBannerEl.classList.add("hidden");
  }, 6000);
}

function hideUndoBanner() {
  lastDeleted = null;
  if (undoTimer) clearTimeout(undoTimer);
  undoBannerEl?.classList.add("hidden");
}

function renderApp() {
  renderKpisAndBalances();
  renderFeed();
}

addMemberForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = memberNameInput?.value.trim() || "";
  if (!name) return;

  const exists = state.members.some((m) => m.toLowerCase() === name.toLowerCase());
  if (!exists) {
    state.members = [...state.members, name];
    saveState(state);
  }

  if (memberNameInput) memberNameInput.value = "";
  renderMemberSelectsAndParticipants();
  renderApp();
});

budgetForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const monthKey = budgetMonthInput?.value || currentMonthKey();
  const cat = budgetCategoryInput?.value || "Other";
  const limit = roundToCents(parseFloat(budgetLimitInput?.value || "0"));

  if (Number.isNaN(limit) || limit < 0) return;

  const existingMonth = { ...(state.budgets[monthKey] || {}) };
  if (limit === 0) {
    delete existingMonth[cat];
  } else {
    existingMonth[cat] = limit;
  }

  state.budgets = {
    ...state.budgets,
    [monthKey]: existingMonth
  };

  saveState(state);
  if (budgetLimitInput) budgetLimitInput.value = "";
  renderBudgetsAndBreakdown();
});

budgetMonthInput?.addEventListener("change", renderBudgetsAndBreakdown);

splitTypeInput?.addEventListener("change", renderCustomSplitInputs);
amountInput?.addEventListener("input", renderCustomSplitInputs);
participantsContainer?.addEventListener("change", renderCustomSplitInputs);

expenseForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (descError) descError.textContent = "";
  if (amountError) amountError.textContent = "";
  if (splitError) splitError.textContent = "";

  const description = descInput?.value.trim() || "";
  const amount = parseFloat(amountInput?.value || "0");
  const participants = getSelectedParticipants();
  const splitType = splitTypeInput?.value || "equal";

  let valid = true;
  if (!description) {
    if (descError) descError.textContent = "Please enter a description.";
    valid = false;
  }
  if (Number.isNaN(amount) || amount <= 0) {
    if (amountError) amountError.textContent = "Enter an amount greater than €0.00.";
    valid = false;
  }
  if (participants.length === 0) {
    if (splitError) splitError.textContent = "Select at least one participant.";
    valid = false;
  }

  let exactShares = null;
  let percentShares = null;

  if (valid && splitType === "exact") {
    const { values, sum } = collectCustomValues();
    if (Math.abs(sum - roundToCents(amount)) > 0.02) {
      if (splitError) {
        splitError.textContent = `Custom amounts (${formatCurrency(sum)}) must match total (${formatCurrency(amount)}).`;
      }
      valid = false;
    } else {
      exactShares = values;
    }
  }

  if (valid && splitType === "percent") {
    const { values, sum } = collectCustomValues();
    if (Math.abs(sum - 100) > 0.05) {
      if (splitError) {
        splitError.textContent = `Percentages (${sum}%) must add up to 100%.`;
      }
      valid = false;
    } else {
      percentShares = values;
    }
  }

  if (!valid) return;

  const newExpense = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    description,
    amount: roundToCents(amount),
    category: categoryInput?.value || "Other",
    paidBy: paidByInput?.value || state.members[0],
    participants,
    splitType,
    exactShares,
    percentShares,
    date: dateInput?.value || todayISO()
  };

  state.expenses = [newExpense, ...state.expenses];
  saveState(state);
  renderApp();

  expenseForm.reset();
  setDefaultDates();
  renderMemberSelectsAndParticipants();
  descInput?.focus();
});

settlementForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (settleError) settleError.textContent = "";

  const from = settleFromInput?.value || "";
  const to = settleToInput?.value || "";
  const amount = parseFloat(settleAmountInput?.value || "0");

  if (from === to) {
    if (settleError) settleError.textContent = "Payer and receiver must be different people.";
    return;
  }
  if (Number.isNaN(amount) || amount <= 0) {
    if (settleError) settleError.textContent = "Enter a valid settlement amount.";
    return;
  }

  const newSettlement = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    from,
    to,
    amount: roundToCents(amount),
    date: settleDateInput?.value || todayISO()
  };

  state.settlements = [newSettlement, ...state.settlements];
  saveState(state);
  renderApp();

  if (settleAmountInput) settleAmountInput.value = "";
  if (settleDateInput) settleDateInput.value = todayISO();
});

suggestionsListEl?.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-settle-now");
  if (!btn) return;

  const { netBalances } = calculateBalances(state);
  const suggestions = calculateSuggestedSettlements(netBalances);
  const chosen = suggestions[Number(btn.dataset.index)];
  if (!chosen) return;

  const newSettlement = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    from: chosen.from,
    to: chosen.to,
    amount: roundToCents(chosen.amount),
    date: todayISO()
  };

  state.settlements = [newSettlement, ...state.settlements];
  saveState(state);
  renderApp();
});

expenseListEl?.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-delete");
  if (!btn) return;
  const { id, kind } = btn.dataset;

  if (kind === "settlement") {
    const idx = state.settlements.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const [removed] = state.settlements.splice(idx, 1);
    saveState(state);
    showUndoBanner("settlement", removed, idx);
  } else {
    const idx = state.expenses.findIndex((ex) => ex.id === id);
    if (idx === -1) return;
    const [removed] = state.expenses.splice(idx, 1);
    saveState(state);
    showUndoBanner("expense", removed, idx);
  }

  renderApp();
});

undoDeleteBtn?.addEventListener("click", () => {
  if (!lastDeleted) return;
  const { kind, item, index } = lastDeleted;

  if (kind === "settlement") {
    state.settlements.splice(Math.min(index, state.settlements.length), 0, item);
  } else {
    state.expenses.splice(Math.min(index, state.expenses.length), 0, item);
  }

  saveState(state);
  hideUndoBanner();
  renderApp();
});

searchActivityInput?.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim();
  renderFeed();
});

searchActivityInput?.addEventListener("search", (e) => {
  searchQuery = e.target.value.trim();
  renderFeed();
});

filterCategoryEl?.addEventListener("change", (e) => {
  activeCategory = e.target.value;
  renderFeed();
});

sortActivitySelect?.addEventListener("change", (e) => {
  sortOrder = e.target.value;
  renderFeed();
});

clearAllBtn?.addEventListener("click", () => {
  if (state.expenses.length === 0 && state.settlements.length === 0) return;
  if (!window.confirm("Reset all expenses, settlements, and extra members?")) return;

  hideUndoBanner();
  clearStoredState();
  state = loadState();
  renderMemberSelectsAndParticipants();
  renderApp();
});

setDefaultDates();
renderMemberSelectsAndParticipants();
renderApp();