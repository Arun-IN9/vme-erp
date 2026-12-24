export interface LaborCategory {
  id: string;
  designation: string;
  perDaySalary: number;
  perHourSalary: number;
  label: string; // e.g. "Welder - 1000"
}

export const LABOUR_CATEGORIES: LaborCategory[] = [
  // Helper
  { id: "cat_helper_700", designation: "Helper", perDaySalary: 700, perHourSalary: 88, label: "Helper - 700" },
  { id: "cat_helper_750", designation: "Helper", perDaySalary: 750, perHourSalary: 94, label: "Helper - 750" },
  { id: "cat_helper_800", designation: "Helper", perDaySalary: 800, perHourSalary: 100, label: "Helper - 800" },
  { id: "cat_helper_825", designation: "Helper", perDaySalary: 825, perHourSalary: 103, label: "Helper - 825" },
  { id: "cat_helper_850", designation: "Helper", perDaySalary: 850, perHourSalary: 106, label: "Helper - 850" },
  { id: "cat_helper_900", designation: "Helper", perDaySalary: 900, perHourSalary: 113, label: "Helper - 900" },
  { id: "cat_helper_1000", designation: "Helper", perDaySalary: 1000, perHourSalary: 125, label: "Helper - 1000" },

  // Mason
  { id: "cat_mason_700", designation: "Mason", perDaySalary: 700, perHourSalary: 88, label: "Mason - 700" },
  { id: "cat_mason_750", designation: "Mason", perDaySalary: 750, perHourSalary: 94, label: "Mason - 750" },
  { id: "cat_mason_800", designation: "Mason", perDaySalary: 800, perHourSalary: 100, label: "Mason - 800" },
  { id: "cat_mason_900", designation: "Mason", perDaySalary: 900, perHourSalary: 113, label: "Mason - 900" },
  { id: "cat_mason_950", designation: "Mason", perDaySalary: 950, perHourSalary: 119, label: "Mason - 950" },
  { id: "cat_mason_1000", designation: "Mason", perDaySalary: 1000, perHourSalary: 125, label: "Mason - 1000" },
  { id: "cat_mason_1050", designation: "Mason", perDaySalary: 1050, perHourSalary: 131, label: "Mason - 1050" },
  { id: "cat_mason_1100", designation: "Mason", perDaySalary: 1100, perHourSalary: 138, label: "Mason - 1100" },

  // Fitter
  { id: "cat_fitter_950", designation: "Fitter", perDaySalary: 950, perHourSalary: 119, label: "Fitter - 950" },
  { id: "cat_fitter_1000", designation: "Fitter", perDaySalary: 1000, perHourSalary: 125, label: "Fitter - 1000" },

  // Erector
  { id: "cat_erector_800", designation: "Erector", perDaySalary: 800, perHourSalary: 100, label: "Erector - 800" },
  { id: "cat_erector_850", designation: "Erector", perDaySalary: 850, perHourSalary: 106, label: "Erector - 850" },
  { id: "cat_erector_1000", designation: "Erector", perDaySalary: 1000, perHourSalary: 125, label: "Erector - 1000" },
  { id: "cat_erector_1200", designation: "Erector", perDaySalary: 1200, perHourSalary: 150, label: "Erector - 1200" },

  // Shifting
  { id: "cat_shifting_950", designation: "Shifting", perDaySalary: 950, perHourSalary: 119, label: "Shifting - 950" },
  { id: "cat_shifting_1100", designation: "Shifting", perDaySalary: 1100, perHourSalary: 138, label: "Shifting - 1100" },

  // Carpenter
  { id: "cat_carpenter_900", designation: "Carpenter", perDaySalary: 900, perHourSalary: 113, label: "Carpenter - 900" },
  { id: "cat_carpenter_950", designation: "Carpenter", perDaySalary: 950, perHourSalary: 119, label: "Carpenter - 950" },

  // Welder
  { id: "cat_welder_800", designation: "Welder", perDaySalary: 800, perHourSalary: 100, label: "Welder - 800" },
  { id: "cat_welder_900", designation: "Welder", perDaySalary: 900, perHourSalary: 113, label: "Welder - 900" },
  { id: "cat_welder_950", designation: "Welder", perDaySalary: 950, perHourSalary: 119, label: "Welder - 950" },
  { id: "cat_welder_1000", designation: "Welder", perDaySalary: 1000, perHourSalary: 125, label: "Welder - 1000" },
  { id: "cat_welder_1200", designation: "Welder", perDaySalary: 1200, perHourSalary: 150, label: "Welder - 1200" },

  // Steel Foreman
  { id: "cat_steel_foreman_1000", designation: "Steel Foreman", perDaySalary: 1000, perHourSalary: 125, label: "Steel Foreman - 1000" },

  // Fabricator
  { id: "cat_fabricator_1000", designation: "Fabricator", perDaySalary: 1000, perHourSalary: 125, label: "Fabricator - 1000" },

  // Operator
  { id: "cat_operator_800", designation: "Operator", perDaySalary: 800, perHourSalary: 100, label: "Operator - 800" },
  { id: "cat_operator_850", designation: "Operator", perDaySalary: 850, perHourSalary: 106, label: "Operator - 850" },
  { id: "cat_operator_1000", designation: "Operator", perDaySalary: 1000, perHourSalary: 125, label: "Operator - 1000" },
];

/**
 * Format standard labor type display string: "Designation - Per Day Salary"
 */
export function formatLaborType(designation?: string, perDaySalary?: number | null): string {
  const des = (designation || "Worker").trim();
  const salary = Number(perDaySalary) || 0;
  if (salary > 0) {
    return `${des} - ${salary}`;
  }
  return des;
}

/**
 * Calculate standard per-hour salary from per-day salary (8-hour standard working day)
 */
export function calculatePerHourSalary(perDaySalary: number): number {
  if (!perDaySalary || isNaN(perDaySalary)) return 0;
  return Math.round(perDaySalary / 8);
}

/**
 * Lookup matching labor category by designation and optional per day salary
 */
export function findMatchingLaborCategory(
  designation?: string,
  perDaySalary?: number
): LaborCategory | undefined {
  if (!designation) return undefined;
  const cleanDes = designation.trim().toLowerCase();
  
  if (perDaySalary && perDaySalary > 0) {
    const exact = LABOUR_CATEGORIES.find(
      (c) => c.designation.toLowerCase() === cleanDes && c.perDaySalary === perDaySalary
    );
    if (exact) return exact;
  }

  // Fallback to first matching designation
  return LABOUR_CATEGORIES.find((c) => c.designation.toLowerCase() === cleanDes);
}
