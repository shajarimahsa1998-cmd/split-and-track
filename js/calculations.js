export const CATEGORIES = [
  "Food & Drinks",
  "Home & Utilities",
  "Transport",
  "Entertainment",
  "Other"
];

export function roundToCents(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(value, currency = "EUR") {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency
  }).format(Number(value) || 0);
}

export function calculateExpenseShares(expense, members) {
  const amount = Number(expense.amount) || 0;
  const participants =
    Array.isArray(expense.participants) && expense.participants.length > 0
      ? expense.participants
      : members;

  const shares = {};
  members.forEach((m) => {
    shares[m] = 0;
  });

  if (amount <= 0 || participants.length === 0) return shares;

  switch (expense.splitType) {
    case "exact": {
      let assigned = 0;
      participants.forEach((member, idx) => {
        if (idx === participants.length - 1) {
          shares[member] = roundToCents(Math.max(0, amount - assigned));
        } else {
          const val = roundToCents(Number(expense.exactShares?.[member]) || 0);
          shares[member] = val;
          assigned = roundToCents(assigned + val);
        }
      });
      return shares;
    }

    case "percent": {
      let assigned = 0;
      participants.forEach((member, idx) => {
        if (idx === participants.length - 1) {
          shares[member] = roundToCents(Math.max(0, amount - assigned));
        } else {
          const pct = Number(expense.percentShares?.[member]) || 0;
          const val = roundToCents((amount * pct) / 100);
          shares[member] = val;
          assigned = roundToCents(assigned + val);
        }
      });
      return shares;
    }

    case "equal":
    default: {
      const baseShare = roundToCents(amount / participants.length);
      let assigned = 0;
      participants.forEach((member, idx) => {
        if (idx === participants.length - 1) {
          shares[member] = roundToCents(amount - assigned);
        } else {
          shares[member] = baseShare;
          assigned = roundToCents(assigned + baseShare);
        }
      });
      return shares;
    }
  }
}

export function getSplitLabel(expense) {
  if (expense.splitType === "exact") return "Custom € split";
  if (expense.splitType === "percent") return "Percentage split";
  const count = expense.participants?.length || 2;
  return count === 1 ? "100% personal" : `Equal split (${count} people)`;
}

export function calculateBalances(state) {
  const { members, expenses, settlements } = state;
  const netBalances = {};
  members.forEach((m) => {
    netBalances[m] = 0;
  });

  let totalOutflow = 0;

  expenses.forEach((expense) => {
    const amount = Number(expense.amount) || 0;
    totalOutflow = roundToCents(totalOutflow + amount);

    if (expense.paidBy && netBalances[expense.paidBy] !== undefined) {
      netBalances[expense.paidBy] = roundToCents(netBalances[expense.paidBy] + amount);
    }

    const shares = calculateExpenseShares(expense, members);
    Object.entries(shares).forEach(([member, share]) => {
      if (netBalances[member] !== undefined) {
        netBalances[member] = roundToCents(netBalances[member] - share);
      }
    });
  });

  settlements.forEach((s) => {
    const amt = roundToCents(Number(s.amount) || 0);
    if (amt <= 0) return;
    if (netBalances[s.from] !== undefined) {
      netBalances[s.from] = roundToCents(netBalances[s.from] + amt);
    }
    if (netBalances[s.to] !== undefined) {
      netBalances[s.to] = roundToCents(netBalances[s.to] - amt);
    }
  });

  return {
    totalOutflow,
    youBalance: netBalances["You"] ?? 0,
    netBalances
  };
}

export function calculateSuggestedSettlements(netBalances) {
  const debtors = [];
  const creditors = [];

  Object.entries(netBalances).forEach(([member, rawBalance]) => {
    const balance = roundToCents(rawBalance);
    if (balance < -0.009) {
      debtors.push({ member, amount: roundToCents(Math.abs(balance)) });
    } else if (balance > 0.009) {
      creditors.push({ member, amount: balance });
    }
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const suggestions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transfer = roundToCents(Math.min(debtor.amount, creditor.amount));

    if (transfer > 0) {
      suggestions.push({
        from: debtor.member,
        to: creditor.member,
        amount: transfer
      });
    }

    debtor.amount = roundToCents(debtor.amount - transfer);
    creditor.amount = roundToCents(creditor.amount - transfer);

    if (debtor.amount <= 0.009) i += 1;
    if (creditor.amount <= 0.009) j += 1;
  }

  return suggestions;
}

export function calculateCategorySpending(expenses, monthKey) {
  const totals = {};
  CATEGORIES.forEach((cat) => {
    totals[cat] = 0;
  });

  let grandTotal = 0;

  expenses.forEach((exp) => {
    const expMonth = String(exp.date || "").slice(0, 7);
    if (monthKey && expMonth !== monthKey) return;

    const amt = roundToCents(Number(exp.amount) || 0);
    const cat = CATEGORIES.includes(exp.category) ? exp.category : "Other";
    totals[cat] = roundToCents(totals[cat] + amt);
    grandTotal = roundToCents(grandTotal + amt);
  });

  return { totals, grandTotal };
}