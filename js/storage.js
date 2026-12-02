const STORAGE_KEY = "split_and_track_state_v2";

function createDefaultState() {
  return {
    members: ["You", "Alex"],
    expenses: [],
    settlements: [],
    budgets: {}
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();

    const parsed = JSON.parse(raw);
    return {
      members:
        Array.isArray(parsed?.members) && parsed.members.length >= 2
          ? parsed.members
          : ["You", "Alex"],
      expenses: Array.isArray(parsed?.expenses) ? parsed.expenses : [],
      settlements: Array.isArray(parsed?.settlements) ? parsed.settlements : [],
      budgets:
        parsed?.budgets && typeof parsed.budgets === "object" && !Array.isArray(parsed.budgets)
          ? parsed.budgets
          : {}
    };
  } catch (error) {
    console.error("Failed to load state from localStorage:", error);
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Failed to save state to localStorage:", error);
  }
}

export function clearStoredState() {
  localStorage.removeItem(STORAGE_KEY);
}