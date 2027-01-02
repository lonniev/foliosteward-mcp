import { useEffect, useState } from "react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { CardActions } from "./CardActions.tsx";
import { BudgetSummaryTable } from "./BudgetSummaryTable.tsx";
import {
  budgetSummary,
  deleteBudget,
  deleteExpense,
  listBudgets,
  listExpenses,
  saveBudget,
  saveExpense,
  type BudgetSummary,
  type LiveBudget,
  type LiveExpense,
} from "../lib/mcp.ts";
import { usdExact } from "../lib/money.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";
import { TableShell, tourTarget } from "@tollbooth-dpyc/web/react";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { ActionButton } from "./ActionButton.tsx";
import { DeleteDialog } from "./DeleteDialog.tsx";

const CATEGORIES = [
  "grounds_landscaping",
  "preventive_maintenance",
  "household_operations",
  "insurance_taxes",
  "capital_projects",
  "utilities",
] as const;

function budgetName(row: { name?: string; category: string }): string {
  return row.name || row.category.replaceAll("_", " ");
}

export function BudgetsPanel({
  officeId,
  canWrite,
  hideHeading = false,
}: {
  officeId: string;
  canWrite: boolean;
  hideHeading?: boolean;
}) {
  const yearNow = new Date().getFullYear();
  const [year, setYear] = useState(yearNow);
  const [addingBudget, setAddingBudget] = useState(false);
  const [addingExpense, setAddingExpense] = useState(false);
  const [fault, setFault] = useState("");
  const [deleting, setDeleting] = useState<{ noun: string; name: string; run: () => Promise<unknown> } | null>(null);
  const [budgetDraft, setBudgetDraft] = useState({ category: "household_operations", name: "", budgeted_usd: "", notes: "" });
  const [expenseDraft, setExpenseDraft] = useState({
    description: "",
    amount_usd: "",
    category: "household_operations",
    vendor: "",
    status: "planned",
    due_date: "",
    budget_id: "",
  });

  const load = useFolioLoad(Boolean(officeId) && officeId !== "all", `budgets:${officeId}:${year}`, async () => {
    const [summary, budgets, expenses] = await Promise.all([
      budgetSummary(officeId, { fiscal_year: year }),
      listBudgets(officeId, { fiscal_year: year }),
      listExpenses(officeId, { fiscal_year: year }),
    ]);
    return { summary, budgets: budgets.rows, expenses: expenses.rows, budgetTotal: budgets.total };
  });

  useEffect(() => {
    if (load.data) rememberSectionCount("budgets", load.data.budgetTotal);
  }, [load.data]);

  async function saveBudgetDraft() {
    setFault("");
    try {
      await saveBudget({
        office_id: officeId,
        fiscal_year: year,
        category: budgetDraft.category,
        name: budgetDraft.name,
        budgeted_usd: Number(budgetDraft.budgeted_usd),
        notes: budgetDraft.notes,
      });
      setAddingBudget(false);
      load.retry();
    } catch {
      setFault("The budget could not be saved.");
    }
  }

  async function saveExpenseDraft() {
    setFault("");
    try {
      await saveExpense({
        office_id: officeId,
        fiscal_year: year,
        description: expenseDraft.description,
        amount_usd: Number(expenseDraft.amount_usd),
        category: expenseDraft.category,
        vendor: expenseDraft.vendor,
        status: expenseDraft.status,
        due_date: expenseDraft.due_date,
        budget_id: expenseDraft.budget_id,
      });
      setAddingExpense(false);
      load.retry();
    } catch {
      setFault("The expense could not be saved.");
    }
  }

  useFolioTour("budgets", Boolean(officeId) && officeId !== "all" && !addingBudget && !addingExpense);

  if (!officeId || officeId === "all") {
    return (
      <section className="card" style={{ padding: "0.9rem" }} aria-label="Budgets">
        {hideHeading ? null : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>Budgets</h2>}
        <EmptyState scene="manor" title="Choose one family office to open budgets." />
      </section>
    );
  }

  const summary: BudgetSummary | undefined = load.data?.summary;
  const budgets: LiveBudget[] = load.data?.budgets ?? [];
  const expenses: LiveExpense[] = load.data?.expenses ?? [];

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="Budgets">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        {hideHeading ? <span /> : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>Budgets</h2>}
        {canWrite ? (
          <CardActions>
            <ActionButton action="add" onClick={() => { setAddingExpense(true); setFault(""); }}>Add expense</ActionButton>
            <ActionButton action="add" accent {...tourTarget("budgets.add")} onClick={() => { setAddingBudget(true); setFault(""); }}>Add budget</ActionButton>
          </CardActions>
        ) : null}
      </div>
      <label className="year-field" {...tourTarget("budgets.year")}>
        Year
        <input className="num" type="number" min={2000} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} />
      </label>
      {load.loading || load.fetching ? <FolioGhost lens="steward" /> : null}
      {addingBudget ? (
        <div className="form-card" aria-label="Add budget">
          <div className="form-grid">
            <label>
              Category
              <select className="field" value={budgetDraft.category} onChange={(e) => setBudgetDraft({ ...budgetDraft, category: e.target.value })}>
                {CATEGORIES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
              </select>
            </label>
            <label>
              Name
              <input className="field" value={budgetDraft.name} onChange={(e) => setBudgetDraft({ ...budgetDraft, name: e.target.value })} />
            </label>
            <label>
              Budgeted
              <input className="field num" inputMode="decimal" value={budgetDraft.budgeted_usd} onChange={(e) => setBudgetDraft({ ...budgetDraft, budgeted_usd: e.target.value })} />
            </label>
          </div>
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <ActionButton action="save" accent onClick={() => void saveBudgetDraft()}>Save</ActionButton>
            <ActionButton action="close" onClick={() => { setAddingBudget(false); setFault(""); }}>Cancel</ActionButton>
          </div>
        </div>
      ) : null}
      {addingExpense ? (
        <div className="form-card" aria-label="Add expense">
          <div className="form-grid">
            <label className="form-span">
              Description
              <input className="field" value={expenseDraft.description} onChange={(e) => setExpenseDraft({ ...expenseDraft, description: e.target.value })} />
            </label>
            <label>
              Amount
              <input className="field num" inputMode="decimal" value={expenseDraft.amount_usd} onChange={(e) => setExpenseDraft({ ...expenseDraft, amount_usd: e.target.value })} />
            </label>
            <label>
              Category
              <select className="field" value={expenseDraft.category} onChange={(e) => setExpenseDraft({ ...expenseDraft, category: e.target.value })}>
                {CATEGORIES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
              </select>
            </label>
            <label>
              Vendor
              <input className="field" value={expenseDraft.vendor} onChange={(e) => setExpenseDraft({ ...expenseDraft, vendor: e.target.value })} />
            </label>
            <label>
              Status
              <select className="field" value={expenseDraft.status} onChange={(e) => setExpenseDraft({ ...expenseDraft, status: e.target.value })}>
                <option value="planned">Planned</option>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
              </select>
            </label>
            <label>
              Due
              <input className="field" type="date" value={expenseDraft.due_date} onChange={(e) => setExpenseDraft({ ...expenseDraft, due_date: e.target.value })} />
            </label>
            <label>
              Budget
              <select className="field" value={expenseDraft.budget_id} onChange={(e) => setExpenseDraft({ ...expenseDraft, budget_id: e.target.value })}>
                <option value="">None</option>
                {budgets.map((row) => (
                  <option key={row.id} value={row.id}>{row.name || row.category.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <ActionButton action="save" accent onClick={() => void saveExpenseDraft()}>Save</ActionButton>
            <ActionButton action="close" onClick={() => { setAddingExpense(false); setFault(""); }}>Cancel</ActionButton>
          </div>
        </div>
      ) : null}
      {fault ? <p className="muted" role="alert">{fault}</p> : null}
      {load.failed ? <FolioGhost lens="steward" banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} /> : null}
      {!load.failed && summary && summary.rows.length === 0 && expenses.length === 0 && load.data ? (
        <EmptyState scene="manor" title="No budgets on this folio yet." />
      ) : null}
      {!load.failed && summary && summary.rows.length ? <BudgetSummaryTable summary={summary} /> : null}
      {!load.failed && expenses.length ? (
        <div style={{ marginTop: "0.7rem" }}>
          <TableShell classNames={TABLE_SHELL_COMPACT}>
            <thead>
              <tr>
                <th>Expense</th>
                <th>Vendor</th>
                <th>Status</th>
                <th className="num">Amount</th>
                {canWrite ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {expenses.map((row) => (
                <tr key={row.id}>
                  <td>{row.description}</td>
                  <td>{row.vendor || "—"}</td>
                  <td>{row.status}</td>
                  <td className="num">{usdExact(row.amount_usd)}</td>
                  {canWrite ? (
                    <td>
                      <CardActions>
                        <ActionButton action="delete" label="Delete" aria-label={`Delete ${row.description}`} onClick={() => setDeleting({ noun: "expense", name: row.description, run: () => deleteExpense(row.id) })} />
                      </CardActions>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableShell>
        </div>
      ) : null}
      {!load.failed && expenses.length ? (
        <div className="stack" style={{ marginTop: "0.7rem" }}>
          {expenses.map((row) => (
            <article key={`${row.id}-files`} className="form-card" aria-label={row.description}>
              <strong>{row.description}</strong>
              <AttachmentsPanel
                officeId={officeId}
                subjectRef={folioRecordRef(officeId, "expense", row.id)}
                kind="expense"
                name={row.description}
                year={row.fiscal_year}
                canWrite={canWrite}
              />
            </article>
          ))}
        </div>
      ) : null}
      {canWrite && budgets.length ? (
        <div className="card-actions" style={{ marginTop: "0.7rem" }}>
          {budgets.map((row) => (
            <ActionButton action="delete" key={row.id} onClick={() => setDeleting({ noun: "budget", name: budgetName(row), run: () => deleteBudget(row.id) })}>
              Delete {budgetName(row)}
            </ActionButton>
          ))}
        </div>
      ) : null}
      {deleting ? (
        <DeleteDialog
          noun={deleting.noun}
          name={deleting.name}
          onDelete={async () => { await deleting.run(); load.retry(); }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </section>
  );
}
