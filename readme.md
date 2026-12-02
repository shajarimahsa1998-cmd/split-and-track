# Split & Track — Smart Expense & Group Split Manager

A modular web application for tracking personal and shared expenses, calculating net group balances, simplifying repayments, and monitoring monthly category budgets. Built with semantic HTML5, modern CSS3 (Grid & Flexbox), and vanilla JavaScript ES modules with `localStorage` persistence.

## Key Features

- **Group Members & Net Balances**: Add participants dynamically and view live net positions (`Gets back`, `Owes`, or `Settled`) as well as your personal balance.
- **Flexible Expense Splitting**: Split expenses **equally**, by **custom euro amounts**, or by **percentage**, with participant selection and client-side validation.
- **Debt Simplification & 1-Click Settlements**: Automatically pairs debtors and creditors to minimize repayment steps and lets you record settlements with one click or via the manual settlement form.
- **Monthly Category Budgets & Breakdown**: Set monthly spending limits (`YYYY-MM`) per category with progress indicators (`80%+` warning and `100%+` over-budget states) alongside a category spending breakdown.
- **Search, Filtering, Sorting & Undo**: Filter activity by category, search by description or member, sort by date or amount, and restore deleted items via an undo banner.
- **Persistent State**: Automatically saves members, expenses, settlements, and budgets in `localStorage`.

## Project Structure

```text
split-and-track/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── calculations.js   # Split math, net balances, debt simplification & category totals
│   ├── storage.js        # localStorage load/save/clear helpers
│   └── app.js            # DOM rendering, validation & event orchestration
└── README.md