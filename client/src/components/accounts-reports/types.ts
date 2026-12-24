export interface ReportTransaction {
  id: string;
  docNumber: string;
  docType: "Purchase Invoice" | "Purchase Order" | "Debit Note" | "Credit Note" | "Sales Invoice" | "RA Bill" | "Payment Voucher" | "Receipt Voucher";
  date: string;
  partyName: string;
  partyType: "Vendor" | "Customer" | "Subcontractor" | "Internal";
  projectName?: string;
  costCentreName?: string;
  category?: string;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  status: string;
  paymentStatus?: "Paid" | "Partially Paid" | "Unpaid" | "Overdue";
  daysOverdue?: number;
  agingBucket?: "0-30 Days" | "31-60 Days" | "61-90 Days" | ">90 Days";
  paymentDays?: number;
}

export interface ComparisonMetrics {
  currentTotal: number;
  previousTotal: number;
  changeAmount: number;
  changePercent: number;
  isPositive: boolean;
}

export interface ActiveFilter {
  type: "month" | "party" | "category" | "status" | "bucket";
  label: string;
  value: string;
}

export interface DrillDownData {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  records: ReportTransaction[];
}
