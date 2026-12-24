import React, { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export interface SalaryDetailsData {
  id?: number;
  created_at?: string;
  effective_from?: string;
  fixed_salary: number;
  basic_salary: number;
  hra: number;
  medical_allowance: number;
  travel_allowance: number;
  special_allowance: number;
  epf_deduction: number;
  esi_deduction: number;
  professional_tax: number;
  advance_deduction: number;
  loan_amount?: number;
  loan_freeze?: boolean;
  final_salary: number;
}

interface SalaryDetailsFormProps {
  data: SalaryDetailsData;
  onChange: (data: SalaryDetailsData) => void;
  history?: any[];
  onIncrement?: () => void;
  isIncrementing?: boolean;
  onEdit?: () => void;
  isEditing?: boolean;
}

export function SalaryDetailsForm({ data, onChange, history = [], onIncrement, isIncrementing, onEdit, isEditing = true }: SalaryDetailsFormProps) {
  
  // Calculate automated fields whenever dependencies change
  useEffect(() => {
    const fixed = Number(data.fixed_salary) || 0;
    const medical = Number(data.medical_allowance) || 0;
    const travel = Number(data.travel_allowance) || 0;
    
    const epf = Number(data.epf_deduction) || 0;
    const esi = Number(data.esi_deduction) || 0;
    const pt = Number(data.professional_tax) || 0;
    const advance = Number(data.advance_deduction) || 0;

    const basic = parseFloat((fixed * 0.60).toFixed(2));
    const hra = parseFloat((basic * 0.40).toFixed(2));
    
    let special = parseFloat((fixed - (basic + hra + medical + travel)).toFixed(2));
    if (special < 0) special = 0; // Prevent negative special allowance

    const final = parseFloat((fixed - (epf + esi + pt + advance)).toFixed(2));

    // Only trigger onChange if calculated values are different to prevent infinite loops
    if (
      basic !== data.basic_salary ||
      hra !== data.hra ||
      special !== data.special_allowance ||
      final !== data.final_salary
    ) {
      onChange({
        ...data,
        basic_salary: basic,
        hra,
        special_allowance: special,
        final_salary: final,
      });
    }
  }, [
    data.fixed_salary,
    data.medical_allowance,
    data.travel_allowance,
    data.epf_deduction,
    data.esi_deduction,
    data.professional_tax,
    data.advance_deduction,
    data.basic_salary,
    data.hra,
    data.special_allowance,
    data.final_salary,
    onChange,
    data
  ]);

  const handleChange = (field: keyof SalaryDetailsData, value: string) => {
    const numValue = value === "" ? 0 : parseFloat(value);
    onChange({ ...data, [field]: numValue });
  };

  const getInputVal = (val: number) => val === 0 ? "" : val;

  return (
    <div className="space-y-6">
      {/* Dates Section */}
      <div className="grid grid-cols-2 gap-4 border-b pb-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-muted-foreground">Current Date</Label>
          <Input 
            type="text" 
            value={new Date().toLocaleDateString()} 
            disabled 
            className="h-9 bg-muted"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-primary">Effective From Date</Label>
          <Input 
            type="date" 
            value={data.effective_from || ""} 
            onChange={(e) => onChange({ ...data, effective_from: e.target.value })}
            disabled={!isEditing && !isIncrementing}
            className="h-9"
          />
        </div>
      </div>

      {/* Earnings Section */}
      <div className="flex items-center justify-between border-b pb-2 mb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold">Earnings</h3>
          {!isIncrementing && (
             <Badge variant="outline" className="bg-green-500/10 text-green-600 border-green-500/30 py-0 text-[10px]">Active</Badge>
          )}
        </div>
        <div className="flex gap-2">
          {onEdit && !isEditing && !isIncrementing && (
            <button
              type="button"
              onClick={onEdit}
              className="text-xs bg-secondary text-secondary-foreground px-3 py-1.5 rounded-md font-semibold hover:bg-secondary/80 transition-colors"
            >
              Edit Active Salary
            </button>
          )}
          {onIncrement && !isIncrementing && (
            <button
              type="button"
              onClick={onIncrement}
              className="text-xs bg-primary/10 text-primary px-3 py-1.5 rounded-md font-semibold hover:bg-primary/20 transition-colors"
            >
              + Increment Salary
            </button>
          )}
          {isIncrementing && (
            <span className="text-xs bg-amber-500/10 text-amber-600 px-3 py-1.5 rounded-md font-semibold animate-pulse">
              Incrementing Salary (Save to apply)
            </span>
          )}
          {isEditing && !isIncrementing && (
            <span className="text-xs bg-blue-500/10 text-blue-600 px-3 py-1.5 rounded-md font-semibold animate-pulse">
              Editing Active Salary
            </span>
          )}
        </div>
      </div>
      <div>
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-primary">Fixed Salary</Label>
            <Input 
              type="number" 
              value={getInputVal(data.fixed_salary)} 
              onChange={(e) => handleChange("fixed_salary", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9 font-bold"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Basic Salary (60%)</Label>
            <Input 
              type="number" 
              value={data.basic_salary || 0} 
              disabled 
              className="h-9 bg-muted"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">HRA (40% of Basic)</Label>
            <Input 
              type="number" 
              value={data.hra || 0} 
              disabled 
              className="h-9 bg-muted"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Medical Allowance</Label>
            <Input 
              type="number" 
              value={getInputVal(data.medical_allowance)} 
              onChange={(e) => handleChange("medical_allowance", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Travel Allowance</Label>
            <Input 
              type="number" 
              value={getInputVal(data.travel_allowance)} 
              onChange={(e) => handleChange("travel_allowance", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Special Allowance (Balance)</Label>
            <Input 
              type="number" 
              value={data.special_allowance || 0} 
              disabled 
              className="h-9 bg-muted"
            />
          </div>
        </div>
      </div>

      {/* Deductions Section */}
      <div>
        <h3 className="text-sm font-bold border-b pb-2 mb-3 text-red-600 dark:text-red-400">Deductions</h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs">EPF Deduction</Label>
            <Input 
              type="number" 
              value={getInputVal(data.epf_deduction)} 
              onChange={(e) => handleChange("epf_deduction", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">ESI Deduction</Label>
            <Input 
              type="number" 
              value={getInputVal(data.esi_deduction)} 
              onChange={(e) => handleChange("esi_deduction", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Professional Tax</Label>
            <Input 
              type="number" 
              value={getInputVal(data.professional_tax)} 
              onChange={(e) => handleChange("professional_tax", e.target.value)}
              disabled={!isEditing && !isIncrementing}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Advance (Loan Deduction)</Label>
            <Input 
              type="number" 
              value={getInputVal(data.advance_deduction)} 
              disabled
              className="h-9 bg-muted/50"
            />
          </div>

        </div>

      </div>

      {/* Final Salary */}
      <div className="pt-4 border-t">
        <div className="flex items-center justify-end gap-4">
          <span className="text-sm font-bold uppercase tracking-wider">Final Net Salary:</span>
          <span className="text-2xl font-black text-green-600 dark:text-green-400">
            ₹{data.final_salary.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* History Table */}
      {history.length > 0 && (
        <div className="mt-8 pt-6 border-t border-dashed">
          <h3 className="text-sm font-bold mb-3">Salary History</h3>
          <div className="border border-border rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-3 py-2.5">Date Changed</th>
                  <th className="px-3 py-2.5">Effective From</th>
                  <th className="px-3 py-2.5 text-right">Fixed Salary</th>
                  <th className="px-3 py-2.5 text-right">Gross Earnings</th>
                  <th className="px-3 py-2.5 text-right">Deductions</th>
                  <th className="px-3 py-2.5 text-right">Net Salary</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 font-mono">
                {history.map((h, i) => {
                  const fixed = Number(h.fixed_salary) || 0;
                  const earn = fixed;
                  const ded = (Number(h.epf_deduction) || 0) + (Number(h.esi_deduction) || 0) + (Number(h.professional_tax) || 0) + (Number(h.advance_deduction) || 0);
                  return (
                    <tr key={h.id || i} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5 font-sans">
                        {h.created_at ? new Date(h.created_at).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-sans font-medium">
                        {h.effective_from ? new Date(h.effective_from).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right text-foreground font-semibold">₹{fixed.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">₹{earn.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right text-red-500">₹{ded.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right text-green-600 font-bold">₹{Number(h.final_salary).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-center font-sans">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${h.is_active ? 'bg-green-500/10 text-green-600' : 'bg-muted text-muted-foreground'}`}>
                          {h.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
