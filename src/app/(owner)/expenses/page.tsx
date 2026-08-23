"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput, Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { Receipt, Plus, TrendingDown, Calendar, PieChart, Trash2, Filter } from "lucide-react";

interface ExpenseItem {
  id: string;
  property_id: string;
  property_name?: string;
  recorded_by_name?: string;
  recorded_by_role?: string;
  category: string;
  amount_paise: number;
  spent_on: string;
  description: string | null;
  created_at: string;
}

const CATEGORIES = [
  "Maintenance",
  "Utility (Water, Electricity, WiFi)",
  "Salary & Wages",
  "Rent & Lease",
  "Taxes & License",
  "Food & Groceries",
  "Other Operational",
];

const CATEGORY_COLORS: Record<string, string> = {
  "Maintenance": "bg-blue-50 text-blue-700 border-blue-200",
  "Utility (Water, Electricity, WiFi)": "bg-amber-50 text-amber-700 border-amber-200",
  "Salary & Wages": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Rent & Lease": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Taxes & License": "bg-slate-50 text-slate-700 border-slate-200",
  "Food & Groceries": "bg-pink-50 text-pink-700 border-pink-200",
  "Other Operational": "bg-purple-50 text-purple-700 border-purple-200",
};

export default function ExpensesPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();

  const isManager = me?.role === "property_manager";

  // Modals state
  const [addOpen, setAddOpen] = useState(false);

  // Form states
  const [propertyId, setPropertyId] = useState(isManager ? me?.property_id ?? "" : "");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [spentOn, setSpentOn] = useState(() => new Date().toISOString().split("T")[0]);
  const [description, setDescription] = useState("");

  // Filters
  const [filterPropertyId, setFilterPropertyId] = useState(isManager ? me?.property_id ?? "" : "");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterMonth, setFilterMonth] = useState(""); // YYYY-MM

  // Fetch properties
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  // Fetch expenses
  const { data: expenses, isLoading, refetch: refetchExpenses } = useQuery({
    queryKey: ["expenses", filterPropertyId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterPropertyId) params.append("property_id", filterPropertyId);
      return api<ExpenseItem[]>(`/expenses?${params.toString()}`);
    },
  });

  // Create Expense mutation
  const createExpenseMut = useMutation({
    mutationFn: (body: any) =>
      api(`/expenses`, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      refetchExpenses();
      push("Expense recorded successfully!");
      setAddOpen(false);
      // Reset form (except property for manager)
      setCategory("");
      setAmount("");
      setSpentOn(new Date().toISOString().split("T")[0]);
      setDescription("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Delete Expense mutation
  const deleteExpenseMut = useMutation({
    mutationFn: (id: string) =>
      api(`/expenses/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      refetchExpenses();
      push("Expense deleted successfully.");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Client-side filtering on category and month
  const filteredExpenses = useMemo(() => {
    if (!expenses) return [];
    return expenses.filter((e) => {
      if (filterCategory && e.category !== filterCategory) return false;
      if (filterMonth && !e.spent_on.startsWith(filterMonth)) return false;
      return true;
    });
  }, [expenses, filterCategory, filterMonth]);

  // Calculations for overview stats
  const totalAmount = useMemo(() => {
    return filteredExpenses.reduce((acc, curr) => acc + curr.amount_paise, 0);
  }, [filteredExpenses]);

  const currentMonthAmount = useMemo(() => {
    const curMonthStr = new Date().toISOString().substring(0, 7); // "YYYY-MM"
    return filteredExpenses
      .filter((e) => e.spent_on.startsWith(curMonthStr))
      .reduce((acc, curr) => acc + curr.amount_paise, 0);
  }, [filteredExpenses]);

  const categoryBreakdown = useMemo(() => {
    const breakdown: Record<string, number> = {};
    CATEGORIES.forEach((c) => {
      breakdown[c] = 0;
    });

    filteredExpenses.forEach((e) => {
      const cat = CATEGORIES.includes(e.category) ? e.category : "Other Operational";
      breakdown[cat] = (breakdown[cat] || 0) + e.amount_paise;
    });

    return Object.entries(breakdown)
      .map(([cat, val]) => ({
        category: cat,
        amount_paise: val,
        percentage: totalAmount > 0 ? Math.round((val / totalAmount) * 100) : 0,
      }))
      .sort((a, b) => b.amount_paise - a.amount_paise);
  }, [filteredExpenses, totalAmount]);

  const activePropertyName = useMemo(() => {
    if (isManager && me?.property_id) {
      return properties?.find((p) => p.id === me.property_id)?.name ?? "Assigned Property";
    }
    return "";
  }, [isManager, me, properties]);

  if (isLoading) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink">Expense Tracker</h1>
          <p className="text-sm text-ink-2">
            Record and monitor operational expenses {isManager ? `for ${activePropertyName}` : "across properties"}.
          </p>
        </div>
        <div>
          <Button onClick={() => setAddOpen(true)} className="gap-1.5 shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Record Expense</span>
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5">
          <span className="text-xs font-bold text-ink-3 uppercase tracking-wider">Total Expenses (Filtered)</span>
          <div className="text-3xl font-black text-ink mt-2 font-mono">{formatMoney(totalAmount)}</div>
        </Card>
        <Card className="p-5">
          <span className="text-xs font-bold text-ink-3 uppercase tracking-wider">This Calendar Month</span>
          <div className="text-3xl font-black text-ink mt-2 font-mono">{formatMoney(currentMonthAmount)}</div>
        </Card>
        <Card className="p-5">
          <span className="text-xs font-bold text-ink-3 uppercase tracking-wider">Top Spending Category</span>
          <div className="text-lg font-bold text-ink mt-2 truncate">
            {categoryBreakdown[0]?.amount_paise > 0
              ? `${categoryBreakdown[0].category} (${formatMoney(categoryBreakdown[0].amount_paise)})`
              : "No expenses recorded"}
          </div>
        </Card>
      </div>

      {/* Main Grid: Filters & Categories + Expenses List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Side: Filters & Category Breakdown */}
        <div className="space-y-6 lg:col-span-1">
          {/* Filters Card */}
          <Card className="p-4 space-y-4">
            <h2 className="text-sm font-bold text-ink border-b border-line pb-1.5">Filters</h2>

            {!isManager && (
              <Field label="Property">
                <Select value={filterPropertyId} onChange={(e) => setFilterPropertyId(e.target.value)}>
                  <option value="">All Properties</option>
                  {properties?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <Field label="Category">
              <Select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                <option value="">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Month">
              <TextInput type="month" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} />
            </Field>

            {(filterPropertyId !== (isManager ? me?.property_id ?? "" : "") || filterCategory !== "" || filterMonth !== "") && (
              <button
                type="button"
                onClick={() => {
                  setFilterPropertyId(isManager ? me?.property_id ?? "" : "");
                  setFilterCategory("");
                  setFilterMonth("");
                }}
                className="text-xs font-bold text-accent hover:underline cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </Card>

          {/* Category Breakdown Card */}
          <Card className="p-4 space-y-3">
            <h2 className="text-sm font-bold text-ink border-b border-line pb-1.5">Category Breakdown</h2>
            <div className="space-y-3 pt-1">
              {categoryBreakdown.filter((c) => c.amount_paise > 0).length === 0 ? (
                <p className="text-xs text-ink-3">No expenses recorded for breakdown.</p>
              ) : (
                categoryBreakdown
                  .filter((c) => c.amount_paise > 0)
                  .map((c) => (
                    <div key={c.category} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-ink-2">
                        <span className="truncate pr-2">{c.category}</span>
                        <span className="font-mono text-ink shrink-0">{formatMoney(c.amount_paise)} ({c.percentage}%)</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-accent h-full rounded-full transition-all duration-300"
                          style={{ width: `${c.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))
              )}
            </div>
          </Card>
        </div>

        {/* Right Side: Expenses Ledger */}
        <div className="lg:col-span-2">
          <Card className="p-0 overflow-hidden border border-line">
            <div className="border-b border-line px-5 py-4 bg-slate-50/50">
              <h2 className="text-sm font-bold text-ink">Expense Ledger</h2>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon="💸"
                  title="No expenses recorded"
                  hint="Log maintenance bills, staff salary, wifi utility costs or other operational expenditures here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-slate-50/40 text-xs font-bold text-slate-500 uppercase tracking-wider">
                      <th className="p-4 font-semibold">Date</th>
                      {!isManager && <th className="p-4 font-semibold">Property</th>}
                      <th className="p-4 font-semibold">Category</th>
                      <th className="p-4 font-semibold">Description</th>
                      <th className="p-4 font-semibold">Added By</th>
                      <th className="p-4 font-semibold text-right">Amount</th>
                      <th className="p-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredExpenses.map((e) => {
                      const propName = properties?.find((p) => p.id === e.property_id)?.name ?? "—";
                      const catColor = CATEGORY_COLORS[e.category] || "bg-slate-50 text-slate-700 border-slate-200";

                      return (
                        <tr key={e.id} className="hover:bg-bg/20 transition-colors">
                          <td className="p-4 font-semibold text-ink whitespace-nowrap">
                            {new Date(e.spent_on).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                          {!isManager && (
                            <td className="p-4 text-ink-2 font-medium max-w-[120px] truncate">{propName}</td>
                          )}
                          <td className="p-4 whitespace-nowrap">
                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${catColor}`}>
                              {e.category}
                            </span>
                          </td>
                          <td className="p-4 text-ink-2 max-w-[180px] break-words">
                            {e.description || <span className="text-ink-3 font-normal">—</span>}
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-accent-soft text-accent-deep text-[10px] font-black flex items-center justify-center shrink-0">
                                {(e.recorded_by_name || "O").charAt(0).toUpperCase()}
                              </div>
                              <span className="font-bold text-xs text-ink">
                                {e.recorded_by_name || "Nayan Agrawal"}
                              </span>
                            </div>
                          </td>
                          <td className="p-4 text-right font-bold font-mono text-ink">
                            {formatMoney(e.amount_paise)}
                          </td>
                          <td className="p-4 text-right">
                            <Button
                              variant="secondary"
                              className="px-2 py-1 text-[10px] h-7 min-h-0 border-crit-text/45 text-crit-text hover:bg-crit-bg/25"
                              onClick={() => {
                                if (confirm("Are you sure you want to delete this expense? This action is permanent.")) {
                                  deleteExpenseMut.mutate(e.id);
                                }
                              }}
                              loading={deleteExpenseMut.isPending}
                            >
                              Delete
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Record Expense Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Record Operational Expense">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!propertyId || !category || !amount || !spentOn) return;
            createExpenseMut.mutate({
              property_id: propertyId,
              category,
              amount_paise: Math.round(parseFloat(amount) * 100),
              spent_on: spentOn,
              description: description || undefined,
            });
          }}
          className="space-y-4"
        >
          {!isManager ? (
            <Field label="Property">
              <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} required>
                <option value="">-- Choose Property --</option>
                {properties?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <div className="p-3 border border-line rounded-lg bg-bg/25 text-xs">
              <span className="text-ink-3">Recording expense for: </span>
              <strong className="text-ink">{activePropertyName}</strong>
            </div>
          )}

          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)} required>
              <option value="">-- Choose Category --</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Amount (₹)">
              <TextInput
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 1500"
                required
              />
            </Field>

            <Field label="Date Spent">
              <TextInput type="date" value={spentOn} onChange={(e) => setSpentOn(e.target.value)} required />
            </Field>
          </div>

          <Field label="Description / Details">
            <TextInput
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Wifi router repair, plumber salary, paint job, etc."
            />
          </Field>

          <div className="flex justify-end gap-2 pt-4 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createExpenseMut.isPending} disabled={!propertyId || !category || !amount}>
              Record Expense
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
