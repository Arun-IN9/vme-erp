import { supabase } from "@/integrations/supabase/client";
import { throwIfSaveFailed } from "@/lib/db-errors";

export type PostProductionCategory = "Transportation" | "Erection" | "Machinery" | "Other";

export interface PostProductionExpense {
  id: string;
  project_id: string;
  category: PostProductionCategory;
  label?: string | null;
  amount: number;
  remarks?: string | null;
  entered_by?: string | null;
  entered_at?: string;
  updated_at?: string;
}

export const POST_PRODUCTION_CATEGORIES: PostProductionCategory[] = [
  "Transportation",
  "Erection",
  "Machinery",
  "Other",
];

export function createDefaultExpenses(projectId: string): PostProductionExpense[] {
  return [
    {
      id: `default-trans-${Date.now()}-1`,
      project_id: projectId,
      category: "Transportation",
      label: "",
      amount: 0,
      remarks: "",
      entered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: `default-erect-${Date.now()}-2`,
      project_id: projectId,
      category: "Erection",
      label: "",
      amount: 0,
      remarks: "",
      entered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: `default-mach-${Date.now()}-3`,
      project_id: projectId,
      category: "Machinery",
      label: "",
      amount: 0,
      remarks: "",
      entered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: `default-other-${Date.now()}-4`,
      project_id: projectId,
      category: "Other",
      label: "Site Overheads",
      amount: 0,
      remarks: "",
      entered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export function validateExpense(expense: Partial<PostProductionExpense>): { valid: boolean; error?: string } {
  if (expense.amount === undefined || expense.amount === null || isNaN(expense.amount) || expense.amount < 0) {
    return { valid: false, error: "Amount must be a non-negative number (>= 0)" };
  }
  if (!expense.category || !POST_PRODUCTION_CATEGORIES.includes(expense.category as PostProductionCategory)) {
    return { valid: false, error: "Category must be Transportation, Erection, Machinery, or Other" };
  }
  if (expense.category === "Other" && (!expense.label || !expense.label.trim())) {
    return { valid: false, error: "Label is required when category is 'Other'" };
  }
  return { valid: true };
}

/**
 * Fetch post-production expenses for a project. Throws when they cannot be loaded, so a
 * screen never offers empty rows that would overwrite saved ones.
 */
export async function fetchPostProductionExpenses(projectId: string, projectCode?: string): Promise<PostProductionExpense[]> {
  if (!projectId && !projectCode) return [];

  const { data, error } = await (supabase as any)
    .from("post_production_expenses")
    .select("*")
    .eq("project_id", projectId)
    .order("entered_at", { ascending: true });
  if (error) throw new Error(`Could not load post-production expenses: ${error.message}`);

  // Default 4 rows if none exist
  return data?.length ? data : createDefaultExpenses(projectId);
}

/**
 * Save post-production expenses for a project.
 */
export async function savePostProductionExpenses(
  projectId: string,
  expenses: PostProductionExpense[],
  _projectCode?: string
): Promise<{ success: boolean; data: PostProductionExpense[] }> {
  // Validate all items
  for (let i = 0; i < expenses.length; i++) {
    const v = validateExpense(expenses[i]);
    if (!v.valid) {
      throw new Error(`Row ${i + 1} (${expenses[i].category}): ${v.error}`);
    }
  }

  // Replaces the whole list in one step: either all rows are saved or nothing changes
  const { data, error } = await (supabase as any).rpc("save_post_production_expenses", {
    p_project_id: projectId,
    p_rows: expenses.map(({ category, label, amount, remarks, entered_by, entered_at }) => ({
      category, label, amount, remarks, entered_by, entered_at,
    })),
  });
  throwIfSaveFailed({ error }, "the post-production expenses");

  return { success: true, data: data || [] };
}
