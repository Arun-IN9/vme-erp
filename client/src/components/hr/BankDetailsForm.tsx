import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface BankDetailsData {
  pan_number: string;
  uan_number: string;
  epf_number: string;
  esi_number: string;
  aadhar_number?: string;
  bank_name: string;
  account_number: string;
  branch: string;
  ifsc_code: string;
}

interface BankDetailsFormProps {
  data: BankDetailsData;
  onChange: (data: BankDetailsData) => void;
}

export function BankDetailsForm({ data, onChange }: BankDetailsFormProps) {
  const handleChange = (field: keyof BankDetailsData, value: string) => {
    onChange({ ...data, [field]: value });
  };

  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="space-y-1.5">
        <Label className="text-xs">PAN Number</Label>
        <Input 
          value={data.pan_number || ""} 
          onChange={(e) => handleChange("pan_number", e.target.value)} 
          placeholder="Enter PAN"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">UAN Number</Label>
        <Input 
          value={data.uan_number || ""} 
          onChange={(e) => handleChange("uan_number", e.target.value)} 
          placeholder="Enter UAN"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">EPF Account Number</Label>
        <Input 
          value={data.epf_number || ""} 
          onChange={(e) => handleChange("epf_number", e.target.value)} 
          placeholder="Enter EPF No"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">ESI Number</Label>
        <Input 
          value={data.esi_number || ""} 
          onChange={(e) => handleChange("esi_number", e.target.value)} 
          placeholder="Enter ESI No"
          className="h-9"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Bank Name</Label>
        <Input 
          value={data.bank_name || ""} 
          onChange={(e) => handleChange("bank_name", e.target.value)} 
          placeholder="Enter Bank Name"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Account Number</Label>
        <Input 
          value={data.account_number || ""} 
          onChange={(e) => handleChange("account_number", e.target.value)} 
          placeholder="Enter Account No"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">IFSC Code</Label>
        <Input 
          value={data.ifsc_code || ""} 
          onChange={(e) => handleChange("ifsc_code", e.target.value)} 
          placeholder="Enter IFSC"
          className="h-9"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Branch Name</Label>
        <Input 
          value={data.branch || ""} 
          onChange={(e) => handleChange("branch", e.target.value)} 
          placeholder="Enter Branch Name"
          className="h-9"
        />
      </div>
    </div>
  );
}
