export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      accounts_imprest: {
        Row: {
          amount: number
          amount_in_words: string | null
          attachment_name: string | null
          attachment_url: string | null
          bank_charges: number | null
          cash_voucher_no: string | null
          cheque_clearance_date: string | null
          cheque_date: string | null
          cheque_no: string | null
          cheque_type: string | null
          company_account_no: string | null
          company_bank_id: string | null
          company_bank_name: string | null
          company_branch: string | null
          company_ifsc: string | null
          cost_centre_id: string | null
          cost_centre_name: string | null
          created_at: string | null
          created_by: string | null
          department: string | null
          designation: string | null
          emp_code: string
          handed_over_by: string | null
          handed_over_to: string | null
          id: string
          imprest_no: string
          outstanding_amount: number | null
          payment_mode: string
          purpose: string | null
          reference_no: string | null
          remarks: string | null
          settled_amount: number | null
          settled_date: string | null
          staff_account_no: string | null
          staff_bank_name: string | null
          staff_branch: string | null
          staff_id: string | null
          staff_ifsc: string | null
          staff_name: string
          staff_pan: string | null
          staff_upi_id: string | null
          status: string
          transaction_date: string
          updated_at: string | null
          utr_no: string | null
        }
        Insert: {
          amount?: number
          amount_in_words?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          bank_charges?: number | null
          cash_voucher_no?: string | null
          cheque_clearance_date?: string | null
          cheque_date?: string | null
          cheque_no?: string | null
          cheque_type?: string | null
          company_account_no?: string | null
          company_bank_id?: string | null
          company_bank_name?: string | null
          company_branch?: string | null
          company_ifsc?: string | null
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          created_at?: string | null
          created_by?: string | null
          department?: string | null
          designation?: string | null
          emp_code: string
          handed_over_by?: string | null
          handed_over_to?: string | null
          id: string
          imprest_no: string
          outstanding_amount?: number | null
          payment_mode: string
          purpose?: string | null
          reference_no?: string | null
          remarks?: string | null
          settled_amount?: number | null
          settled_date?: string | null
          staff_account_no?: string | null
          staff_bank_name?: string | null
          staff_branch?: string | null
          staff_id?: string | null
          staff_ifsc?: string | null
          staff_name: string
          staff_pan?: string | null
          staff_upi_id?: string | null
          status?: string
          transaction_date: string
          updated_at?: string | null
          utr_no?: string | null
        }
        Update: {
          amount?: number
          amount_in_words?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          bank_charges?: number | null
          cash_voucher_no?: string | null
          cheque_clearance_date?: string | null
          cheque_date?: string | null
          cheque_no?: string | null
          cheque_type?: string | null
          company_account_no?: string | null
          company_bank_id?: string | null
          company_bank_name?: string | null
          company_branch?: string | null
          company_ifsc?: string | null
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          created_at?: string | null
          created_by?: string | null
          department?: string | null
          designation?: string | null
          emp_code?: string
          handed_over_by?: string | null
          handed_over_to?: string | null
          id?: string
          imprest_no?: string
          outstanding_amount?: number | null
          payment_mode?: string
          purpose?: string | null
          reference_no?: string | null
          remarks?: string | null
          settled_amount?: number | null
          settled_date?: string | null
          staff_account_no?: string | null
          staff_bank_name?: string | null
          staff_branch?: string | null
          staff_id?: string | null
          staff_ifsc?: string | null
          staff_name?: string
          staff_pan?: string | null
          staff_upi_id?: string | null
          status?: string
          transaction_date?: string
          updated_at?: string | null
          utr_no?: string | null
        }
        Relationships: []
      }
      areas: {
        Row: {
          area_code: string
          area_name: string
          created_at: string | null
          id: number
          status: string | null
          updated_at: string | null
        }
        Insert: {
          area_code: string
          area_name: string
          created_at?: string | null
          id?: number
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          area_code?: string
          area_name?: string
          created_at?: string | null
          id?: number
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      bank_master: {
        Row: {
          account_name: string
          account_number: string
          account_type: string | null
          bank_name: string
          branch: string | null
          created_at: string | null
          id: string
          ifsc: string | null
          ledger_account_id: string | null
          ledger_account_name: string | null
          masked_account_number: string | null
          opening_balance: number | null
          opening_balance_date: string | null
          remarks: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          account_name: string
          account_number: string
          account_type?: string | null
          bank_name: string
          branch?: string | null
          created_at?: string | null
          id: string
          ifsc?: string | null
          ledger_account_id?: string | null
          ledger_account_name?: string | null
          masked_account_number?: string | null
          opening_balance?: number | null
          opening_balance_date?: string | null
          remarks?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          account_type?: string | null
          bank_name?: string
          branch?: string | null
          created_at?: string | null
          id?: string
          ifsc?: string | null
          ledger_account_id?: string | null
          ledger_account_name?: string | null
          masked_account_number?: string | null
          opening_balance?: number | null
          opening_balance_date?: string | null
          remarks?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      bank_vouchers: {
        Row: {
          account_number: string | null
          accounting_ledger_id: string | null
          accounting_ledger_name: string | null
          amount: number
          approval_notes: string | null
          approved_at: string | null
          approved_by: string | null
          bank_account_id: string
          bank_name: string
          bank_statement_date: string | null
          bank_statement_reference: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cost_centre_id: string | null
          cost_centre_name: string | null
          created_at: string | null
          created_by: string | null
          id: string
          invoice_id: string | null
          invoice_reference: string | null
          party_id: string | null
          party_name: string
          party_type: string | null
          payment_category: string | null
          payment_mode: string
          payment_sub_type: string | null
          posted_at: string | null
          posted_by: string | null
          project_id: string | null
          project_name: string | null
          purpose: string
          reconciled_by: string | null
          reconciled_date: string | null
          reconciled_notes: string | null
          reconciliation_status: string | null
          reference_no: string | null
          status: string
          transaction_date: string
          updated_at: string | null
          updated_by: string | null
          valid_date: string | null
          voucher_no: string
          voucher_type: string
        }
        Insert: {
          account_number?: string | null
          accounting_ledger_id?: string | null
          accounting_ledger_name?: string | null
          amount?: number
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          bank_account_id: string
          bank_name: string
          bank_statement_date?: string | null
          bank_statement_reference?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          created_at?: string | null
          created_by?: string | null
          id: string
          invoice_id?: string | null
          invoice_reference?: string | null
          party_id?: string | null
          party_name: string
          party_type?: string | null
          payment_category?: string | null
          payment_mode: string
          payment_sub_type?: string | null
          posted_at?: string | null
          posted_by?: string | null
          project_id?: string | null
          project_name?: string | null
          purpose: string
          reconciled_by?: string | null
          reconciled_date?: string | null
          reconciled_notes?: string | null
          reconciliation_status?: string | null
          reference_no?: string | null
          status?: string
          transaction_date: string
          updated_at?: string | null
          updated_by?: string | null
          valid_date?: string | null
          voucher_no: string
          voucher_type: string
        }
        Update: {
          account_number?: string | null
          accounting_ledger_id?: string | null
          accounting_ledger_name?: string | null
          amount?: number
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          bank_account_id?: string
          bank_name?: string
          bank_statement_date?: string | null
          bank_statement_reference?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          invoice_reference?: string | null
          party_id?: string | null
          party_name?: string
          party_type?: string | null
          payment_category?: string | null
          payment_mode?: string
          payment_sub_type?: string | null
          posted_at?: string | null
          posted_by?: string | null
          project_id?: string | null
          project_name?: string | null
          purpose?: string
          reconciled_by?: string | null
          reconciled_date?: string | null
          reconciled_notes?: string | null
          reconciliation_status?: string | null
          reference_no?: string | null
          status?: string
          transaction_date?: string
          updated_at?: string | null
          updated_by?: string | null
          valid_date?: string | null
          voucher_no?: string
          voucher_type?: string
        }
        Relationships: []
      }
      blue_collar_employees: {
        Row: {
          aadhar_number: string | null
          account_number: string | null
          age: string | null
          bank_name: string | null
          basic_salary: number | null
          bio_data_form: string | null
          blood_group: string | null
          branch: string | null
          created_at: string | null
          department: string | null
          department_id: string | null
          designation: string | null
          designation_id: string | null
          dob: string | null
          doj: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          emergency_contact_relation: string | null
          emp_id: string
          father_name: string | null
          fixed_salary: number | null
          gross_salary: number | null
          hra: number | null
          id: string
          ifsc_code: string | null
          languages_known: string | null
          location: string | null
          location_id: string | null
          marital_status: string | null
          medical_allowance: number | null
          mobile: string | null
          name: string
          overtime_rate_per_hour: number | null
          pan_number: string | null
          password: string | null
          permanent_address: string | null
          present_address: string | null
          professional_tax: number | null
          special_allowance: number | null
          status: string | null
          travelling_allowance: number | null
        }
        Insert: {
          aadhar_number?: string | null
          account_number?: string | null
          age?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          bio_data_form?: string | null
          blood_group?: string | null
          branch?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          dob?: string | null
          doj?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          emp_id: string
          father_name?: string | null
          fixed_salary?: number | null
          gross_salary?: number | null
          hra?: number | null
          id?: string
          ifsc_code?: string | null
          languages_known?: string | null
          location?: string | null
          location_id?: string | null
          marital_status?: string | null
          medical_allowance?: number | null
          mobile?: string | null
          name: string
          overtime_rate_per_hour?: number | null
          pan_number?: string | null
          password?: string | null
          permanent_address?: string | null
          present_address?: string | null
          professional_tax?: number | null
          special_allowance?: number | null
          status?: string | null
          travelling_allowance?: number | null
        }
        Update: {
          aadhar_number?: string | null
          account_number?: string | null
          age?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          bio_data_form?: string | null
          blood_group?: string | null
          branch?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          dob?: string | null
          doj?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          emp_id?: string
          father_name?: string | null
          fixed_salary?: number | null
          gross_salary?: number | null
          hra?: number | null
          id?: string
          ifsc_code?: string | null
          languages_known?: string | null
          location?: string | null
          location_id?: string | null
          marital_status?: string | null
          medical_allowance?: number | null
          mobile?: string | null
          name?: string
          overtime_rate_per_hour?: number | null
          pan_number?: string | null
          password?: string | null
          permanent_address?: string | null
          present_address?: string | null
          professional_tax?: number | null
          special_allowance?: number | null
          status?: string | null
          travelling_allowance?: number | null
        }
        Relationships: []
      }
      blue_collar_employees_ot: {
        Row: {
          attendance_date: string
          check_in: string | null
          check_out: string | null
          contractor: string | null
          created_at: string | null
          department: string
          dept_in_time: string | null
          dept_out_time: string | null
          emp_code: string
          emp_name: string | null
          id: string
          ot_hours: number | null
          reason: string | null
          total_hours: string | null
          updated_at: string | null
          work_hours: string | null
        }
        Insert: {
          attendance_date: string
          check_in?: string | null
          check_out?: string | null
          contractor?: string | null
          created_at?: string | null
          department: string
          dept_in_time?: string | null
          dept_out_time?: string | null
          emp_code: string
          emp_name?: string | null
          id?: string
          ot_hours?: number | null
          reason?: string | null
          total_hours?: string | null
          updated_at?: string | null
          work_hours?: string | null
        }
        Update: {
          attendance_date?: string
          check_in?: string | null
          check_out?: string | null
          contractor?: string | null
          created_at?: string | null
          department?: string
          dept_in_time?: string | null
          dept_out_time?: string | null
          emp_code?: string
          emp_name?: string | null
          id?: string
          ot_hours?: number | null
          reason?: string | null
          total_hours?: string | null
          updated_at?: string | null
          work_hours?: string | null
        }
        Relationships: []
      }
      blue_collar_employees_ot_billing: {
        Row: {
          bill_date: string
          bill_number: string
          contractor: string | null
          created_at: string | null
          department: string
          designation: string | null
          emp_code: string
          emp_name: string | null
          end_date: string
          id: string
          in_charge_name: string | null
          items: Json | null
          start_date: string
          status: string | null
          total_ot_hours: number | null
          updated_at: string | null
        }
        Insert: {
          bill_date: string
          bill_number: string
          contractor?: string | null
          created_at?: string | null
          department: string
          designation?: string | null
          emp_code: string
          emp_name?: string | null
          end_date: string
          id?: string
          in_charge_name?: string | null
          items?: Json | null
          start_date: string
          status?: string | null
          total_ot_hours?: number | null
          updated_at?: string | null
        }
        Update: {
          bill_date?: string
          bill_number?: string
          contractor?: string | null
          created_at?: string | null
          department?: string
          designation?: string | null
          emp_code?: string
          emp_name?: string | null
          end_date?: string
          id?: string
          in_charge_name?: string | null
          items?: Json | null
          start_date?: string
          status?: string | null
          total_ot_hours?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      bom_items: {
        Row: {
          bom_id: string
          component_item_id: string
          created_at: string
          id: string
          quantity_required: number
          total_cost: number
          unit_cost: number
        }
        Insert: {
          bom_id: string
          component_item_id: string
          created_at?: string
          id?: string
          quantity_required: number
          total_cost: number
          unit_cost: number
        }
        Update: {
          bom_id?: string
          component_item_id?: string
          created_at?: string
          id?: string
          quantity_required?: number
          total_cost?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "bom_items_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "bom_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bom_items_component_item_id_fkey"
            columns: ["component_item_id"]
            isOneToOne: false
            referencedRelation: "item_master"
            referencedColumns: ["id"]
          },
        ]
      }
      bom_master: {
        Row: {
          bom_version: string
          created_at: string
          description: string | null
          finished_good_id: string
          id: string
          is_active: boolean
          total_standard_cost: number
        }
        Insert: {
          bom_version?: string
          created_at?: string
          description?: string | null
          finished_good_id: string
          id?: string
          is_active?: boolean
          total_standard_cost?: number
        }
        Update: {
          bom_version?: string
          created_at?: string
          description?: string | null
          finished_good_id?: string
          id?: string
          is_active?: boolean
          total_standard_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "bom_master_finished_good_id_fkey"
            columns: ["finished_good_id"]
            isOneToOne: false
            referencedRelation: "item_master"
            referencedColumns: ["id"]
          },
        ]
      }
      contra_vouchers: {
        Row: {
          amount: number
          atm_location: string | null
          atm_txn_ref: string | null
          attachment_name: string | null
          attachment_url: string | null
          audit_trail: Json | null
          authorized_person: string | null
          bank_charges: number | null
          beneficiary_account_no: string | null
          beneficiary_ifsc: string | null
          beneficiary_name: string | null
          card_last_four: string | null
          cash_denominations: Json | null
          cheque_date: string | null
          cheque_no: string | null
          cheque_status: string | null
          cheque_type: string | null
          contra_no: string
          contra_type: string
          cost_centre_id: string | null
          cost_centre_name: string | null
          counter_slip_no: string | null
          created_at: string | null
          created_by: string | null
          dd_beneficiary: string | null
          dd_date: string | null
          dd_issuing_bank: string | null
          dd_no: string | null
          dd_payable_at: string | null
          deposit_channel: string | null
          deposit_mode: string | null
          deposit_ref_no: string | null
          deposit_slip_no: string | null
          depositor_name: string | null
          depositor_phone: string | null
          destination_account_no: string | null
          destination_bank_id: string | null
          destination_bank_name: string | null
          destination_branch: string | null
          destination_ifsc: string | null
          drawer_bank: string | null
          drawer_branch: string | null
          drawer_name: string | null
          id: string
          id_proof_details: string | null
          ledger_credit: string | null
          ledger_debit: string | null
          mode_description: string | null
          payee_name: string | null
          purpose: string | null
          realization_date: string | null
          recipient_name: string | null
          remarks: string | null
          remitter_account_no: string | null
          remitter_bank: string | null
          remitter_ifsc: string | null
          remitter_name: string | null
          source_account_no: string | null
          source_bank_id: string | null
          source_bank_name: string | null
          source_ifsc: string | null
          status: string
          terminal_id: string | null
          transaction_date: string
          transfer_mode: string | null
          transfer_ref_no: string | null
          updated_at: string | null
          updated_by: string | null
          utr_no: string | null
          value_date: string
          withdrawal_method: string | null
        }
        Insert: {
          amount?: number
          atm_location?: string | null
          atm_txn_ref?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          audit_trail?: Json | null
          authorized_person?: string | null
          bank_charges?: number | null
          beneficiary_account_no?: string | null
          beneficiary_ifsc?: string | null
          beneficiary_name?: string | null
          card_last_four?: string | null
          cash_denominations?: Json | null
          cheque_date?: string | null
          cheque_no?: string | null
          cheque_status?: string | null
          cheque_type?: string | null
          contra_no: string
          contra_type: string
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          counter_slip_no?: string | null
          created_at?: string | null
          created_by?: string | null
          dd_beneficiary?: string | null
          dd_date?: string | null
          dd_issuing_bank?: string | null
          dd_no?: string | null
          dd_payable_at?: string | null
          deposit_channel?: string | null
          deposit_mode?: string | null
          deposit_ref_no?: string | null
          deposit_slip_no?: string | null
          depositor_name?: string | null
          depositor_phone?: string | null
          destination_account_no?: string | null
          destination_bank_id?: string | null
          destination_bank_name?: string | null
          destination_branch?: string | null
          destination_ifsc?: string | null
          drawer_bank?: string | null
          drawer_branch?: string | null
          drawer_name?: string | null
          id: string
          id_proof_details?: string | null
          ledger_credit?: string | null
          ledger_debit?: string | null
          mode_description?: string | null
          payee_name?: string | null
          purpose?: string | null
          realization_date?: string | null
          recipient_name?: string | null
          remarks?: string | null
          remitter_account_no?: string | null
          remitter_bank?: string | null
          remitter_ifsc?: string | null
          remitter_name?: string | null
          source_account_no?: string | null
          source_bank_id?: string | null
          source_bank_name?: string | null
          source_ifsc?: string | null
          status?: string
          terminal_id?: string | null
          transaction_date: string
          transfer_mode?: string | null
          transfer_ref_no?: string | null
          updated_at?: string | null
          updated_by?: string | null
          utr_no?: string | null
          value_date: string
          withdrawal_method?: string | null
        }
        Update: {
          amount?: number
          atm_location?: string | null
          atm_txn_ref?: string | null
          attachment_name?: string | null
          attachment_url?: string | null
          audit_trail?: Json | null
          authorized_person?: string | null
          bank_charges?: number | null
          beneficiary_account_no?: string | null
          beneficiary_ifsc?: string | null
          beneficiary_name?: string | null
          card_last_four?: string | null
          cash_denominations?: Json | null
          cheque_date?: string | null
          cheque_no?: string | null
          cheque_status?: string | null
          cheque_type?: string | null
          contra_no?: string
          contra_type?: string
          cost_centre_id?: string | null
          cost_centre_name?: string | null
          counter_slip_no?: string | null
          created_at?: string | null
          created_by?: string | null
          dd_beneficiary?: string | null
          dd_date?: string | null
          dd_issuing_bank?: string | null
          dd_no?: string | null
          dd_payable_at?: string | null
          deposit_channel?: string | null
          deposit_mode?: string | null
          deposit_ref_no?: string | null
          deposit_slip_no?: string | null
          depositor_name?: string | null
          depositor_phone?: string | null
          destination_account_no?: string | null
          destination_bank_id?: string | null
          destination_bank_name?: string | null
          destination_branch?: string | null
          destination_ifsc?: string | null
          drawer_bank?: string | null
          drawer_branch?: string | null
          drawer_name?: string | null
          id?: string
          id_proof_details?: string | null
          ledger_credit?: string | null
          ledger_debit?: string | null
          mode_description?: string | null
          payee_name?: string | null
          purpose?: string | null
          realization_date?: string | null
          recipient_name?: string | null
          remarks?: string | null
          remitter_account_no?: string | null
          remitter_bank?: string | null
          remitter_ifsc?: string | null
          remitter_name?: string | null
          source_account_no?: string | null
          source_bank_id?: string | null
          source_bank_name?: string | null
          source_ifsc?: string | null
          status?: string
          terminal_id?: string | null
          transaction_date?: string
          transfer_mode?: string | null
          transfer_ref_no?: string | null
          updated_at?: string | null
          updated_by?: string | null
          utr_no?: string | null
          value_date?: string
          withdrawal_method?: string | null
        }
        Relationships: []
      }
      cost_centre_master: {
        Row: {
          cost_centre: string
          cost_centre_id: string
          created_at: string
          id: string
          location: string | null
          project_id: string | null
          status: string | null
          type: string | null
          updated_at: string
        }
        Insert: {
          cost_centre: string
          cost_centre_id: string
          created_at?: string
          id?: string
          location?: string | null
          project_id?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
        }
        Update: {
          cost_centre?: string
          cost_centre_id?: string
          created_at?: string
          id?: string
          location?: string | null
          project_id?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_centre_master_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_ledger_entries: {
        Row: {
          amount: number
          cost_category: string
          cost_centre_id: string
          created_at: string
          date: string
          id: string
          source_id: string
          source_table: string
          transaction_type: string
        }
        Insert: {
          amount: number
          cost_category: string
          cost_centre_id: string
          created_at?: string
          date: string
          id?: string
          source_id: string
          source_table: string
          transaction_type: string
        }
        Update: {
          amount?: number
          cost_category?: string
          cost_centre_id?: string
          created_at?: string
          date?: string
          id?: string
          source_id?: string
          source_table?: string
          transaction_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_ledger_entries_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
        ]
      }
      costing_run_logs: {
        Row: {
          created_at: string
          id: string
          orders_closed: number
          period_id: string
          run_date: string
          status: string
          total_variance_posted: number
        }
        Insert: {
          created_at?: string
          id?: string
          orders_closed?: number
          period_id: string
          run_date: string
          status?: string
          total_variance_posted?: number
        }
        Update: {
          created_at?: string
          id?: string
          orders_closed?: number
          period_id?: string
          run_date?: string
          status?: string
          total_variance_posted?: number
        }
        Relationships: [
          {
            foreignKeyName: "costing_run_logs_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "fiscal_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_sub_ledger: {
        Row: {
          balance: number
          created_at: string
          credit: number
          debit: number
          document_no: string
          document_type: string
          entry_date: string
          id: string
          journal_entry_id: string | null
          project_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          credit?: number
          debit?: number
          document_no: string
          document_type: string
          entry_date: string
          id?: string
          journal_entry_id?: string | null
          project_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          credit?: number
          debit?: number
          document_no?: string
          document_type?: string
          entry_date?: string
          id?: string
          journal_entry_id?: string | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_sub_ledger_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_sub_ledger_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_progress_reports: {
        Row: {
          activity_type: string | null
          created_at: string | null
          element_id: string | null
          id: string
          project_code: string | null
          quantity: number | null
          status: string | null
          subcontractor_id: string | null
          unit: string | null
          work_date: string | null
        }
        Insert: {
          activity_type?: string | null
          created_at?: string | null
          element_id?: string | null
          id?: string
          project_code?: string | null
          quantity?: number | null
          status?: string | null
          subcontractor_id?: string | null
          unit?: string | null
          work_date?: string | null
        }
        Update: {
          activity_type?: string | null
          created_at?: string | null
          element_id?: string | null
          id?: string
          project_code?: string | null
          quantity?: number | null
          status?: string | null
          subcontractor_id?: string | null
          unit?: string | null
          work_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_progress_reports_subcontractor_id_fkey"
            columns: ["subcontractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_challans: {
        Row: {
          client_gstin: string | null
          client_id: string | null
          client_name: string
          created_at: string | null
          created_by: string | null
          dc_date: string
          dc_number: string
          delivered_at: string | null
          dispatched_at: string | null
          driver_license: string | null
          driver_name: string | null
          driver_phone: string | null
          eway_bill_date: string | null
          eway_bill_no: string | null
          eway_bill_valid_until: string | null
          id: string
          items: Json
          lr_date: string | null
          lr_number: string | null
          project_code: string | null
          project_id: string | null
          project_name: string
          remarks: string | null
          site_address: string
          site_pincode: string | null
          site_state_code: string | null
          status: string
          total_declared_value: number
          total_elements: number
          total_volume_m3: number
          total_weight_tonnes: number
          transporter_gstin: string | null
          transporter_name: string | null
          updated_at: string | null
          vehicle_number: string
          vehicle_type: string | null
        }
        Insert: {
          client_gstin?: string | null
          client_id?: string | null
          client_name: string
          created_at?: string | null
          created_by?: string | null
          dc_date: string
          dc_number: string
          delivered_at?: string | null
          dispatched_at?: string | null
          driver_license?: string | null
          driver_name?: string | null
          driver_phone?: string | null
          eway_bill_date?: string | null
          eway_bill_no?: string | null
          eway_bill_valid_until?: string | null
          id: string
          items?: Json
          lr_date?: string | null
          lr_number?: string | null
          project_code?: string | null
          project_id?: string | null
          project_name: string
          remarks?: string | null
          site_address: string
          site_pincode?: string | null
          site_state_code?: string | null
          status?: string
          total_declared_value?: number
          total_elements?: number
          total_volume_m3?: number
          total_weight_tonnes?: number
          transporter_gstin?: string | null
          transporter_name?: string | null
          updated_at?: string | null
          vehicle_number: string
          vehicle_type?: string | null
        }
        Update: {
          client_gstin?: string | null
          client_id?: string | null
          client_name?: string
          created_at?: string | null
          created_by?: string | null
          dc_date?: string
          dc_number?: string
          delivered_at?: string | null
          dispatched_at?: string | null
          driver_license?: string | null
          driver_name?: string | null
          driver_phone?: string | null
          eway_bill_date?: string | null
          eway_bill_no?: string | null
          eway_bill_valid_until?: string | null
          id?: string
          items?: Json
          lr_date?: string | null
          lr_number?: string | null
          project_code?: string | null
          project_id?: string | null
          project_name?: string
          remarks?: string | null
          site_address?: string
          site_pincode?: string | null
          site_state_code?: string | null
          status?: string
          total_declared_value?: number
          total_elements?: number
          total_volume_m3?: number
          total_weight_tonnes?: number
          transporter_gstin?: string | null
          transporter_name?: string | null
          updated_at?: string | null
          vehicle_number?: string
          vehicle_type?: string | null
        }
        Relationships: []
      }
      departments: {
        Row: {
          created_at: string
          department_id: string
          department_name: string
          id: number
        }
        Insert: {
          created_at?: string
          department_id: string
          department_name: string
          id?: number
        }
        Update: {
          created_at?: string
          department_id?: string
          department_name?: string
          id?: number
        }
        Relationships: []
      }
      designations: {
        Row: {
          created_at: string | null
          designation_code: string
          designation_name: string
          id: number
          status: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          designation_code: string
          designation_name: string
          id?: number
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          designation_code?: string
          designation_name?: string
          id?: number
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      employee_bank_details: {
        Row: {
          account_number: string | null
          bank_name: string | null
          branch: string | null
          created_at: string
          emp_code: string
          epf_number: string | null
          esi_number: string | null
          ifsc_code: string | null
          pan_number: string | null
          uan_number: string | null
          updated_at: string
        }
        Insert: {
          account_number?: string | null
          bank_name?: string | null
          branch?: string | null
          created_at?: string
          emp_code: string
          epf_number?: string | null
          esi_number?: string | null
          ifsc_code?: string | null
          pan_number?: string | null
          uan_number?: string | null
          updated_at?: string
        }
        Update: {
          account_number?: string | null
          bank_name?: string | null
          branch?: string | null
          created_at?: string
          emp_code?: string
          epf_number?: string | null
          esi_number?: string | null
          ifsc_code?: string | null
          pan_number?: string | null
          uan_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_bank_details_emp_code_fkey"
            columns: ["emp_code"]
            isOneToOne: true
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
        ]
      }
      employee_code: {
        Row: {
          created_at: string
          department_id: string | null
          emp_code: string
          password: string | null
        }
        Insert: {
          created_at?: string
          department_id?: string | null
          emp_code: string
          password?: string | null
        }
        Update: {
          created_at?: string
          department_id?: string | null
          emp_code?: string
          password?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_code_designation_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["department_id"]
          },
        ]
      }
      employee_loan_history: {
        Row: {
          balance: number | null
          created_at: string | null
          date: string
          deduction_amount: number | null
          emp_code: string | null
          id: string
          is_freeze: boolean | null
          loan_amount: number | null
          loan_id: string | null
          month: number | null
          notes: string | null
          reason: string | null
          repaid_amount: number | null
          year: number | null
        }
        Insert: {
          balance?: number | null
          created_at?: string | null
          date?: string
          deduction_amount?: number | null
          emp_code?: string | null
          id?: string
          is_freeze?: boolean | null
          loan_amount?: number | null
          loan_id?: string | null
          month?: number | null
          notes?: string | null
          reason?: string | null
          repaid_amount?: number | null
          year?: number | null
        }
        Update: {
          balance?: number | null
          created_at?: string | null
          date?: string
          deduction_amount?: number | null
          emp_code?: string | null
          id?: string
          is_freeze?: boolean | null
          loan_amount?: number | null
          loan_id?: string | null
          month?: number | null
          notes?: string | null
          reason?: string | null
          repaid_amount?: number | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_loan_history_emp_code_fkey"
            columns: ["emp_code"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
          {
            foreignKeyName: "employee_loan_history_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "employee_loans"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_loans: {
        Row: {
          created_at: string | null
          date: string
          deduction_amount: number
          emp_code: string | null
          id: string
          is_freeze: boolean | null
          loan_amount: number
          status: string | null
        }
        Insert: {
          created_at?: string | null
          date?: string
          deduction_amount?: number
          emp_code?: string | null
          id?: string
          is_freeze?: boolean | null
          loan_amount?: number
          status?: string | null
        }
        Update: {
          created_at?: string | null
          date?: string
          deduction_amount?: number
          emp_code?: string | null
          id?: string
          is_freeze?: boolean | null
          loan_amount?: number
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_loans_emp_code_fkey"
            columns: ["emp_code"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
        ]
      }
      employee_salary_details: {
        Row: {
          advance_deduction: number | null
          basic_salary: number | null
          created_at: string
          effective_from: string | null
          emp_code: string
          epf_deduction: number | null
          esi_deduction: number | null
          final_salary: number | null
          fixed_salary: number | null
          hra: number | null
          id: number
          is_active: boolean | null
          loan_amount: number | null
          loan_freeze: boolean | null
          medical_allowance: number | null
          ot: number | null
          professional_tax: number | null
          special_allowance: number | null
          travel_allowance: number | null
          updated_at: string
        }
        Insert: {
          advance_deduction?: number | null
          basic_salary?: number | null
          created_at?: string
          effective_from?: string | null
          emp_code: string
          epf_deduction?: number | null
          esi_deduction?: number | null
          final_salary?: number | null
          fixed_salary?: number | null
          hra?: number | null
          id?: number
          is_active?: boolean | null
          loan_amount?: number | null
          loan_freeze?: boolean | null
          medical_allowance?: number | null
          ot?: number | null
          professional_tax?: number | null
          special_allowance?: number | null
          travel_allowance?: number | null
          updated_at?: string
        }
        Update: {
          advance_deduction?: number | null
          basic_salary?: number | null
          created_at?: string
          effective_from?: string | null
          emp_code?: string
          epf_deduction?: number | null
          esi_deduction?: number | null
          final_salary?: number | null
          fixed_salary?: number | null
          hra?: number | null
          id?: number
          is_active?: boolean | null
          loan_amount?: number | null
          loan_freeze?: boolean | null
          medical_allowance?: number | null
          ot?: number | null
          professional_tax?: number | null
          special_allowance?: number | null
          travel_allowance?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_salary_details_emp_code_fkey"
            columns: ["emp_code"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
        ]
      }
      erection_entries: {
        Row: {
          created_at: string
          crew_name: string | null
          date: string
          element_type: string
          elements_erected: number
          equipment_used: string | null
          floor: string
          id: string
          project_code: string | null
          remarks: string | null
          shift: string | null
          updated_at: string
          zone: string | null
        }
        Insert: {
          created_at?: string
          crew_name?: string | null
          date: string
          element_type: string
          elements_erected?: number
          equipment_used?: string | null
          floor: string
          id?: string
          project_code?: string | null
          remarks?: string | null
          shift?: string | null
          updated_at?: string
          zone?: string | null
        }
        Update: {
          created_at?: string
          crew_name?: string | null
          date?: string
          element_type?: string
          elements_erected?: number
          equipment_used?: string | null
          floor?: string
          id?: string
          project_code?: string | null
          remarks?: string | null
          shift?: string | null
          updated_at?: string
          zone?: string | null
        }
        Relationships: []
      }
      face_attendance: {
        Row: {
          assigned_location: string | null
          captured_location: string | null
          created_at: string | null
          device_info: string | null
          employee_category: string | null
          employee_code: string
          employee_name: string
          gps_accuracy_meters: number | null
          id: string
          latitude: number
          location_code: string
          location_name: string
          longitude: number
          match_score: number | null
          punch_by: string | null
          punch_time: string | null
          punch_type: string
          snapshot_url: string | null
        }
        Insert: {
          assigned_location?: string | null
          captured_location?: string | null
          created_at?: string | null
          device_info?: string | null
          employee_category?: string | null
          employee_code: string
          employee_name: string
          gps_accuracy_meters?: number | null
          id?: string
          latitude: number
          location_code: string
          location_name: string
          longitude: number
          match_score?: number | null
          punch_by?: string | null
          punch_time?: string | null
          punch_type: string
          snapshot_url?: string | null
        }
        Update: {
          assigned_location?: string | null
          captured_location?: string | null
          created_at?: string | null
          device_info?: string | null
          employee_category?: string | null
          employee_code?: string
          employee_name?: string
          gps_accuracy_meters?: number | null
          id?: string
          latitude?: number
          location_code?: string
          location_name?: string
          longitude?: number
          match_score?: number | null
          punch_by?: string | null
          punch_time?: string | null
          punch_type?: string
          snapshot_url?: string | null
        }
        Relationships: []
      }
      face_registration: {
        Row: {
          created_at: string | null
          employee_category: string
          employee_code: string
          employee_name: string
          face_descriptor: Json
          id: string
          is_active: boolean | null
          location: string | null
          photo_url: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          employee_category: string
          employee_code: string
          employee_name: string
          face_descriptor: Json
          id?: string
          is_active?: boolean | null
          location?: string | null
          photo_url?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          employee_category?: string
          employee_code?: string
          employee_name?: string
          face_descriptor?: Json
          id?: string
          is_active?: boolean | null
          location?: string | null
          photo_url?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      fiscal_periods: {
        Row: {
          created_at: string
          end_date: string
          id: string
          period_name: string
          start_date: string
          status: string
          year_id: string
        }
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          period_name: string
          start_date: string
          status?: string
          year_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          period_name?: string
          start_date?: string
          status?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_periods_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "fiscal_years"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_years: {
        Row: {
          created_at: string
          end_date: string
          id: string
          start_date: string
          status: string
          year_name: string
        }
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          start_date: string
          status?: string
          year_name: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          start_date?: string
          status?: string
          year_name?: string
        }
        Relationships: []
      }
      floor_planned_elements: {
        Row: {
          created_at: string
          floor: string
          id: string
          total_planned: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          floor: string
          id?: string
          total_planned?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          floor?: string
          id?: string
          total_planned?: number
          updated_at?: string
        }
        Relationships: []
      }
      goods_receipt_notes: {
        Row: {
          accepted_quantity: number
          bag_count: number | null
          batch_lot_number: string | null
          created_at: string
          delivery_challan_no: string | null
          grn_number: string
          gross_weight: number | null
          id: string
          item_code: string
          item_weight: number | null
          items: Json | null
          journal_entry_id: string | null
          manufacture_date: string | null
          moisture_content_percent: number | null
          net_weight_received: number | null
          overall_weight: number | null
          po_id: string | null
          po_number: string | null
          qc_approved_by: string | null
          quality_test_result: string | null
          received_by: string | null
          rejected_quantity: number
          rejected_reason: string | null
          status: string
          storage_location: string | null
          tare_weight: number | null
          test_certificate_ref: string | null
          transporter_name: string | null
          truck_weight: number | null
          vehicle_no: string | null
          vendor_id: string | null
          vendor_name: string | null
        }
        Insert: {
          accepted_quantity: number
          bag_count?: number | null
          batch_lot_number?: string | null
          created_at?: string
          delivery_challan_no?: string | null
          grn_number: string
          gross_weight?: number | null
          id?: string
          item_code: string
          item_weight?: number | null
          items?: Json | null
          journal_entry_id?: string | null
          manufacture_date?: string | null
          moisture_content_percent?: number | null
          net_weight_received?: number | null
          overall_weight?: number | null
          po_id?: string | null
          po_number?: string | null
          qc_approved_by?: string | null
          quality_test_result?: string | null
          received_by?: string | null
          rejected_quantity?: number
          rejected_reason?: string | null
          status?: string
          storage_location?: string | null
          tare_weight?: number | null
          test_certificate_ref?: string | null
          transporter_name?: string | null
          truck_weight?: number | null
          vehicle_no?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
        }
        Update: {
          accepted_quantity?: number
          bag_count?: number | null
          batch_lot_number?: string | null
          created_at?: string
          delivery_challan_no?: string | null
          grn_number?: string
          gross_weight?: number | null
          id?: string
          item_code?: string
          item_weight?: number | null
          items?: Json | null
          journal_entry_id?: string | null
          manufacture_date?: string | null
          moisture_content_percent?: number | null
          net_weight_received?: number | null
          overall_weight?: number | null
          po_id?: string | null
          po_number?: string | null
          qc_approved_by?: string | null
          quality_test_result?: string | null
          received_by?: string | null
          rejected_quantity?: number
          rejected_reason?: string | null
          status?: string
          storage_location?: string | null
          tare_weight?: number | null
          test_certificate_ref?: string | null
          transporter_name?: string | null
          truck_weight?: number | null
          vehicle_no?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipt_notes_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      holiday_calender: {
        Row: {
          created_at: string
          date: string
          description: string | null
          id: string
          name: string
          plant_closed: boolean
          source: string | null
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          date: string
          description?: string | null
          id?: string
          name: string
          plant_closed?: boolean
          source?: string | null
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          name?: string
          plant_closed?: boolean
          source?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_approval_comments: {
        Row: {
          action: string
          comment: string | null
          created_at: string
          from_step: number | null
          id: string
          request_id: string
          request_type: string
          to_step: number | null
          user_id: string | null
        }
        Insert: {
          action: string
          comment?: string | null
          created_at?: string
          from_step?: number | null
          id?: string
          request_id: string
          request_type: string
          to_step?: number | null
          user_id?: string | null
        }
        Update: {
          action?: string
          comment?: string | null
          created_at?: string
          from_step?: number | null
          id?: string
          request_id?: string
          request_type?: string
          to_step?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      hr_attendance_logs: {
        Row: {
          biometric_id: string | null
          created_at: string
          employee_id: string | null
          id: string
          imported_at: string
          in_time: string | null
          is_late: boolean
          log_date: string
          out_time: string | null
          person_kind: string
          remarks: string | null
          source: string
          status: Database["public"]["Enums"]["attendance_status"]
          total_hours: number
          updated_at: string
          worker_id: string | null
        }
        Insert: {
          biometric_id?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          imported_at?: string
          in_time?: string | null
          is_late?: boolean
          log_date: string
          out_time?: string | null
          person_kind: string
          remarks?: string | null
          source?: string
          status?: Database["public"]["Enums"]["attendance_status"]
          total_hours?: number
          updated_at?: string
          worker_id?: string | null
        }
        Update: {
          biometric_id?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          imported_at?: string
          in_time?: string | null
          is_late?: boolean
          log_date?: string
          out_time?: string | null
          person_kind?: string
          remarks?: string | null
          source?: string
          status?: Database["public"]["Enums"]["attendance_status"]
          total_hours?: number
          updated_at?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_attendance_logs_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "hr_sub_contractor_workers"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_attendance_overrides: {
        Row: {
          attendance_date: string
          created_at: string | null
          employee_id: string
          employee_name: string | null
          id: string
          original_check_in: string | null
          original_check_out: string | null
          original_status: string
          reason: string
          updated_at: string | null
          updated_by_id: string | null
          updated_by_name: string | null
          updated_check_in: string
          updated_check_out: string
          updated_status: string
          updated_total_hours: string
          updated_total_minutes: number | null
        }
        Insert: {
          attendance_date: string
          created_at?: string | null
          employee_id: string
          employee_name?: string | null
          id?: string
          original_check_in?: string | null
          original_check_out?: string | null
          original_status: string
          reason: string
          updated_at?: string | null
          updated_by_id?: string | null
          updated_by_name?: string | null
          updated_check_in: string
          updated_check_out: string
          updated_status: string
          updated_total_hours: string
          updated_total_minutes?: number | null
        }
        Update: {
          attendance_date?: string
          created_at?: string | null
          employee_id?: string
          employee_name?: string | null
          id?: string
          original_check_in?: string | null
          original_check_out?: string | null
          original_status?: string
          reason?: string
          updated_at?: string | null
          updated_by_id?: string | null
          updated_by_name?: string | null
          updated_check_in?: string
          updated_check_out?: string
          updated_status?: string
          updated_total_hours?: string
          updated_total_minutes?: number | null
        }
        Relationships: []
      }
      hr_attendance_regularizations: {
        Row: {
          actual_check_in: string | null
          actual_check_out: string | null
          approved_at: string | null
          approver_comment: string | null
          approver_id: string | null
          created_at: string
          emp_code: string | null
          employee_id: string
          id: string
          log_date: string
          punch_type: string
          reason: string
          requested_check_in: string | null
          requested_check_out: string | null
          requested_time: string
          status: string
          updated_at: string
        }
        Insert: {
          actual_check_in?: string | null
          actual_check_out?: string | null
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          emp_code?: string | null
          employee_id: string
          id?: string
          log_date: string
          punch_type: string
          reason: string
          requested_check_in?: string | null
          requested_check_out?: string | null
          requested_time: string
          status?: string
          updated_at?: string
        }
        Update: {
          actual_check_in?: string | null
          actual_check_out?: string | null
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          emp_code?: string | null
          employee_id?: string
          id?: string
          log_date?: string
          punch_type?: string
          reason?: string
          requested_check_in?: string | null
          requested_check_out?: string | null
          requested_time?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_attendance_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      hr_cost_entries: {
        Row: {
          category: Database["public"]["Enums"]["employee_category"]
          cost_month: number
          cost_year: number
          created_at: string
          department_id: string | null
          id: string
          notes: string | null
          total_cost: number
          updated_at: string
        }
        Insert: {
          category: Database["public"]["Enums"]["employee_category"]
          cost_month: number
          cost_year: number
          created_at?: string
          department_id?: string | null
          id?: string
          notes?: string | null
          total_cost?: number
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["employee_category"]
          cost_month?: number
          cost_year?: number
          created_at?: string
          department_id?: string | null
          id?: string
          notes?: string | null
          total_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_cost_entries_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "hr_departments"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_departments: {
        Row: {
          code: string
          created_at: string
          head_employee_id: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          head_employee_id?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          head_employee_id?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_documents: {
        Row: {
          created_at: string
          doc_name: string | null
          doc_type: string
          employee_id: string | null
          id: string
          storage_path: string
          updated_at: string
          uploaded_by: string | null
          worker_id: string | null
        }
        Insert: {
          created_at?: string
          doc_name?: string | null
          doc_type: string
          employee_id?: string | null
          id?: string
          storage_path: string
          updated_at?: string
          uploaded_by?: string | null
          worker_id?: string | null
        }
        Update: {
          created_at?: string
          doc_name?: string | null
          doc_type?: string
          employee_id?: string | null
          id?: string
          storage_path?: string
          updated_at?: string
          uploaded_by?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_documents_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "hr_sub_contractor_workers"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_employee_documents: {
        Row: {
          created_at: string
          document_type: string
          employee_id: string
          file_url: string
          id: string
        }
        Insert: {
          created_at?: string
          document_type: string
          employee_id: string
          file_url: string
          id?: string
        }
        Update: {
          created_at?: string
          document_type?: string
          employee_id?: string
          file_url?: string
          id?: string
        }
        Relationships: []
      }
      hr_employee_emergency_contacts: {
        Row: {
          address: string | null
          alternate_mobile: string | null
          contact_name: string
          created_at: string
          email: string | null
          employee_id: string
          id: string
          phone_number: string
          relationship: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          alternate_mobile?: string | null
          contact_name: string
          created_at?: string
          email?: string | null
          employee_id: string
          id?: string
          phone_number: string
          relationship: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          alternate_mobile?: string | null
          contact_name?: string
          created_at?: string
          email?: string | null
          employee_id?: string
          id?: string
          phone_number?: string
          relationship?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_employee_experience: {
        Row: {
          company_name: string
          created_at: string
          designation: string
          employee_id: string
          end_date: string | null
          id: string
          start_date: string | null
          updated_at: string
          years_of_experience: number | null
        }
        Insert: {
          company_name: string
          created_at?: string
          designation: string
          employee_id: string
          end_date?: string | null
          id?: string
          start_date?: string | null
          updated_at?: string
          years_of_experience?: number | null
        }
        Update: {
          company_name?: string
          created_at?: string
          designation?: string
          employee_id?: string
          end_date?: string | null
          id?: string
          start_date?: string | null
          updated_at?: string
          years_of_experience?: number | null
        }
        Relationships: []
      }
      hr_employee_qualifications: {
        Row: {
          created_at: string
          degree: string
          employee_id: string
          id: string
          institution: string
          updated_at: string
          year_of_passing: string | null
          years_of_experience: number | null
        }
        Insert: {
          created_at?: string
          degree: string
          employee_id: string
          id?: string
          institution: string
          updated_at?: string
          year_of_passing?: string | null
          years_of_experience?: number | null
        }
        Update: {
          created_at?: string
          degree?: string
          employee_id?: string
          id?: string
          institution?: string
          updated_at?: string
          year_of_passing?: string | null
          years_of_experience?: number | null
        }
        Relationships: []
      }
      hr_leave_balances: {
        Row: {
          balance: number
          consumed: number
          created_at: string
          employee_id: string | null
          id: string
          leave_type_id: string
          updated_at: string
          year: number
        }
        Insert: {
          balance?: number
          consumed?: number
          created_at?: string
          employee_id?: string | null
          id?: string
          leave_type_id: string
          updated_at?: string
          year: number
        }
        Update: {
          balance?: number
          consumed?: number
          created_at?: string
          employee_id?: string | null
          id?: string
          leave_type_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "hr_leave_balances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
          {
            foreignKeyName: "hr_leave_balances_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "hr_leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_leave_requests: {
        Row: {
          approved_at: string | null
          approver_comment: string | null
          approver_id: string | null
          attachment_url: string | null
          created_at: string
          days: number
          employee_id: string | null
          end_date: string
          id: string
          leave_type_id: string
          reason: string | null
          start_date: string
          status: Database["public"]["Enums"]["request_status"]
          updated_at: string
          workflow_step: number
          workflow_total: number
        }
        Insert: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          attachment_url?: string | null
          created_at?: string
          days?: number
          employee_id?: string | null
          end_date: string
          id?: string
          leave_type_id: string
          reason?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Update: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          attachment_url?: string | null
          created_at?: string
          days?: number
          employee_id?: string | null
          end_date?: string
          id?: string
          leave_type_id?: string
          reason?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "hr_leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
          {
            foreignKeyName: "hr_leave_requests_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "hr_leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_leave_types: {
        Row: {
          carry_forward: boolean
          code: string
          created_at: string
          id: string
          is_paid: boolean
          max_days_per_year: number
          name: string
          updated_at: string
        }
        Insert: {
          carry_forward?: boolean
          code: string
          created_at?: string
          id?: string
          is_paid?: boolean
          max_days_per_year?: number
          name: string
          updated_at?: string
        }
        Update: {
          carry_forward?: boolean
          code?: string
          created_at?: string
          id?: string
          is_paid?: boolean
          max_days_per_year?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      hr_missing_punch_requests: {
        Row: {
          actual_check_in: string | null
          actual_check_out: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string | null
          department: string | null
          designation: string | null
          employee_id: string
          employee_name: string | null
          id: string
          missing_check_in: string | null
          missing_check_out: string | null
          reason: string
          request_date: string
          status: string
          updated_at: string | null
        }
        Insert: {
          actual_check_in?: string | null
          actual_check_out?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          department?: string | null
          designation?: string | null
          employee_id: string
          employee_name?: string | null
          id?: string
          missing_check_in?: string | null
          missing_check_out?: string | null
          reason: string
          request_date: string
          status?: string
          updated_at?: string | null
        }
        Update: {
          actual_check_in?: string | null
          actual_check_out?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          department?: string | null
          designation?: string | null
          employee_id?: string
          employee_name?: string | null
          id?: string
          missing_check_in?: string | null
          missing_check_out?: string | null
          reason?: string
          request_date?: string
          status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      hr_notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          read: boolean
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      hr_od_requests: {
        Row: {
          approved_at: string | null
          approver_comment: string | null
          approver_id: string | null
          created_at: string
          employee_id: string | null
          id: string
          location: string | null
          od_date: string
          purpose: string
          status: Database["public"]["Enums"]["request_status"]
          updated_at: string
          workflow_step: number
          workflow_total: number
        }
        Insert: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          location?: string | null
          od_date: string
          purpose: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Update: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          location?: string | null
          od_date?: string
          purpose?: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "hr_od_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
        ]
      }
      hr_payroll_audit_logs: {
        Row: {
          action: string
          created_at: string | null
          entity_id: string
          entity_type: string
          id: string
          new_value: string | null
          old_value: string | null
          performed_by: string | null
          remarks: string | null
        }
        Insert: {
          action: string
          created_at?: string | null
          entity_id: string
          entity_type: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          performed_by?: string | null
          remarks?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          performed_by?: string | null
          remarks?: string | null
        }
        Relationships: []
      }
      hr_payroll_runs: {
        Row: {
          category: Database["public"]["Enums"]["employee_category"]
          created_at: string
          id: string
          notes: string | null
          processed_at: string | null
          processed_by: string | null
          run_month: number
          run_year: number
          status: Database["public"]["Enums"]["payroll_status"]
          total_deductions: number
          total_gross: number
          total_net: number
          updated_at: string
        }
        Insert: {
          category: Database["public"]["Enums"]["employee_category"]
          created_at?: string
          id?: string
          notes?: string | null
          processed_at?: string | null
          processed_by?: string | null
          run_month: number
          run_year: number
          status?: Database["public"]["Enums"]["payroll_status"]
          total_deductions?: number
          total_gross?: number
          total_net?: number
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["employee_category"]
          created_at?: string
          id?: string
          notes?: string | null
          processed_at?: string | null
          processed_by?: string | null
          run_month?: number
          run_year?: number
          status?: Database["public"]["Enums"]["payroll_status"]
          total_deductions?: number
          total_gross?: number
          total_net?: number
          updated_at?: string
        }
        Relationships: []
      }
      hr_payroll_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      hr_payslips: {
        Row: {
          created_at: string
          deductions: Json
          earnings: Json
          employee_id: string
          gross_pay: number
          id: string
          lop_days: number
          net_pay: number
          payable_days: number
          payroll_run_id: string
          pdf_path: string | null
          total_deductions: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          deductions?: Json
          earnings?: Json
          employee_id: string
          gross_pay?: number
          id?: string
          lop_days?: number
          net_pay?: number
          payable_days?: number
          payroll_run_id: string
          pdf_path?: string | null
          total_deductions?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          deductions?: Json
          earnings?: Json
          employee_id?: string
          gross_pay?: number
          id?: string
          lop_days?: number
          net_pay?: number
          payable_days?: number
          payroll_run_id?: string
          pdf_path?: string | null
          total_deductions?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_payslips_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "hr_payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_permission_requests: {
        Row: {
          approved_at: string | null
          approver_comment: string | null
          approver_id: string | null
          created_at: string
          employee_id: string | null
          from_time: string
          id: string
          perm_date: string
          reason: string | null
          status: Database["public"]["Enums"]["request_status"]
          to_time: string
          updated_at: string
          workflow_step: number
          workflow_total: number
        }
        Insert: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          employee_id?: string | null
          from_time: string
          id?: string
          perm_date: string
          reason?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          to_time: string
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Update: {
          approved_at?: string | null
          approver_comment?: string | null
          approver_id?: string | null
          created_at?: string
          employee_id?: string | null
          from_time?: string
          id?: string
          perm_date?: string
          reason?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          to_time?: string
          updated_at?: string
          workflow_step?: number
          workflow_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "hr_permission_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employee_code"
            referencedColumns: ["emp_code"]
          },
        ]
      }
      hr_reactivation_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          category: string | null
          contractor_name: string | null
          created_at: string | null
          days_inactive: number
          department: string | null
          designation: string | null
          emp_code: string
          emp_name: string
          id: string
          last_punch_date: string | null
          notes: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rejoined_punch_device: string | null
          rejoined_punch_time: string
          status: string | null
          updated_at: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          category?: string | null
          contractor_name?: string | null
          created_at?: string | null
          days_inactive: number
          department?: string | null
          designation?: string | null
          emp_code: string
          emp_name: string
          id?: string
          last_punch_date?: string | null
          notes?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          rejoined_punch_device?: string | null
          rejoined_punch_time: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          category?: string | null
          contractor_name?: string | null
          created_at?: string | null
          days_inactive?: number
          department?: string | null
          designation?: string | null
          emp_code?: string
          emp_name?: string
          id?: string
          last_punch_date?: string | null
          notes?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          rejoined_punch_device?: string | null
          rejoined_punch_time?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      hr_salary_structures: {
        Row: {
          advance: number | null
          allowances: Json
          basic: number
          created_at: string
          ctc: number
          deductions: Json
          effective_from: string
          effective_to: string | null
          employee_id: string
          epf: number | null
          esi: number | null
          gross_salary: number | null
          hra: number
          id: string
          is_active: boolean
          medical_allowance: number | null
          overtime: number | null
          professional_tax: number | null
          special_allowance: number | null
          structure_date: string | null
          travelling_allowance: number | null
          updated_at: string
        }
        Insert: {
          advance?: number | null
          allowances?: Json
          basic?: number
          created_at?: string
          ctc?: number
          deductions?: Json
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          epf?: number | null
          esi?: number | null
          gross_salary?: number | null
          hra?: number
          id?: string
          is_active?: boolean
          medical_allowance?: number | null
          overtime?: number | null
          professional_tax?: number | null
          special_allowance?: number | null
          structure_date?: string | null
          travelling_allowance?: number | null
          updated_at?: string
        }
        Update: {
          advance?: number | null
          allowances?: Json
          basic?: number
          created_at?: string
          ctc?: number
          deductions?: Json
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          epf?: number | null
          esi?: number | null
          gross_salary?: number | null
          hra?: number
          id?: string
          is_active?: boolean
          medical_allowance?: number | null
          overtime?: number | null
          professional_tax?: number | null
          special_allowance?: number | null
          structure_date?: string | null
          travelling_allowance?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      hr_shifts: {
        Row: {
          break_minutes: number
          created_at: string
          department_id: string | null
          end_time: string
          grace_minutes: number
          headcount: number
          id: string
          is_active: boolean
          is_night_shift: boolean
          shift_name: string
          start_time: string
          updated_at: string
        }
        Insert: {
          break_minutes?: number
          created_at?: string
          department_id?: string | null
          end_time: string
          grace_minutes?: number
          headcount?: number
          id?: string
          is_active?: boolean
          is_night_shift?: boolean
          shift_name: string
          start_time: string
          updated_at?: string
        }
        Update: {
          break_minutes?: number
          created_at?: string
          department_id?: string | null
          end_time?: string
          grace_minutes?: number
          headcount?: number
          id?: string
          is_active?: boolean
          is_night_shift?: boolean
          shift_name?: string
          start_time?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_shifts_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "hr_departments"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_sub_contractor_workers: {
        Row: {
          biometric_id: string | null
          created_at: string
          department_id: string | null
          full_name: string
          id: string
          id_proof_number: string | null
          id_proof_type: string | null
          mobile: string | null
          photo_url: string | null
          site: string | null
          status: string
          sub_contractor_id: string
          updated_at: string
          wage_rate: number
          worker_code: string | null
        }
        Insert: {
          biometric_id?: string | null
          created_at?: string
          department_id?: string | null
          full_name: string
          id?: string
          id_proof_number?: string | null
          id_proof_type?: string | null
          mobile?: string | null
          photo_url?: string | null
          site?: string | null
          status?: string
          sub_contractor_id: string
          updated_at?: string
          wage_rate?: number
          worker_code?: string | null
        }
        Update: {
          biometric_id?: string | null
          created_at?: string
          department_id?: string | null
          full_name?: string
          id?: string
          id_proof_number?: string | null
          id_proof_type?: string | null
          mobile?: string | null
          photo_url?: string | null
          site?: string | null
          status?: string
          sub_contractor_id?: string
          updated_at?: string
          wage_rate?: number
          worker_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hr_sub_contractor_workers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "hr_departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hr_sub_contractor_workers_sub_contractor_id_fkey"
            columns: ["sub_contractor_id"]
            isOneToOne: false
            referencedRelation: "hr_sub_contractors"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_sub_contractors: {
        Row: {
          agreement_ref: string | null
          code: string
          company_name: string
          contact_person: string | null
          contract_end: string | null
          contract_start: string | null
          created_at: string
          email: string | null
          id: string
          mobile: string | null
          status: string
          updated_at: string
        }
        Insert: {
          agreement_ref?: string | null
          code: string
          company_name: string
          contact_person?: string | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          email?: string | null
          id?: string
          mobile?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agreement_ref?: string | null
          code?: string
          company_name?: string
          contact_person?: string | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          email?: string | null
          id?: string
          mobile?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory_location_stock: {
        Row: {
          current_stock: number
          id: string
          location_name: string
          material_id: string
          updated_at: string
        }
        Insert: {
          current_stock?: number
          id?: string
          location_name: string
          material_id: string
          updated_at?: string
        }
        Update: {
          current_stock?: number
          id?: string
          location_name?: string
          material_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_location_stock_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_material_issues: {
        Row: {
          created_at: string
          id: string
          issue_date: string
          issue_no: string
          issued_to: string | null
          location_name: string
          material_id: string
          material_name: string
          production_order_no: string | null
          project_code: string | null
          purpose: string | null
          quantity: number
          remarks: string | null
          uom: string
        }
        Insert: {
          created_at?: string
          id?: string
          issue_date?: string
          issue_no: string
          issued_to?: string | null
          location_name: string
          material_id: string
          material_name: string
          production_order_no?: string | null
          project_code?: string | null
          purpose?: string | null
          quantity: number
          remarks?: string | null
          uom: string
        }
        Update: {
          created_at?: string
          id?: string
          issue_date?: string
          issue_no?: string
          issued_to?: string | null
          location_name?: string
          material_id?: string
          material_name?: string
          production_order_no?: string | null
          project_code?: string | null
          purpose?: string | null
          quantity?: number
          remarks?: string | null
          uom?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_material_issues_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_raw_materials: {
        Row: {
          aliases: string[] | null
          category: string
          created_at: string
          current_stock: number
          id: string
          is_active: boolean
          material_code: string
          material_name: string
          min_level: number
          mix_key: string | null
          steel_key: string | null
          unit_rate: number
          uom: string
          updated_at: string
        }
        Insert: {
          aliases?: string[] | null
          category?: string
          created_at?: string
          current_stock?: number
          id?: string
          is_active?: boolean
          material_code: string
          material_name: string
          min_level?: number
          mix_key?: string | null
          steel_key?: string | null
          unit_rate?: number
          uom?: string
          updated_at?: string
        }
        Update: {
          aliases?: string[] | null
          category?: string
          created_at?: string
          current_stock?: number
          id?: string
          is_active?: boolean
          material_code?: string
          material_name?: string
          min_level?: number
          mix_key?: string | null
          steel_key?: string | null
          unit_rate?: number
          uom?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory_stock_adjustments: {
        Row: {
          adjustment_date: string
          adjustment_no: string
          adjustment_type: string
          approved_by: string | null
          created_at: string
          id: string
          location_name: string
          material_id: string
          material_name: string
          new_stock: number
          previous_stock: number
          quantity_delta: number
          reason: string
          unit_rate: number
          uom: string
          value_impact: number
        }
        Insert: {
          adjustment_date?: string
          adjustment_no: string
          adjustment_type: string
          approved_by?: string | null
          created_at?: string
          id?: string
          location_name: string
          material_id: string
          material_name: string
          new_stock?: number
          previous_stock?: number
          quantity_delta: number
          reason: string
          unit_rate?: number
          uom: string
          value_impact?: number
        }
        Update: {
          adjustment_date?: string
          adjustment_no?: string
          adjustment_type?: string
          approved_by?: string | null
          created_at?: string
          id?: string
          location_name?: string
          material_id?: string
          material_name?: string
          new_stock?: number
          previous_stock?: number
          quantity_delta?: number
          reason?: string
          unit_rate?: number
          uom?: string
          value_impact?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_adjustments_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stock_layers: {
        Row: {
          created_at: string
          id: string
          layer_type: string
          location_name: string
          material_id: string
          material_name: string
          original_grn_no: string | null
          receipt_date: string
          received_qty: number
          reference_id: string | null
          reference_no: string
          remaining_qty: number
          source_location: string | null
          unit_rate: number
          uom: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          layer_type: string
          location_name: string
          material_id: string
          material_name: string
          original_grn_no?: string | null
          receipt_date?: string
          received_qty: number
          reference_id?: string | null
          reference_no: string
          remaining_qty: number
          source_location?: string | null
          unit_rate?: number
          uom: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          layer_type?: string
          location_name?: string
          material_id?: string
          material_name?: string
          original_grn_no?: string | null
          receipt_date?: string
          received_qty?: number
          reference_id?: string | null
          reference_no?: string
          remaining_qty?: number
          source_location?: string | null
          unit_rate?: number
          uom?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_layers_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stock_returns: {
        Row: {
          created_at: string
          id: string
          linked_grn_no: string | null
          linked_po_no: string | null
          location_name: string
          material_id: string
          material_name: string
          project_code: string | null
          quantity: number
          reason: string
          remarks: string | null
          return_date: string
          return_no: string
          return_type: string
          status: string
          uom: string
          vendor_name: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          linked_grn_no?: string | null
          linked_po_no?: string | null
          location_name: string
          material_id: string
          material_name: string
          project_code?: string | null
          quantity: number
          reason: string
          remarks?: string | null
          return_date?: string
          return_no: string
          return_type: string
          status?: string
          uom: string
          vendor_name?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          linked_grn_no?: string | null
          linked_po_no?: string | null
          location_name?: string
          material_id?: string
          material_name?: string
          project_code?: string | null
          quantity?: number
          reason?: string
          remarks?: string | null
          return_date?: string
          return_no?: string
          return_type?: string
          status?: string
          uom?: string
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_returns_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stock_transfers: {
        Row: {
          batch_lot_no: string | null
          created_at: string
          driver_name: string | null
          from_location: string
          id: string
          material_id: string
          material_name: string
          quantity: number
          remarks: string | null
          requested_by: string | null
          status: string
          to_location: string
          transfer_date: string
          transfer_no: string
          uom: string
          vehicle_no: string | null
        }
        Insert: {
          batch_lot_no?: string | null
          created_at?: string
          driver_name?: string | null
          from_location: string
          id?: string
          material_id: string
          material_name: string
          quantity: number
          remarks?: string | null
          requested_by?: string | null
          status?: string
          to_location: string
          transfer_date?: string
          transfer_no: string
          uom: string
          vehicle_no?: string | null
        }
        Update: {
          batch_lot_no?: string | null
          created_at?: string
          driver_name?: string | null
          from_location?: string
          id?: string
          material_id?: string
          material_name?: string
          quantity?: number
          remarks?: string | null
          requested_by?: string | null
          status?: string
          to_location?: string
          transfer_date?: string
          transfer_no?: string
          uom?: string
          vehicle_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_transfers_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_transactions: {
        Row: {
          balance_after: number
          batch_lot_no: string | null
          created_at: string
          id: string
          location_name: string | null
          lot_breakdown: Json | null
          material_id: string
          material_name: string
          notes: string | null
          project_code: string | null
          quantity_delta: number
          reference_id: string | null
          reference_no: string | null
          reference_type: string
          total_value: number | null
          transaction_type: string
          unit_rate: number | null
          uom: string
        }
        Insert: {
          balance_after?: number
          batch_lot_no?: string | null
          created_at?: string
          id?: string
          location_name?: string | null
          lot_breakdown?: Json | null
          material_id: string
          material_name: string
          notes?: string | null
          project_code?: string | null
          quantity_delta: number
          reference_id?: string | null
          reference_no?: string | null
          reference_type?: string
          total_value?: number | null
          transaction_type: string
          unit_rate?: number | null
          uom?: string
        }
        Update: {
          balance_after?: number
          batch_lot_no?: string | null
          created_at?: string
          id?: string
          location_name?: string | null
          lot_breakdown?: Json | null
          material_id?: string
          material_name?: string
          notes?: string | null
          project_code?: string | null
          quantity_delta?: number
          reference_id?: string | null
          reference_no?: string | null
          reference_type?: string
          total_value?: number | null
          transaction_type?: string
          unit_rate?: number | null
          uom?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_transactions_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "inventory_raw_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      item_master: {
        Row: {
          created_at: string
          current_stock: number | null
          hsn_code: string | null
          id: string
          item_category: string | null
          item_name: string
          item_no: string
          item_sub_type: string | null
          item_type: string | null
          item_uom: string | null
          min_level: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          current_stock?: number | null
          hsn_code?: string | null
          id?: string
          item_category?: string | null
          item_name: string
          item_no: string
          item_sub_type?: string | null
          item_type?: string | null
          item_uom?: string | null
          min_level?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_stock?: number | null
          hsn_code?: string | null
          id?: string
          item_category?: string | null
          item_name?: string
          item_no?: string
          item_sub_type?: string | null
          item_type?: string | null
          item_uom?: string | null
          min_level?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      journal_entries: {
        Row: {
          created_at: string
          created_by: string | null
          entry_date: string
          entry_type: string
          id: string
          narration: string | null
          period_id: string | null
          source_document_id: string | null
          source_document_type: string | null
          status: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entry_date: string
          entry_type: string
          id?: string
          narration?: string | null
          period_id?: string | null
          source_document_id?: string | null
          source_document_type?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          narration?: string | null
          period_id?: string | null
          source_document_id?: string | null
          source_document_type?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "fiscal_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          cost_center_id: string | null
          created_at: string
          credit_amount: number
          debit_amount: number
          id: string
          journal_entry_id: string
          production_order_id: string | null
        }
        Insert: {
          account_id: string
          cost_center_id?: string | null
          created_at?: string
          credit_amount?: number
          debit_amount?: number
          id?: string
          journal_entry_id: string
          production_order_id?: string | null
        }
        Update: {
          account_id?: string
          cost_center_id?: string | null
          created_at?: string
          credit_amount?: number
          debit_amount?: number
          id?: string
          journal_entry_id?: string
          production_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      labour_bills: {
        Row: {
          amount: number
          bill_no: string
          conc_amount: number | null
          conc_qty: number | null
          created_at: string | null
          from_date: string
          id: string
          items: Json
          mould_amount: number | null
          mould_qty: number | null
          project_code: string | null
          project_name: string | null
          register_date: string
          status: string
          steel_amount: number | null
          steel_qty: number | null
          subcontractor_code: string
          subcontractor_id: string
          subcontractor_name: string
          to_date: string
          updated_at: string | null
        }
        Insert: {
          amount?: number
          bill_no: string
          conc_amount?: number | null
          conc_qty?: number | null
          created_at?: string | null
          from_date: string
          id: string
          items?: Json
          mould_amount?: number | null
          mould_qty?: number | null
          project_code?: string | null
          project_name?: string | null
          register_date: string
          status?: string
          steel_amount?: number | null
          steel_qty?: number | null
          subcontractor_code: string
          subcontractor_id: string
          subcontractor_name: string
          to_date: string
          updated_at?: string | null
        }
        Update: {
          amount?: number
          bill_no?: string
          conc_amount?: number | null
          conc_qty?: number | null
          created_at?: string | null
          from_date?: string
          id?: string
          items?: Json
          mould_amount?: number | null
          mould_qty?: number | null
          project_code?: string | null
          project_name?: string | null
          register_date?: string
          status?: string
          steel_amount?: number | null
          steel_qty?: number | null
          subcontractor_code?: string
          subcontractor_id?: string
          subcontractor_name?: string
          to_date?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      ledger_accounts: {
        Row: {
          account_code: string
          account_group: string
          account_name: string
          account_type: string | null
          allow_manual_journal: boolean | null
          created_at: string
          id: string
          is_active: boolean | null
          is_control_account: boolean | null
          opening_balance: number | null
          sub_group: string | null
        }
        Insert: {
          account_code: string
          account_group: string
          account_name: string
          account_type?: string | null
          allow_manual_journal?: boolean | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_control_account?: boolean | null
          opening_balance?: number | null
          sub_group?: string | null
        }
        Update: {
          account_code?: string
          account_group?: string
          account_name?: string
          account_type?: string | null
          allow_manual_journal?: boolean | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_control_account?: boolean | null
          opening_balance?: number | null
          sub_group?: string | null
        }
        Relationships: []
      }
      ledger_balances: {
        Row: {
          account_id: string
          closing_balance: number
          opening_balance: number
          period_id: string
          total_credit: number
          total_debit: number
        }
        Insert: {
          account_id: string
          closing_balance?: number
          opening_balance?: number
          period_id: string
          total_credit?: number
          total_debit?: number
        }
        Update: {
          account_id?: string
          closing_balance?: number
          opening_balance?: number
          period_id?: string
          total_credit?: number
          total_debit?: number
        }
        Relationships: [
          {
            foreignKeyName: "ledger_balances_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_balances_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "fiscal_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_master: {
        Row: {
          created_at: string
          id: string
          ledger_code: string
          ledger_group: string | null
          ledger_name: string
          opening_balance: number | null
          status: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          ledger_code: string
          ledger_group?: string | null
          ledger_name: string
          opening_balance?: number | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          ledger_code?: string
          ledger_group?: string | null
          ledger_name?: string
          opening_balance?: number | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      location: {
        Row: {
          created_at: string | null
          id: string
          location_id: string
          location_name: string
          status: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          location_id: string
          location_name: string
          status?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          location_id?: string
          location_name?: string
          status?: string | null
        }
        Relationships: []
      }
      locations: {
        Row: {
          coordinates: string | null
          created_at: string | null
          id: number
          location_code: string
          location_name: string
          status: string | null
          updated_at: string | null
        }
        Insert: {
          coordinates?: string | null
          created_at?: string | null
          id?: number
          location_code: string
          location_name: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          coordinates?: string | null
          created_at?: string | null
          id?: number
          location_code?: string
          location_name?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      nmr: {
        Row: {
          created_at: string | null
          department: string
          password_hash: string
          s_no: number
          salt: string
          updated_at: string | null
          username: string
        }
        Insert: {
          created_at?: string | null
          department: string
          password_hash: string
          s_no?: number
          salt: string
          updated_at?: string | null
          username: string
        }
        Update: {
          created_at?: string | null
          department?: string
          password_hash?: string
          s_no?: number
          salt?: string
          updated_at?: string | null
          username?: string
        }
        Relationships: []
      }
      nmr_attendance: {
        Row: {
          attendance_date: string | null
          break_hrs: number | null
          check_in: string | null
          check_out: string | null
          contractor: string | null
          created_at: string | null
          department: string | null
          dept_in_time: string | null
          dept_out_time: string | null
          emp_code: string | null
          emp_name: string | null
          id: string
          s_no: number | null
          total_hours: number | null
          total_hrs: number | null
          updated_at: string | null
          work_hours: number | null
        }
        Insert: {
          attendance_date?: string | null
          break_hrs?: number | null
          check_in?: string | null
          check_out?: string | null
          contractor?: string | null
          created_at?: string | null
          department?: string | null
          dept_in_time?: string | null
          dept_out_time?: string | null
          emp_code?: string | null
          emp_name?: string | null
          id?: string
          s_no?: number | null
          total_hours?: number | null
          total_hrs?: number | null
          updated_at?: string | null
          work_hours?: number | null
        }
        Update: {
          attendance_date?: string | null
          break_hrs?: number | null
          check_in?: string | null
          check_out?: string | null
          contractor?: string | null
          created_at?: string | null
          department?: string | null
          dept_in_time?: string | null
          dept_out_time?: string | null
          emp_code?: string | null
          emp_name?: string | null
          id?: string
          s_no?: number | null
          total_hours?: number | null
          total_hrs?: number | null
          updated_at?: string | null
          work_hours?: number | null
        }
        Relationships: []
      }
      nmr_labour_bills: {
        Row: {
          accounts_approved_at: string | null
          accounts_approved_by: string | null
          bill_date: string
          bill_no: string
          billing_period_end: string
          billing_period_start: string
          company_address: string | null
          company_gstin: string | null
          company_name: string | null
          contractor_id: string | null
          created_at: string | null
          created_by: string | null
          department: string
          grand_total: number | null
          grand_total_words: string | null
          hr_approved_at: string | null
          hr_approved_by: string | null
          id: string
          items: Json
          net_payable_total: number | null
          other_deductions: Json | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          retention_amount: number | null
          retention_pct: number | null
          round_off: number | null
          status: string
          sub_total: number | null
          subcontractor_address: string | null
          subcontractor_gstin: string | null
          subcontractor_name: string | null
          subcontractor_pan: string | null
          subcontractor_so: string | null
          tds_amount: number | null
          tds_pct: number | null
          total: number | null
          total_other_deductions: number | null
          updated_at: string | null
          work_order_id: string | null
          work_order_no: string | null
        }
        Insert: {
          accounts_approved_at?: string | null
          accounts_approved_by?: string | null
          bill_date: string
          bill_no: string
          billing_period_end: string
          billing_period_start: string
          company_address?: string | null
          company_gstin?: string | null
          company_name?: string | null
          contractor_id?: string | null
          created_at?: string | null
          created_by?: string | null
          department: string
          grand_total?: number | null
          grand_total_words?: string | null
          hr_approved_at?: string | null
          hr_approved_by?: string | null
          id: string
          items?: Json
          net_payable_total?: number | null
          other_deductions?: Json | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          retention_amount?: number | null
          retention_pct?: number | null
          round_off?: number | null
          status?: string
          sub_total?: number | null
          subcontractor_address?: string | null
          subcontractor_gstin?: string | null
          subcontractor_name?: string | null
          subcontractor_pan?: string | null
          subcontractor_so?: string | null
          tds_amount?: number | null
          tds_pct?: number | null
          total?: number | null
          total_other_deductions?: number | null
          updated_at?: string | null
          work_order_id?: string | null
          work_order_no?: string | null
        }
        Update: {
          accounts_approved_at?: string | null
          accounts_approved_by?: string | null
          bill_date?: string
          bill_no?: string
          billing_period_end?: string
          billing_period_start?: string
          company_address?: string | null
          company_gstin?: string | null
          company_name?: string | null
          contractor_id?: string | null
          created_at?: string | null
          created_by?: string | null
          department?: string
          grand_total?: number | null
          grand_total_words?: string | null
          hr_approved_at?: string | null
          hr_approved_by?: string | null
          id?: string
          items?: Json
          net_payable_total?: number | null
          other_deductions?: Json | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          retention_amount?: number | null
          retention_pct?: number | null
          round_off?: number | null
          status?: string
          sub_total?: number | null
          subcontractor_address?: string | null
          subcontractor_gstin?: string | null
          subcontractor_name?: string | null
          subcontractor_pan?: string | null
          subcontractor_so?: string | null
          tds_amount?: number | null
          tds_pct?: number | null
          total?: number | null
          total_other_deductions?: number | null
          updated_at?: string | null
          work_order_id?: string | null
          work_order_no?: string | null
        }
        Relationships: []
      }
      product_enquiries: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          assigned_to: string | null
          city: string | null
          concrete_grade: string | null
          contact_person: string | null
          contact_salutation: string | null
          created_at: string | null
          customer_name: string
          delivery_terms: string | null
          email: string | null
          enquiry_date: string
          enquiry_no: string
          estimated_value: number | null
          gst_amount: number | null
          gst_no: string | null
          id: string
          items_requested: Json | null
          landline: string | null
          mobile: string | null
          notes: string | null
          payment_advance: string | null
          payment_balance: string | null
          pincode: string | null
          priority: string | null
          product_categories: Json | null
          project_name: string | null
          quote_no: string | null
          scope_of_work: Json | null
          site_location: string | null
          source: string | null
          state: string | null
          status: string | null
          steel_grade: string | null
          sub_total: number | null
          target_delivery_date: string | null
          transport_charges: number | null
          updated_at: string | null
          validity: string | null
        }
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          assigned_to?: string | null
          city?: string | null
          concrete_grade?: string | null
          contact_person?: string | null
          contact_salutation?: string | null
          created_at?: string | null
          customer_name: string
          delivery_terms?: string | null
          email?: string | null
          enquiry_date?: string
          enquiry_no: string
          estimated_value?: number | null
          gst_amount?: number | null
          gst_no?: string | null
          id: string
          items_requested?: Json | null
          landline?: string | null
          mobile?: string | null
          notes?: string | null
          payment_advance?: string | null
          payment_balance?: string | null
          pincode?: string | null
          priority?: string | null
          product_categories?: Json | null
          project_name?: string | null
          quote_no?: string | null
          scope_of_work?: Json | null
          site_location?: string | null
          source?: string | null
          state?: string | null
          status?: string | null
          steel_grade?: string | null
          sub_total?: number | null
          target_delivery_date?: string | null
          transport_charges?: number | null
          updated_at?: string | null
          validity?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          assigned_to?: string | null
          city?: string | null
          concrete_grade?: string | null
          contact_person?: string | null
          contact_salutation?: string | null
          created_at?: string | null
          customer_name?: string
          delivery_terms?: string | null
          email?: string | null
          enquiry_date?: string
          enquiry_no?: string
          estimated_value?: number | null
          gst_amount?: number | null
          gst_no?: string | null
          id?: string
          items_requested?: Json | null
          landline?: string | null
          mobile?: string | null
          notes?: string | null
          payment_advance?: string | null
          payment_balance?: string | null
          pincode?: string | null
          priority?: string | null
          product_categories?: Json | null
          project_name?: string | null
          quote_no?: string | null
          scope_of_work?: Json | null
          site_location?: string | null
          source?: string | null
          state?: string | null
          status?: string | null
          steel_grade?: string | null
          sub_total?: number | null
          target_delivery_date?: string | null
          transport_charges?: number | null
          updated_at?: string | null
          validity?: string | null
        }
        Relationships: []
      }
      production_order_elements: {
        Row: {
          created_at: string | null
          element_id: string | null
          id: string
          production_order_id: string | null
        }
        Insert: {
          created_at?: string | null
          element_id?: string | null
          id?: string
          production_order_id?: string | null
        }
        Update: {
          created_at?: string | null
          element_id?: string | null
          id?: string
          production_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_order_elements_element_id_fkey"
            columns: ["element_id"]
            isOneToOne: false
            referencedRelation: "project_elements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_order_elements_production_order_id_fkey"
            columns: ["production_order_id"]
            isOneToOne: false
            referencedRelation: "production_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      production_orders: {
        Row: {
          bay: string | null
          concrete: number | null
          created_at: string
          elements: number | null
          id: string
          po_date: string
          po_no: string
          project: string | null
          status: string
          steel: number | null
        }
        Insert: {
          bay?: string | null
          concrete?: number | null
          created_at?: string
          elements?: number | null
          id?: string
          po_date: string
          po_no: string
          project?: string | null
          status?: string
          steel?: number | null
        }
        Update: {
          bay?: string | null
          concrete?: number | null
          created_at?: string
          elements?: number | null
          id?: string
          po_date?: string
          po_no?: string
          project?: string | null
          status?: string
          steel?: number | null
        }
        Relationships: []
      }
      production_orders_costing: {
        Row: {
          actual_labor_cost: number
          actual_material_cost: number
          actual_overhead_cost: number
          bom_id: string | null
          completed_quantity: number
          created_at: string
          finished_good_id: string
          id: string
          labor_efficiency_variance: number
          material_price_variance: number
          material_usage_variance: number
          order_no: string
          overhead_variance: number
          standard_total_cost: number
          status: string
          target_quantity: number
        }
        Insert: {
          actual_labor_cost?: number
          actual_material_cost?: number
          actual_overhead_cost?: number
          bom_id?: string | null
          completed_quantity?: number
          created_at?: string
          finished_good_id: string
          id?: string
          labor_efficiency_variance?: number
          material_price_variance?: number
          material_usage_variance?: number
          order_no: string
          overhead_variance?: number
          standard_total_cost?: number
          status?: string
          target_quantity: number
        }
        Update: {
          actual_labor_cost?: number
          actual_material_cost?: number
          actual_overhead_cost?: number
          bom_id?: string | null
          completed_quantity?: number
          created_at?: string
          finished_good_id?: string
          id?: string
          labor_efficiency_variance?: number
          material_price_variance?: number
          material_usage_variance?: number
          order_no?: string
          overhead_variance?: number
          standard_total_cost?: number
          status?: string
          target_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_orders_costing_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "bom_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_orders_costing_finished_good_id_fkey"
            columns: ["finished_good_id"]
            isOneToOne: false
            referencedRelation: "item_master"
            referencedColumns: ["id"]
          },
        ]
      }
      project_design_mix_proportions: {
        Row: {
          created_at: string
          id: string
          item: string
          m30: number | null
          m40: number | null
          m50: number | null
          m50_hcs: number | null
          m60: number | null
          m80: number | null
          project_code: string
          unit: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          item: string
          m30?: number | null
          m40?: number | null
          m50?: number | null
          m50_hcs?: number | null
          m60?: number | null
          m80?: number | null
          project_code: string
          unit: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          item?: string
          m30?: number | null
          m40?: number | null
          m50?: number | null
          m50_hcs?: number | null
          m60?: number | null
          m80?: number | null
          project_code?: string
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_elements: {
        Row: {
          casted_date: string | null
          created_at: string
          direction: string | null
          element_group: string | null
          elevation: string | null
          floor: string | null
          id: string
          ifc_guid: string | null
          mark: string
          mould_data: Json | null
          mould_dwg: string | null
          planned_cast_date: string | null
          project_code: string
          status: string | null
          steel_data: Json | null
          steel_dwg: string | null
          sub_type: string | null
          type: string | null
          type_val: string | null
          wo: string | null
          zone: string | null
        }
        Insert: {
          casted_date?: string | null
          created_at?: string
          direction?: string | null
          element_group?: string | null
          elevation?: string | null
          floor?: string | null
          id?: string
          ifc_guid?: string | null
          mark: string
          mould_data?: Json | null
          mould_dwg?: string | null
          planned_cast_date?: string | null
          project_code: string
          status?: string | null
          steel_data?: Json | null
          steel_dwg?: string | null
          sub_type?: string | null
          type?: string | null
          type_val?: string | null
          wo?: string | null
          zone?: string | null
        }
        Update: {
          casted_date?: string | null
          created_at?: string
          direction?: string | null
          element_group?: string | null
          elevation?: string | null
          floor?: string | null
          id?: string
          ifc_guid?: string | null
          mark?: string
          mould_data?: Json | null
          mould_dwg?: string | null
          planned_cast_date?: string | null
          project_code?: string
          status?: string | null
          steel_data?: Json | null
          steel_dwg?: string | null
          sub_type?: string | null
          type?: string | null
          type_val?: string | null
          wo?: string | null
          zone?: string | null
        }
        Relationships: []
      }
      project_elements_backup: {
        Row: {
          casted_date: string | null
          created_at: string | null
          direction: string | null
          element_group: string | null
          elevation: string | null
          floor: string | null
          id: string | null
          ifc_guid: string | null
          mark: string | null
          mould_data: Json | null
          mould_dwg: string | null
          planned_cast_date: string | null
          project_code: string | null
          status: string | null
          steel_data: Json | null
          steel_dwg: string | null
          sub_type: string | null
          type: string | null
          type_val: string | null
          wo: string | null
          zone: string | null
        }
        Insert: {
          casted_date?: string | null
          created_at?: string | null
          direction?: string | null
          element_group?: string | null
          elevation?: string | null
          floor?: string | null
          id?: string | null
          ifc_guid?: string | null
          mark?: string | null
          mould_data?: Json | null
          mould_dwg?: string | null
          planned_cast_date?: string | null
          project_code?: string | null
          status?: string | null
          steel_data?: Json | null
          steel_dwg?: string | null
          sub_type?: string | null
          type?: string | null
          type_val?: string | null
          wo?: string | null
          zone?: string | null
        }
        Update: {
          casted_date?: string | null
          created_at?: string | null
          direction?: string | null
          element_group?: string | null
          elevation?: string | null
          floor?: string | null
          id?: string | null
          ifc_guid?: string | null
          mark?: string | null
          mould_data?: Json | null
          mould_dwg?: string | null
          planned_cast_date?: string | null
          project_code?: string | null
          status?: string | null
          steel_data?: Json | null
          steel_dwg?: string | null
          sub_type?: string | null
          type?: string | null
          type_val?: string | null
          wo?: string | null
          zone?: string | null
        }
        Relationships: []
      }
      project_master: {
        Row: {
          created_at: string
          factory_costcentre: string | null
          id: string
          location: string | null
          project_code: string
          project_name: string
          site_costcentre: string | null
          status: string | null
          tender_amount: number
        }
        Insert: {
          created_at?: string
          factory_costcentre?: string | null
          id?: string
          location?: string | null
          project_code: string
          project_name: string
          site_costcentre?: string | null
          status?: string | null
          tender_amount?: number
        }
        Update: {
          created_at?: string
          factory_costcentre?: string | null
          id?: string
          location?: string | null
          project_code?: string
          project_name?: string
          site_costcentre?: string | null
          status?: string | null
          tender_amount?: number
        }
        Relationships: []
      }
      project_production_rates: {
        Row: {
          concrete_rate: number
          mould_rate: number
          mould_rates: Json
          project_code: string
          project_id: string | null
          project_name: string | null
          steel_rate: number
          updated_at: string | null
        }
        Insert: {
          concrete_rate?: number
          mould_rate?: number
          mould_rates?: Json
          project_code: string
          project_id?: string | null
          project_name?: string | null
          steel_rate?: number
          updated_at?: string | null
        }
        Update: {
          concrete_rate?: number
          mould_rate?: number
          mould_rates?: Json
          project_code?: string
          project_id?: string | null
          project_name?: string | null
          steel_rate?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      project_rate_analysis: {
        Row: {
          additional_costs: Json | null
          concrete: number | null
          concrete_revised: number | null
          consumables: number | null
          consumables_revised: number | null
          created_at: string
          element_name: string
          execution_history: Json | null
          grade: string | null
          hcs_labour: number | null
          hcs_labour_revised: number | null
          hcs_machinery: number | null
          hcs_machinery_revised: number | null
          id: string
          labour: number | null
          labour_revised: number | null
          margin: number | null
          margin_revised: number | null
          plant_machinery: number | null
          plant_machinery_revised: number | null
          project_id: string | null
          rebar_density: number | null
          steel: number | null
          steel_revised: number | null
          strands: number | null
          strands_density: number | null
          strands_revised: number | null
        }
        Insert: {
          additional_costs?: Json | null
          concrete?: number | null
          concrete_revised?: number | null
          consumables?: number | null
          consumables_revised?: number | null
          created_at?: string
          element_name: string
          execution_history?: Json | null
          grade?: string | null
          hcs_labour?: number | null
          hcs_labour_revised?: number | null
          hcs_machinery?: number | null
          hcs_machinery_revised?: number | null
          id?: string
          labour?: number | null
          labour_revised?: number | null
          margin?: number | null
          margin_revised?: number | null
          plant_machinery?: number | null
          plant_machinery_revised?: number | null
          project_id?: string | null
          rebar_density?: number | null
          steel?: number | null
          steel_revised?: number | null
          strands?: number | null
          strands_density?: number | null
          strands_revised?: number | null
        }
        Update: {
          additional_costs?: Json | null
          concrete?: number | null
          concrete_revised?: number | null
          consumables?: number | null
          consumables_revised?: number | null
          created_at?: string
          element_name?: string
          execution_history?: Json | null
          grade?: string | null
          hcs_labour?: number | null
          hcs_labour_revised?: number | null
          hcs_machinery?: number | null
          hcs_machinery_revised?: number | null
          id?: string
          labour?: number | null
          labour_revised?: number | null
          margin?: number | null
          margin_revised?: number | null
          plant_machinery?: number | null
          plant_machinery_revised?: number | null
          project_id?: string | null
          rebar_density?: number | null
          steel?: number | null
          steel_revised?: number | null
          strands?: number | null
          strands_density?: number | null
          strands_revised?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "project_rate_analysis_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      project_rate_revisions: {
        Row: {
          additional_costs: Json | null
          concrete_revised: number | null
          consumables_revised: number | null
          created_at: string
          effective_date: string
          element_name: string
          hcs_labour_revised: number | null
          hcs_machinery_revised: number | null
          id: string
          labour_revised: number | null
          margin_revised: number | null
          plant_machinery_revised: number | null
          project_id: string | null
          steel_revised: number | null
          strands_revised: number | null
        }
        Insert: {
          additional_costs?: Json | null
          concrete_revised?: number | null
          consumables_revised?: number | null
          created_at?: string
          effective_date?: string
          element_name: string
          hcs_labour_revised?: number | null
          hcs_machinery_revised?: number | null
          id?: string
          labour_revised?: number | null
          margin_revised?: number | null
          plant_machinery_revised?: number | null
          project_id?: string | null
          steel_revised?: number | null
          strands_revised?: number | null
        }
        Update: {
          additional_costs?: Json | null
          concrete_revised?: number | null
          consumables_revised?: number | null
          created_at?: string
          effective_date?: string
          element_name?: string
          hcs_labour_revised?: number | null
          hcs_machinery_revised?: number | null
          id?: string
          labour_revised?: number | null
          margin_revised?: number | null
          plant_machinery_revised?: number | null
          project_id?: string | null
          steel_revised?: number | null
          strands_revised?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "project_rate_revisions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      project_raw_material_rates: {
        Row: {
          created_at: string
          id: string
          item: string
          project_code: string
          rate: number | null
          unit: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          item: string
          project_code: string
          rate?: number | null
          unit: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          item?: string
          project_code?: string
          rate?: number | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      purchase_bill_allocations: {
        Row: {
          allocated_amount: number
          allocation_date: string
          created_at: string | null
          id: string
          invoice_id: string
          invoice_number: string
          payment_voucher_id: string | null
          payment_voucher_no: string | null
          reference_no: string | null
          remarks: string | null
          vendor_id: string | null
          vendor_name: string
        }
        Insert: {
          allocated_amount?: number
          allocation_date?: string
          created_at?: string | null
          id: string
          invoice_id: string
          invoice_number: string
          payment_voucher_id?: string | null
          payment_voucher_no?: string | null
          reference_no?: string | null
          remarks?: string | null
          vendor_id?: string | null
          vendor_name: string
        }
        Update: {
          allocated_amount?: number
          allocation_date?: string
          created_at?: string | null
          id?: string
          invoice_id?: string
          invoice_number?: string
          payment_voucher_id?: string | null
          payment_voucher_no?: string | null
          reference_no?: string | null
          remarks?: string | null
          vendor_id?: string | null
          vendor_name?: string
        }
        Relationships: []
      }
      purchase_credit_debit_notes: {
        Row: {
          cgst_amount: number | null
          created_at: string | null
          id: string
          igst_amount: number | null
          invoice_id: string | null
          invoice_number: string
          items: Json | null
          note_date: string
          note_no: string
          note_type: string
          po_number: string | null
          reason: string
          remarks: string | null
          sgst_amount: number | null
          status: string
          taxable_amount: number
          total_amount: number
          updated_at: string | null
          vendor_id: string | null
          vendor_name: string
        }
        Insert: {
          cgst_amount?: number | null
          created_at?: string | null
          id: string
          igst_amount?: number | null
          invoice_id?: string | null
          invoice_number: string
          items?: Json | null
          note_date: string
          note_no: string
          note_type: string
          po_number?: string | null
          reason: string
          remarks?: string | null
          sgst_amount?: number | null
          status?: string
          taxable_amount?: number
          total_amount?: number
          updated_at?: string | null
          vendor_id?: string | null
          vendor_name: string
        }
        Update: {
          cgst_amount?: number | null
          created_at?: string | null
          id?: string
          igst_amount?: number | null
          invoice_id?: string | null
          invoice_number?: string
          items?: Json | null
          note_date?: string
          note_no?: string
          note_type?: string
          po_number?: string | null
          reason?: string
          remarks?: string | null
          sgst_amount?: number | null
          status?: string
          taxable_amount?: number
          total_amount?: number
          updated_at?: string | null
          vendor_id?: string | null
          vendor_name?: string
        }
        Relationships: []
      }
      purchase_invoices: {
        Row: {
          created_at: string
          due_date: string | null
          grn_ids: string[] | null
          id: string
          invoice_amount: number
          invoice_file_name: string | null
          invoice_file_url: string | null
          invoice_number: string
          invoice_quantity: number
          invoice_rate: number
          irn_number: string | null
          items: Json | null
          journal_entry_id: string | null
          payment_terms: string | null
          po_id: string | null
          po_number: string | null
          qr_data: string | null
          status: string
          taxable_subtotal: number | null
          tolerance_check: string
          total_cgst: number | null
          total_igst: number | null
          total_sgst: number | null
          vendor_gst: string | null
          vendor_id: string | null
          vendor_name: string | null
          weighbridge_variance_percent: number
        }
        Insert: {
          created_at?: string
          due_date?: string | null
          grn_ids?: string[] | null
          id?: string
          invoice_amount: number
          invoice_file_name?: string | null
          invoice_file_url?: string | null
          invoice_number: string
          invoice_quantity: number
          invoice_rate: number
          irn_number?: string | null
          items?: Json | null
          journal_entry_id?: string | null
          payment_terms?: string | null
          po_id?: string | null
          po_number?: string | null
          qr_data?: string | null
          status?: string
          taxable_subtotal?: number | null
          tolerance_check: string
          total_cgst?: number | null
          total_igst?: number | null
          total_sgst?: number | null
          vendor_gst?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
          weighbridge_variance_percent?: number
        }
        Update: {
          created_at?: string
          due_date?: string | null
          grn_ids?: string[] | null
          id?: string
          invoice_amount?: number
          invoice_file_name?: string | null
          invoice_file_url?: string | null
          invoice_number?: string
          invoice_quantity?: number
          invoice_rate?: number
          irn_number?: string | null
          items?: Json | null
          journal_entry_id?: string | null
          payment_terms?: string | null
          po_id?: string | null
          po_number?: string | null
          qr_data?: string | null
          status?: string
          taxable_subtotal?: number | null
          tolerance_check?: string
          total_cgst?: number | null
          total_igst?: number | null
          total_sgst?: number | null
          vendor_gst?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
          weighbridge_variance_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_lines: {
        Row: {
          created_at: string
          delivery_location: string | null
          id: string
          item_code: string
          ordered_quantity: number | null
          po_id: string
          rate: number
          required_date: string | null
          specification: string | null
          uom: string
        }
        Insert: {
          created_at?: string
          delivery_location?: string | null
          id?: string
          item_code: string
          ordered_quantity?: number | null
          po_id: string
          rate: number
          required_date?: string | null
          specification?: string | null
          uom: string
        }
        Update: {
          created_at?: string
          delivery_location?: string | null
          id?: string
          item_code?: string
          ordered_quantity?: number | null
          po_id?: string
          rate?: number
          required_date?: string | null
          specification?: string | null
          uom?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_lines_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          created_at: string
          id: string
          po_number: string
          rate_contract_ref: string | null
          status: string
          vendor_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          po_number: string
          rate_contract_ref?: string | null
          status?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          po_number?: string
          rate_contract_ref?: string | null
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_rate_contract_ref_fkey"
            columns: ["rate_contract_ref"]
            isOneToOne: false
            referencedRelation: "vendor_rate_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_history: {
        Row: {
          category: string
          created_at: string
          effective_date: string
          id: string
          name: string
          rate: number
        }
        Insert: {
          category: string
          created_at?: string
          effective_date?: string
          id?: string
          name: string
          rate: number
        }
        Update: {
          category?: string
          created_at?: string
          effective_date?: string
          id?: string
          name?: string
          rate?: number
        }
        Relationships: []
      }
      rate_masters: {
        Row: {
          category: string
          created_at: string
          id: string
          name: string
          rate: number
          unit: string
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          name: string
          rate?: number
          unit: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          name?: string
          rate?: number
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      revit_sync_batches: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          designer_name: string | null
          element_payload: Json
          id: string
          model_name: string
          revision: string | null
          revit_version: string | null
          status: string | null
          target_project_code: string | null
          total_elements: number | null
          total_volume_m3: number | null
          total_weight_ton: number | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          designer_name?: string | null
          element_payload: Json
          id?: string
          model_name: string
          revision?: string | null
          revit_version?: string | null
          status?: string | null
          target_project_code?: string | null
          total_elements?: number | null
          total_volume_m3?: number | null
          total_weight_ton?: number | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          designer_name?: string | null
          element_payload?: Json
          id?: string
          model_name?: string
          revision?: string | null
          revit_version?: string | null
          status?: string | null
          target_project_code?: string | null
          total_elements?: number | null
          total_volume_m3?: number | null
          total_weight_ton?: number | null
        }
        Relationships: []
      }
      routing_operations: {
        Row: {
          bom_id: string
          cost_center_id: string | null
          created_at: string
          id: string
          operation_name: string
          operation_sequence: number
          standard_labor_hours: number
          standard_labor_rate: number
          standard_overhead_rate: number
          total_operation_cost: number
        }
        Insert: {
          bom_id: string
          cost_center_id?: string | null
          created_at?: string
          id?: string
          operation_name: string
          operation_sequence: number
          standard_labor_hours?: number
          standard_labor_rate?: number
          standard_overhead_rate?: number
          total_operation_cost?: number
        }
        Update: {
          bom_id?: string
          cost_center_id?: string | null
          created_at?: string
          id?: string
          operation_name?: string
          operation_sequence?: number
          standard_labor_hours?: number
          standard_labor_rate?: number
          standard_overhead_rate?: number
          total_operation_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "routing_operations_bom_id_fkey"
            columns: ["bom_id"]
            isOneToOne: false
            referencedRelation: "bom_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_operations_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
        ]
      }
      salary_records: {
        Row: {
          basic: number
          created_at: string
          deductions_snapshot: Json
          earnings_snapshot: Json
          employee_id: string
          employee_type: string
          gross_salary: number
          hra: number
          id: string
          leave_deduction: number
          lop_days: number | null
          month: number
          net_salary: number
          notes: string | null
          other_deductions: number
          paid_at: string | null
          paid_by: string | null
          paid_days: number | null
          pf_amount: number
          status: string
          tax_amount: number
          updated_at: string
          year: number
        }
        Insert: {
          basic?: number
          created_at?: string
          deductions_snapshot?: Json
          earnings_snapshot?: Json
          employee_id: string
          employee_type?: string
          gross_salary?: number
          hra?: number
          id?: string
          leave_deduction?: number
          lop_days?: number | null
          month: number
          net_salary?: number
          notes?: string | null
          other_deductions?: number
          paid_at?: string | null
          paid_by?: string | null
          paid_days?: number | null
          pf_amount?: number
          status?: string
          tax_amount?: number
          updated_at?: string
          year: number
        }
        Update: {
          basic?: number
          created_at?: string
          deductions_snapshot?: Json
          earnings_snapshot?: Json
          employee_id?: string
          employee_type?: string
          gross_salary?: number
          hra?: number
          id?: string
          leave_deduction?: number
          lop_days?: number | null
          month?: number
          net_salary?: number
          notes?: string | null
          other_deductions?: number
          paid_at?: string | null
          paid_by?: string | null
          paid_days?: number | null
          pf_amount?: number
          status?: string
          tax_amount?: number
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      sales_enquiries: {
        Row: {
          contact_person: string | null
          created_at: string
          customer_name: string
          email: string | null
          enquiry_date: string
          enquiry_no: string
          estimated_value: number
          id: string
          location: string | null
          owner_id: string | null
          phone: string | null
          product_type: string | null
          requirement_details: string | null
          source: string | null
          status: string
          updated_at: string
        }
        Insert: {
          contact_person?: string | null
          created_at?: string
          customer_name: string
          email?: string | null
          enquiry_date?: string
          enquiry_no: string
          estimated_value?: number
          id?: string
          location?: string | null
          owner_id?: string | null
          phone?: string | null
          product_type?: string | null
          requirement_details?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          contact_person?: string | null
          created_at?: string
          customer_name?: string
          email?: string | null
          enquiry_date?: string
          enquiry_no?: string
          estimated_value?: number
          id?: string
          location?: string | null
          owner_id?: string | null
          phone?: string | null
          product_type?: string | null
          requirement_details?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sales_invoices: {
        Row: {
          amount_received: number
          created_at: string
          customer_name: string
          due_date: string | null
          id: string
          invoice_amount: number
          invoice_date: string
          invoice_no: string
          notes: string | null
          owner_id: string | null
          paid_on: string | null
          payment_status: string
          quote_id: string | null
          sent_on: string | null
          status: string
          tax_amount: number
          total_amount: number
          updated_at: string
        }
        Insert: {
          amount_received?: number
          created_at?: string
          customer_name: string
          due_date?: string | null
          id?: string
          invoice_amount?: number
          invoice_date?: string
          invoice_no: string
          notes?: string | null
          owner_id?: string | null
          paid_on?: string | null
          payment_status?: string
          quote_id?: string | null
          sent_on?: string | null
          status?: string
          tax_amount?: number
          total_amount?: number
          updated_at?: string
        }
        Update: {
          amount_received?: number
          created_at?: string
          customer_name?: string
          due_date?: string | null
          id?: string
          invoice_amount?: number
          invoice_date?: string
          invoice_no?: string
          notes?: string | null
          owner_id?: string | null
          paid_on?: string | null
          payment_status?: string
          quote_id?: string | null
          sent_on?: string | null
          status?: string
          tax_amount?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoices_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "sales_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_order_documents: {
        Row: {
          category: string
          contact_person: string | null
          converted_ref_no: string | null
          created_at: string | null
          customer_name: string
          document_date: string | null
          document_ref_no: string | null
          email: string | null
          file_data_url: string | null
          file_name: string
          file_size_kb: number | null
          file_type: string
          id: string
          notes: string | null
          phone: string | null
          project_code: string | null
          project_title: string | null
          quotation_id: string | null
          quote_no: string
          quoted_amount: number | null
          status: string
          sub_type: string
          title: string
          updated_at: string | null
          uploaded_by: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          category: string
          contact_person?: string | null
          converted_ref_no?: string | null
          created_at?: string | null
          customer_name: string
          document_date?: string | null
          document_ref_no?: string | null
          email?: string | null
          file_data_url?: string | null
          file_name: string
          file_size_kb?: number | null
          file_type?: string
          id?: string
          notes?: string | null
          phone?: string | null
          project_code?: string | null
          project_title?: string | null
          quotation_id?: string | null
          quote_no: string
          quoted_amount?: number | null
          status?: string
          sub_type: string
          title: string
          updated_at?: string | null
          uploaded_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          category?: string
          contact_person?: string | null
          converted_ref_no?: string | null
          created_at?: string | null
          customer_name?: string
          document_date?: string | null
          document_ref_no?: string | null
          email?: string | null
          file_data_url?: string | null
          file_name?: string
          file_size_kb?: number | null
          file_type?: string
          id?: string
          notes?: string | null
          phone?: string | null
          project_code?: string | null
          project_title?: string | null
          quotation_id?: string | null
          quote_no?: string
          quoted_amount?: number | null
          status?: string
          sub_type?: string
          title?: string
          updated_at?: string | null
          uploaded_by?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      sales_quotes: {
        Row: {
          conversion_type: string
          converted_on: string | null
          converted_ref_no: string | null
          created_at: string
          customer_name: string
          enquiry_id: string | null
          id: string
          notes: string | null
          owner_id: string | null
          quote_amount: number
          quote_date: string
          quote_no: string
          sent_on: string | null
          status: string
          tax_percent: number
          total_amount: number
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          conversion_type?: string
          converted_on?: string | null
          converted_ref_no?: string | null
          created_at?: string
          customer_name: string
          enquiry_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          quote_amount?: number
          quote_date?: string
          quote_no: string
          sent_on?: string | null
          status?: string
          tax_percent?: number
          total_amount?: number
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          conversion_type?: string
          converted_on?: string | null
          converted_ref_no?: string | null
          created_at?: string
          customer_name?: string
          enquiry_id?: string | null
          id?: string
          notes?: string | null
          owner_id?: string | null
          quote_amount?: number
          quote_date?: string
          quote_no?: string
          sent_on?: string | null
          status?: string
          tax_percent?: number
          total_amount?: number
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_quotes_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "sales_enquiries"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_accounting_heads: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_daily_cash_book: {
        Row: {
          accounting_head_id: string | null
          amount_cr: number
          amount_dt: number
          contractor_id: string | null
          cost_centre_id: string | null
          created_at: string
          date: string
          id: string
          internal_party_ref: string | null
          remarks: string | null
          site_id: string
          supplier_id: string | null
          updated_at: string
          voucher_no: string | null
        }
        Insert: {
          accounting_head_id?: string | null
          amount_cr?: number
          amount_dt?: number
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date: string
          id?: string
          internal_party_ref?: string | null
          remarks?: string | null
          site_id: string
          supplier_id?: string | null
          updated_at?: string
          voucher_no?: string | null
        }
        Update: {
          accounting_head_id?: string | null
          amount_cr?: number
          amount_dt?: number
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          id?: string
          internal_party_ref?: string | null
          remarks?: string | null
          site_id?: string
          supplier_id?: string | null
          updated_at?: string
          voucher_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_cash_book_accounting_head_id_fkey"
            columns: ["accounting_head_id"]
            isOneToOne: false
            referencedRelation: "site_daily_accounting_heads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "site_daily_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_designations: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_daily_inward_log: {
        Row: {
          amount: number | null
          cost_centre_id: string | null
          created_at: string
          date: string
          dc_no: string | null
          driver_name: string | null
          from_site_id: string | null
          id: string
          item_id: string | null
          qty: number
          rate: number
          received_by: string | null
          remarks: string | null
          site_id: string
          updated_at: string
          vehicle_no: string | null
        }
        Insert: {
          amount?: number | null
          cost_centre_id?: string | null
          created_at?: string
          date: string
          dc_no?: string | null
          driver_name?: string | null
          from_site_id?: string | null
          id?: string
          item_id?: string | null
          qty?: number
          rate?: number
          received_by?: string | null
          remarks?: string | null
          site_id: string
          updated_at?: string
          vehicle_no?: string | null
        }
        Update: {
          amount?: number | null
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          dc_no?: string | null
          driver_name?: string | null
          from_site_id?: string | null
          id?: string
          item_id?: string | null
          qty?: number
          rate?: number
          received_by?: string | null
          remarks?: string | null
          site_id?: string
          updated_at?: string
          vehicle_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_inward_log_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_inward_log_from_site_id_fkey"
            columns: ["from_site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_inward_log_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "site_daily_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_inward_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_items: {
        Row: {
          active: boolean
          category: string
          created_at: string
          default_rate_unit: number
          id: string
          item_name: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          category: string
          created_at?: string
          default_rate_unit?: number
          id?: string
          item_name: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          default_rate_unit?: number
          id?: string
          item_name?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_items_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "site_daily_units"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_machinery: {
        Row: {
          active: boolean
          billing_type: string
          created_at: string
          id: string
          machinery_type: string
          monthly_rate: number
          no_of_billing_units_per_month: number
          rate_per_billing_unit: number | null
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          billing_type: string
          created_at?: string
          id?: string
          machinery_type: string
          monthly_rate?: number
          no_of_billing_units_per_month?: number
          rate_per_billing_unit?: number | null
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          billing_type?: string
          created_at?: string
          id?: string
          machinery_type?: string
          monthly_rate?: number
          no_of_billing_units_per_month?: number
          rate_per_billing_unit?: number | null
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_machinery_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_machinery_logs: {
        Row: {
          amount: number | null
          close_time: string
          cost_centre_id: string | null
          created_at: string
          date: string
          id: string
          machinery_id: string | null
          machinery_supplier_id: string | null
          qty: number
          rate: number
          site_id: string
          start_time: string
          updated_at: string
          wo_id: string | null
          wo_line_id: string | null
        }
        Insert: {
          amount?: number | null
          close_time: string
          cost_centre_id?: string | null
          created_at?: string
          date: string
          id?: string
          machinery_id?: string | null
          machinery_supplier_id?: string | null
          qty?: number
          rate?: number
          site_id: string
          start_time: string
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
        }
        Update: {
          amount?: number | null
          close_time?: string
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          id?: string
          machinery_id?: string | null
          machinery_supplier_id?: string | null
          qty?: number
          rate?: number
          site_id?: string
          start_time?: string
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_machinery_logs_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_machinery_logs_machinery_id_fkey"
            columns: ["machinery_id"]
            isOneToOne: false
            referencedRelation: "site_daily_machinery"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_machinery_logs_machinery_supplier_id_fkey"
            columns: ["machinery_supplier_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_machinery_logs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_machinery_logs_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_machinery_logs_wo_line_id_fkey"
            columns: ["wo_line_id"]
            isOneToOne: false
            referencedRelation: "work_order_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_nmr_labour: {
        Row: {
          active: boolean
          contractor_id: string | null
          created_at: string
          designation_id: string | null
          id: string
          rate_8hrs: number
          rate_hr: number | null
          updated_at: string
          worker_name: string
        }
        Insert: {
          active?: boolean
          contractor_id?: string | null
          created_at?: string
          designation_id?: string | null
          id?: string
          rate_8hrs?: number
          rate_hr?: number | null
          updated_at?: string
          worker_name: string
        }
        Update: {
          active?: boolean
          contractor_id?: string | null
          created_at?: string
          designation_id?: string | null
          id?: string
          rate_8hrs?: number
          rate_hr?: number | null
          updated_at?: string
          worker_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_nmr_labour_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_labour_designation_id_fkey"
            columns: ["designation_id"]
            isOneToOne: false
            referencedRelation: "site_daily_designations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_nmr_reports: {
        Row: {
          amount: number | null
          close_time: string
          contractor_id: string | null
          cost_centre_id: string | null
          created_at: string
          date: string
          id: string
          qty: number
          rate: number
          site_id: string
          start_time: string
          type_of_work: string | null
          updated_at: string
          wo_id: string | null
          wo_line_id: string | null
          worker_id: string | null
        }
        Insert: {
          amount?: number | null
          close_time: string
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date: string
          id?: string
          qty?: number
          rate?: number
          site_id: string
          start_time: string
          type_of_work?: string | null
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
          worker_id?: string | null
        }
        Update: {
          amount?: number | null
          close_time?: string
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          id?: string
          qty?: number
          rate?: number
          site_id?: string
          start_time?: string
          type_of_work?: string | null
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_nmr_reports_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_reports_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_reports_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_reports_wo_line_id_fkey"
            columns: ["wo_line_id"]
            isOneToOne: false
            referencedRelation: "work_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_nmr_reports_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "site_daily_nmr_labour"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_purchases: {
        Row: {
          amount: number | null
          amount_paid: number
          balance_to_pay: number | null
          cost_centre_id: string | null
          created_at: string
          date: string
          dc_details: string | null
          id: string
          item_id: string | null
          payment_type: string
          qty: number
          rate: number
          remarks: string | null
          site_id: string
          supplier_id: string | null
          updated_at: string
          wo_id: string | null
          wo_line_id: string | null
        }
        Insert: {
          amount?: number | null
          amount_paid?: number
          balance_to_pay?: number | null
          cost_centre_id?: string | null
          created_at?: string
          date: string
          dc_details?: string | null
          id?: string
          item_id?: string | null
          payment_type: string
          qty?: number
          rate?: number
          remarks?: string | null
          site_id: string
          supplier_id?: string | null
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
        }
        Update: {
          amount?: number | null
          amount_paid?: number
          balance_to_pay?: number | null
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          dc_details?: string | null
          id?: string
          item_id?: string | null
          payment_type?: string
          qty?: number
          rate?: number
          remarks?: string | null
          site_id?: string
          supplier_id?: string | null
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_purchases_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_purchases_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "site_daily_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_purchases_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "site_daily_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_purchases_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_purchases_wo_line_id_fkey"
            columns: ["wo_line_id"]
            isOneToOne: false
            referencedRelation: "work_order_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_rate_reports: {
        Row: {
          amount: number | null
          contractor_id: string | null
          cost_centre_id: string | null
          created_at: string
          date: string
          id: string
          qty: number
          rate: number
          rate_id: string | null
          site_id: string
          updated_at: string
          wo_id: string | null
          wo_line_id: string | null
          worker_id: string | null
        }
        Insert: {
          amount?: number | null
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date: string
          id?: string
          qty?: number
          rate?: number
          rate_id?: string | null
          site_id: string
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
          worker_id?: string | null
        }
        Update: {
          amount?: number | null
          contractor_id?: string | null
          cost_centre_id?: string | null
          created_at?: string
          date?: string
          id?: string
          qty?: number
          rate?: number
          rate_id?: string | null
          site_id?: string
          updated_at?: string
          wo_id?: string | null
          wo_line_id?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_rate_reports_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_cost_centre_id_fkey"
            columns: ["cost_centre_id"]
            isOneToOne: false
            referencedRelation: "cost_centre_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_rate_id_fkey"
            columns: ["rate_id"]
            isOneToOne: false
            referencedRelation: "site_daily_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_wo_line_id_fkey"
            columns: ["wo_line_id"]
            isOneToOne: false
            referencedRelation: "work_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_rate_reports_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "site_daily_nmr_labour"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_rates: {
        Row: {
          active: boolean
          created_at: string
          id: string
          rate_unit: number
          type_of_work: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          rate_unit?: number
          type_of_work: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          rate_unit?: number
          type_of_work?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_rates_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "site_daily_units"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_reports: {
        Row: {
          created_at: string
          date: string
          elements_erected: number
          id: string
          site_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          date: string
          elements_erected?: number
          id?: string
          site_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          elements_erected?: number
          id?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_site_engineers: {
        Row: {
          site_id: string
          user_id: string
        }
        Insert: {
          site_id: string
          user_id: string
        }
        Update: {
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_site_engineers_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_store_issues: {
        Row: {
          amount: number | null
          created_at: string
          date: string
          id: string
          issued_to_contractor_id: string | null
          issued_to_site_id: string | null
          issued_to_worker_id: string | null
          item_id: string | null
          qty: number
          rate: number
          site_id: string
          updated_at: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          date: string
          id?: string
          issued_to_contractor_id?: string | null
          issued_to_site_id?: string | null
          issued_to_worker_id?: string | null
          item_id?: string | null
          qty?: number
          rate?: number
          site_id: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          date?: string
          id?: string
          issued_to_contractor_id?: string | null
          issued_to_site_id?: string | null
          issued_to_worker_id?: string | null
          item_id?: string | null
          qty?: number
          rate?: number
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_store_issues_issued_to_contractor_id_fkey"
            columns: ["issued_to_contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_store_issues_issued_to_site_id_fkey"
            columns: ["issued_to_site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_store_issues_issued_to_worker_id_fkey"
            columns: ["issued_to_worker_id"]
            isOneToOne: false
            referencedRelation: "site_daily_nmr_labour"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_store_issues_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "site_daily_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_store_issues_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_suppliers: {
        Row: {
          account_number: string | null
          active: boolean
          address: string | null
          bank_name: string | null
          branch: string | null
          city: string | null
          company_name: string | null
          created_at: string
          credit_limit: number | null
          email: string | null
          gst_details: string | null
          gst_no: string | null
          id: string
          ifsc_code: string | null
          mobile: string | null
          name: string
          pan_no: string | null
          payment_terms: string | null
          pincode: string | null
          remarks: string | null
          state: string | null
          status: string | null
          updated_at: string
          vendor_id: string | null
          vendor_name: string | null
          vendor_type: string | null
        }
        Insert: {
          account_number?: string | null
          active?: boolean
          address?: string | null
          bank_name?: string | null
          branch?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          credit_limit?: number | null
          email?: string | null
          gst_details?: string | null
          gst_no?: string | null
          id?: string
          ifsc_code?: string | null
          mobile?: string | null
          name: string
          pan_no?: string | null
          payment_terms?: string | null
          pincode?: string | null
          remarks?: string | null
          state?: string | null
          status?: string | null
          updated_at?: string
          vendor_id?: string | null
          vendor_name?: string | null
          vendor_type?: string | null
        }
        Update: {
          account_number?: string | null
          active?: boolean
          address?: string | null
          bank_name?: string | null
          branch?: string | null
          city?: string | null
          company_name?: string | null
          created_at?: string
          credit_limit?: number | null
          email?: string | null
          gst_details?: string | null
          gst_no?: string | null
          id?: string
          ifsc_code?: string | null
          mobile?: string | null
          name?: string
          pan_no?: string | null
          payment_terms?: string | null
          pincode?: string | null
          remarks?: string | null
          state?: string | null
          status?: string | null
          updated_at?: string
          vendor_id?: string | null
          vendor_name?: string | null
          vendor_type?: string | null
        }
        Relationships: []
      }
      site_daily_units: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_master: {
        Row: {
          active: boolean
          created_at: string
          id: string
          location: string | null
          name: string
          status: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          location?: string | null
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          location?: string | null
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      standard_product_library: {
        Row: {
          capacity_litres: number | null
          category: string
          code: string
          concrete_grade: string | null
          created_at: string | null
          default_description: string | null
          dimensions: string | null
          features: string | null
          hsn_sac: string | null
          id: string
          load_rating: string | null
          mould_data: Json | null
          name: string
          price: number
          rate_type: string | null
          specs: Json | null
          steel_data: Json | null
          steel_weight: number | null
          sub_category: string | null
          surface_area: number | null
          unit: string
          updated_at: string | null
          volume: number | null
          weight: string | null
        }
        Insert: {
          capacity_litres?: number | null
          category: string
          code: string
          concrete_grade?: string | null
          created_at?: string | null
          default_description?: string | null
          dimensions?: string | null
          features?: string | null
          hsn_sac?: string | null
          id: string
          load_rating?: string | null
          mould_data?: Json | null
          name: string
          price?: number
          rate_type?: string | null
          specs?: Json | null
          steel_data?: Json | null
          steel_weight?: number | null
          sub_category?: string | null
          surface_area?: number | null
          unit?: string
          updated_at?: string | null
          volume?: number | null
          weight?: string | null
        }
        Update: {
          capacity_litres?: number | null
          category?: string
          code?: string
          concrete_grade?: string | null
          created_at?: string | null
          default_description?: string | null
          dimensions?: string | null
          features?: string | null
          hsn_sac?: string | null
          id?: string
          load_rating?: string | null
          mould_data?: Json | null
          name?: string
          price?: number
          rate_type?: string | null
          specs?: Json | null
          steel_data?: Json | null
          steel_weight?: number | null
          sub_category?: string | null
          surface_area?: number | null
          unit?: string
          updated_at?: string | null
          volume?: number | null
          weight?: string | null
        }
        Relationships: []
      }
      stock_ledger: {
        Row: {
          created_at: string
          id: string
          item_id: string
          journal_entry_id: string | null
          movement_date: string
          movement_type: string
          quantity: number
          reference_no: string
          total_value: number
          unit_cost: number
        }
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          journal_entry_id?: string | null
          movement_date: string
          movement_type: string
          quantity: number
          reference_no: string
          total_value: number
          unit_cost: number
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          journal_entry_id?: string | null
          movement_date?: string
          movement_type?: string
          quantity?: number
          reference_no?: string
          total_value?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_ledger_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_labour: {
        Row: {
          bill_type: string | null
          created_at: string | null
          department: string | null
          department_id: string | null
          designation: string | null
          designation_id: string | null
          employee_code: string
          employee_name: string
          id: string
          location_id: string | null
          password: string | null
          per_day_salary: number | null
          per_hour_salary: number | null
          per_month_salary: number | null
          status: string | null
          subcontractor_code: string | null
          subcontractor_name: string
          working_location: string | null
        }
        Insert: {
          bill_type?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          employee_code: string
          employee_name: string
          id?: string
          location_id?: string | null
          password?: string | null
          per_day_salary?: number | null
          per_hour_salary?: number | null
          per_month_salary?: number | null
          status?: string | null
          subcontractor_code?: string | null
          subcontractor_name: string
          working_location?: string | null
        }
        Update: {
          bill_type?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          employee_code?: string
          employee_name?: string
          id?: string
          location_id?: string | null
          password?: string | null
          per_day_salary?: number | null
          per_hour_salary?: number | null
          per_month_salary?: number | null
          status?: string | null
          subcontractor_code?: string | null
          subcontractor_name?: string
          working_location?: string | null
        }
        Relationships: []
      }
      subcontractor_master: {
        Row: {
          account_holder: string | null
          account_number: string | null
          address: string | null
          alternate_mobile: string | null
          bank_name: string | null
          billing_method: string | null
          bonus_percent: number | null
          branch_name: string | null
          city: string | null
          code: string | null
          company_name: string
          concrete_rate_per_m3: number | null
          contact_person: string | null
          contract_end: string | null
          contract_no: string | null
          contract_start: string | null
          contract_type: string | null
          contractor_name: string | null
          created_at: string | null
          currency: string | null
          default_labour_rate: number | null
          email: string | null
          gst: string | null
          gst_applicable: boolean | null
          helpers: number | null
          id: string
          ifsc: string | null
          labour_availability: boolean | null
          labour_license: string | null
          license_expiry: string | null
          mobile: string | null
          msme: string | null
          pan: string | null
          payment_terms: string | null
          penalty_percent: number | null
          pincode: string | null
          remarks: string | null
          semi_skilled_labour: number | null
          skilled_labour: number | null
          state: string | null
          status: string | null
          steel_rate_per_kg: number | null
          tds_applicable: boolean | null
          total_labour: number | null
          upi_id: string | null
          work_scope: string[] | null
        }
        Insert: {
          account_holder?: string | null
          account_number?: string | null
          address?: string | null
          alternate_mobile?: string | null
          bank_name?: string | null
          billing_method?: string | null
          bonus_percent?: number | null
          branch_name?: string | null
          city?: string | null
          code?: string | null
          company_name: string
          concrete_rate_per_m3?: number | null
          contact_person?: string | null
          contract_end?: string | null
          contract_no?: string | null
          contract_start?: string | null
          contract_type?: string | null
          contractor_name?: string | null
          created_at?: string | null
          currency?: string | null
          default_labour_rate?: number | null
          email?: string | null
          gst?: string | null
          gst_applicable?: boolean | null
          helpers?: number | null
          id?: string
          ifsc?: string | null
          labour_availability?: boolean | null
          labour_license?: string | null
          license_expiry?: string | null
          mobile?: string | null
          msme?: string | null
          pan?: string | null
          payment_terms?: string | null
          penalty_percent?: number | null
          pincode?: string | null
          remarks?: string | null
          semi_skilled_labour?: number | null
          skilled_labour?: number | null
          state?: string | null
          status?: string | null
          steel_rate_per_kg?: number | null
          tds_applicable?: boolean | null
          total_labour?: number | null
          upi_id?: string | null
          work_scope?: string[] | null
        }
        Update: {
          account_holder?: string | null
          account_number?: string | null
          address?: string | null
          alternate_mobile?: string | null
          bank_name?: string | null
          billing_method?: string | null
          bonus_percent?: number | null
          branch_name?: string | null
          city?: string | null
          code?: string | null
          company_name?: string
          concrete_rate_per_m3?: number | null
          contact_person?: string | null
          contract_end?: string | null
          contract_no?: string | null
          contract_start?: string | null
          contract_type?: string | null
          contractor_name?: string | null
          created_at?: string | null
          currency?: string | null
          default_labour_rate?: number | null
          email?: string | null
          gst?: string | null
          gst_applicable?: boolean | null
          helpers?: number | null
          id?: string
          ifsc?: string | null
          labour_availability?: boolean | null
          labour_license?: string | null
          license_expiry?: string | null
          mobile?: string | null
          msme?: string | null
          pan?: string | null
          payment_terms?: string | null
          penalty_percent?: number | null
          pincode?: string | null
          remarks?: string | null
          semi_skilled_labour?: number | null
          skilled_labour?: number | null
          state?: string | null
          status?: string | null
          steel_rate_per_kg?: number | null
          tds_applicable?: boolean | null
          total_labour?: number | null
          upi_id?: string | null
          work_scope?: string[] | null
        }
        Relationships: []
      }
      subcontractor_payment_logs: {
        Row: {
          amount_paid: number
          created_at: string | null
          created_by: string | null
          id: string
          is_reversed: boolean | null
          payment_id: string | null
          payment_mode: string
          proof_url: string | null
          remarks: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          subcontractor_id: number
        }
        Insert: {
          amount_paid: number
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_reversed?: boolean | null
          payment_id?: string | null
          payment_mode: string
          proof_url?: string | null
          remarks?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          subcontractor_id: number
        }
        Update: {
          amount_paid?: number
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_reversed?: boolean | null
          payment_id?: string | null
          payment_mode?: string
          proof_url?: string | null
          remarks?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          subcontractor_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_payment_logs_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_payments: {
        Row: {
          created_at: string | null
          id: string
          last_synced_at: string | null
          project_code: string
          status: string
          subcontractor_id: number
          subcontractor_name: string
          total_paid: number
          total_payable: number
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          project_code: string
          status?: string
          subcontractor_id: number
          subcontractor_name: string
          total_paid?: number
          total_payable?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          project_code?: string
          status?: string
          subcontractor_id?: number
          subcontractor_name?: string
          total_paid?: number
          total_payable?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      tender_actual_castings: {
        Row: {
          actual_concrete_m3: number
          actual_steel_kg: number
          cast_date: string
          created_at: string
          id: string
          logged_by: string
          notes: string | null
          tender_element_id: string
        }
        Insert: {
          actual_concrete_m3?: number
          actual_steel_kg?: number
          cast_date?: string
          created_at?: string
          id?: string
          logged_by: string
          notes?: string | null
          tender_element_id: string
        }
        Update: {
          actual_concrete_m3?: number
          actual_steel_kg?: number
          cast_date?: string
          created_at?: string
          id?: string
          logged_by?: string
          notes?: string | null
          tender_element_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tender_actual_castings_tender_element_id_fkey"
            columns: ["tender_element_id"]
            isOneToOne: false
            referencedRelation: "tender_elements"
            referencedColumns: ["id"]
          },
        ]
      }
      tender_element_types: {
        Row: {
          concrete_rate_per_m3: number
          created_at: string
          grade: string
          id: string
          name: string
          rebar_density_kg_per_m3: number
          strand_density_kg_per_m3: number
        }
        Insert: {
          concrete_rate_per_m3?: number
          created_at?: string
          grade?: string
          id?: string
          name: string
          rebar_density_kg_per_m3?: number
          strand_density_kg_per_m3?: number
        }
        Update: {
          concrete_rate_per_m3?: number
          created_at?: string
          grade?: string
          id?: string
          name?: string
          rebar_density_kg_per_m3?: number
          strand_density_kg_per_m3?: number
        }
        Relationships: []
      }
      tender_elements: {
        Row: {
          description: string | null
          element_id: string
          element_type_id: string | null
          estimated_concrete_m3: number
          estimated_steel_kg: number
          id: string
          project_id: string
          qty: number
          source_pdf_filename: string | null
          unit: string
          uploaded_at: string
        }
        Insert: {
          description?: string | null
          element_id: string
          element_type_id?: string | null
          estimated_concrete_m3?: number
          estimated_steel_kg?: number
          id?: string
          project_id: string
          qty?: number
          source_pdf_filename?: string | null
          unit?: string
          uploaded_at?: string
        }
        Update: {
          description?: string | null
          element_id?: string
          element_type_id?: string | null
          estimated_concrete_m3?: number
          estimated_steel_kg?: number
          id?: string
          project_id?: string
          qty?: number
          source_pdf_filename?: string | null
          unit?: string
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tender_elements_element_type_id_fkey"
            columns: ["element_type_id"]
            isOneToOne: false
            referencedRelation: "tender_element_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tender_elements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      tender_rate_cards: {
        Row: {
          admixture_rate_per_ltr: number
          aggregate_125mm_rate_per_tn: number
          aggregate_20mm_rate_per_tn: number
          cement_rate_per_tn: number
          created_at: string
          effective_date: string
          flyash_rate_per_tn: number
          hcs_labour_rate_per_m3: number
          id: string
          metal_sand_rate_per_tn: number
          project_id: string | null
          rcc_labour_rate_per_m3: number
          steel_rate_per_tn: number
        }
        Insert: {
          admixture_rate_per_ltr?: number
          aggregate_125mm_rate_per_tn?: number
          aggregate_20mm_rate_per_tn?: number
          cement_rate_per_tn?: number
          created_at?: string
          effective_date?: string
          flyash_rate_per_tn?: number
          hcs_labour_rate_per_m3?: number
          id?: string
          metal_sand_rate_per_tn?: number
          project_id?: string | null
          rcc_labour_rate_per_m3?: number
          steel_rate_per_tn?: number
        }
        Update: {
          admixture_rate_per_ltr?: number
          aggregate_125mm_rate_per_tn?: number
          aggregate_20mm_rate_per_tn?: number
          cement_rate_per_tn?: number
          created_at?: string
          effective_date?: string
          flyash_rate_per_tn?: number
          hcs_labour_rate_per_m3?: number
          id?: string
          metal_sand_rate_per_tn?: number
          project_id?: string | null
          rcc_labour_rate_per_m3?: number
          steel_rate_per_tn?: number
        }
        Relationships: [
          {
            foreignKeyName: "tender_rate_cards_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
        ]
      }
      user_module_permissions: {
        Row: {
          created_at: string | null
          emp_code: string
          granted_by: string | null
          id: string
          is_granted: boolean
          module_key: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          emp_code: string
          granted_by?: string | null
          id?: string
          is_granted?: boolean
          module_key: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          emp_code?: string
          granted_by?: string | null
          id?: string
          is_granted?: boolean
          module_key?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vendor_rate_contracts: {
        Row: {
          contract_type: string | null
          created_at: string
          id: string
          item_code: string
          rate: number
          uom: string
          valid_from: string
          valid_to: string
          vendor_id: string
        }
        Insert: {
          contract_type?: string | null
          created_at?: string
          id?: string
          item_code: string
          rate: number
          uom: string
          valid_from: string
          valid_to: string
          vendor_id: string
        }
        Update: {
          contract_type?: string | null
          created_at?: string
          id?: string
          item_code?: string
          rate?: number
          uom?: string
          valid_from?: string
          valid_to?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_rate_contracts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_sub_ledger: {
        Row: {
          balance: number
          created_at: string
          credit: number
          debit: number
          document_no: string
          document_type: string
          entry_date: string
          id: string
          journal_entry_id: string | null
          vendor_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          credit?: number
          debit?: number
          document_no: string
          document_type: string
          entry_date: string
          id?: string
          journal_entry_id?: string | null
          vendor_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          credit?: number
          debit?: number
          document_no?: string
          document_type?: string
          entry_date?: string
          id?: string
          journal_entry_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_sub_ledger_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_sub_ledger_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
        ]
      }
      vme_management: {
        Row: {
          contractor: string | null
          created_at: string | null
          department: string | null
          department_id: string | null
          designation: string | null
          designation_id: string | null
          emp_id: string
          id: string
          location_id: string | null
          name: string
          password: string | null
          status: string | null
          working_location: string | null
        }
        Insert: {
          contractor?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          emp_id: string
          id?: string
          location_id?: string | null
          name: string
          password?: string | null
          status?: string | null
          working_location?: string | null
        }
        Update: {
          contractor?: string | null
          created_at?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          emp_id?: string
          id?: string
          location_id?: string | null
          name?: string
          password?: string | null
          status?: string | null
          working_location?: string | null
        }
        Relationships: []
      }
      vme_staff: {
        Row: {
          aadhar_number: string | null
          account_number: string | null
          age: string | null
          bank_name: string | null
          basic_salary: number | null
          bio_data_form: string | null
          biodata_form: string | null
          blood_group: string | null
          branch: string | null
          created_at: string | null
          date_of_relieving: string | null
          department: string | null
          department_id: string | null
          designation: string | null
          designation_id: string | null
          dob: string | null
          doj: string | null
          education: string | null
          education_qualification: string | null
          education_year: string | null
          effective_from: string | null
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_number: string | null
          emergency_contact_phone: string | null
          emergency_contact_relation: string | null
          emp_id: string
          epf_deduction: number | null
          epf_number: string | null
          esi_deduction: number | null
          esi_number: string | null
          father_name: string | null
          final_salary: number | null
          fixed_salary: number | null
          gross_salary: number | null
          hire_date: string | null
          hra: number | null
          id: string
          ifsc_code: string | null
          languages_known: string | null
          last_exp_years: number | null
          last_experience_years: string | null
          location: string | null
          location_id: string | null
          marital_status: string | null
          marriage_date: string | null
          medical_allowance: number | null
          mobile: string | null
          name: string
          ot_rate_per_hour: number | null
          overtime_rate_per_hour: number | null
          pan_number: string | null
          pant_size: string | null
          password: string | null
          permanent_address: string | null
          present_address: string | null
          previous_company: string | null
          previous_exp_years: number | null
          previous_experience_years: string | null
          professional_tax: number | null
          shirt_size: string | null
          shoe_size: string | null
          special_allowance: number | null
          status: string | null
          total_experience_years: number | null
          travelling_allowance: number | null
          uan_number: string | null
          vme_experience: string | null
        }
        Insert: {
          aadhar_number?: string | null
          account_number?: string | null
          age?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          bio_data_form?: string | null
          biodata_form?: string | null
          blood_group?: string | null
          branch?: string | null
          created_at?: string | null
          date_of_relieving?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          dob?: string | null
          doj?: string | null
          education?: string | null
          education_qualification?: string | null
          education_year?: string | null
          effective_from?: string | null
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_number?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          emp_id: string
          epf_deduction?: number | null
          epf_number?: string | null
          esi_deduction?: number | null
          esi_number?: string | null
          father_name?: string | null
          final_salary?: number | null
          fixed_salary?: number | null
          gross_salary?: number | null
          hire_date?: string | null
          hra?: number | null
          id?: string
          ifsc_code?: string | null
          languages_known?: string | null
          last_exp_years?: number | null
          last_experience_years?: string | null
          location?: string | null
          location_id?: string | null
          marital_status?: string | null
          marriage_date?: string | null
          medical_allowance?: number | null
          mobile?: string | null
          name: string
          ot_rate_per_hour?: number | null
          overtime_rate_per_hour?: number | null
          pan_number?: string | null
          pant_size?: string | null
          password?: string | null
          permanent_address?: string | null
          present_address?: string | null
          previous_company?: string | null
          previous_exp_years?: number | null
          previous_experience_years?: string | null
          professional_tax?: number | null
          shirt_size?: string | null
          shoe_size?: string | null
          special_allowance?: number | null
          status?: string | null
          total_experience_years?: number | null
          travelling_allowance?: number | null
          uan_number?: string | null
          vme_experience?: string | null
        }
        Update: {
          aadhar_number?: string | null
          account_number?: string | null
          age?: string | null
          bank_name?: string | null
          basic_salary?: number | null
          bio_data_form?: string | null
          biodata_form?: string | null
          blood_group?: string | null
          branch?: string | null
          created_at?: string | null
          date_of_relieving?: string | null
          department?: string | null
          department_id?: string | null
          designation?: string | null
          designation_id?: string | null
          dob?: string | null
          doj?: string | null
          education?: string | null
          education_qualification?: string | null
          education_year?: string | null
          effective_from?: string | null
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_number?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          emp_id?: string
          epf_deduction?: number | null
          epf_number?: string | null
          esi_deduction?: number | null
          esi_number?: string | null
          father_name?: string | null
          final_salary?: number | null
          fixed_salary?: number | null
          gross_salary?: number | null
          hire_date?: string | null
          hra?: number | null
          id?: string
          ifsc_code?: string | null
          languages_known?: string | null
          last_exp_years?: number | null
          last_experience_years?: string | null
          location?: string | null
          location_id?: string | null
          marital_status?: string | null
          marriage_date?: string | null
          medical_allowance?: number | null
          mobile?: string | null
          name?: string
          ot_rate_per_hour?: number | null
          overtime_rate_per_hour?: number | null
          pan_number?: string | null
          pant_size?: string | null
          password?: string | null
          permanent_address?: string | null
          present_address?: string | null
          previous_company?: string | null
          previous_exp_years?: number | null
          previous_experience_years?: string | null
          professional_tax?: number | null
          shirt_size?: string | null
          shoe_size?: string | null
          special_allowance?: number | null
          status?: string | null
          total_experience_years?: number | null
          travelling_allowance?: number | null
          uan_number?: string | null
          vme_experience?: string | null
        }
        Relationships: []
      }
      work_order_lines: {
        Row: {
          cgst: number | null
          created_at: string | null
          description: string | null
          estimated_qty: number | null
          estimated_value: number
          id: string
          igst: number | null
          rate: number
          remaining_qty: number | null
          remaining_value: number | null
          sgst: number | null
          uom: string | null
          used_qty: number
          used_value: number
          wo_id: string | null
          work_type_id: string | null
          work_type_name: string
        }
        Insert: {
          cgst?: number | null
          created_at?: string | null
          description?: string | null
          estimated_qty?: number | null
          estimated_value?: number
          id?: string
          igst?: number | null
          rate?: number
          remaining_qty?: number | null
          remaining_value?: number | null
          sgst?: number | null
          uom?: string | null
          used_qty?: number
          used_value?: number
          wo_id?: string | null
          work_type_id?: string | null
          work_type_name: string
        }
        Update: {
          cgst?: number | null
          created_at?: string | null
          description?: string | null
          estimated_qty?: number | null
          estimated_value?: number
          id?: string
          igst?: number | null
          rate?: number
          remaining_qty?: number | null
          remaining_value?: number | null
          sgst?: number | null
          uom?: string | null
          used_qty?: number
          used_value?: number
          wo_id?: string | null
          work_type_id?: string | null
          work_type_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_lines_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_orders: {
        Row: {
          billing_address: string | null
          billing_contact: string | null
          contractor_id: string | null
          created_at: string | null
          delivery_address: string | null
          delivery_contact: string | null
          delivery_terms: string | null
          delivery_to: string | null
          id: string
          invoice_to: string | null
          payment_terms_type_1: string | null
          payment_terms_type_2: string | null
          payment_terms_unit_1: string | null
          payment_terms_unit_2: string | null
          payment_terms_value_1: number | null
          payment_terms_value_2: number | null
          project_id: string | null
          ref_no: string | null
          remarks: string | null
          retention: number | null
          status: string
          supplier_id: string | null
          tcs: number | null
          tds: number | null
          total_estimated_value: number | null
          valid_from: string
          valid_to: string
          vendor_address: string | null
          vendor_contact: string | null
          wo_number: string
          wo_type: string
        }
        Insert: {
          billing_address?: string | null
          billing_contact?: string | null
          contractor_id?: string | null
          created_at?: string | null
          delivery_address?: string | null
          delivery_contact?: string | null
          delivery_terms?: string | null
          delivery_to?: string | null
          id?: string
          invoice_to?: string | null
          payment_terms_type_1?: string | null
          payment_terms_type_2?: string | null
          payment_terms_unit_1?: string | null
          payment_terms_unit_2?: string | null
          payment_terms_value_1?: number | null
          payment_terms_value_2?: number | null
          project_id?: string | null
          ref_no?: string | null
          remarks?: string | null
          retention?: number | null
          status?: string
          supplier_id?: string | null
          tcs?: number | null
          tds?: number | null
          total_estimated_value?: number | null
          valid_from: string
          valid_to: string
          vendor_address?: string | null
          vendor_contact?: string | null
          wo_number: string
          wo_type: string
        }
        Update: {
          billing_address?: string | null
          billing_contact?: string | null
          contractor_id?: string | null
          created_at?: string | null
          delivery_address?: string | null
          delivery_contact?: string | null
          delivery_terms?: string | null
          delivery_to?: string | null
          id?: string
          invoice_to?: string | null
          payment_terms_type_1?: string | null
          payment_terms_type_2?: string | null
          payment_terms_unit_1?: string | null
          payment_terms_unit_2?: string | null
          payment_terms_value_1?: number | null
          payment_terms_value_2?: number | null
          project_id?: string | null
          ref_no?: string | null
          remarks?: string | null
          retention?: number | null
          status?: string
          supplier_id?: string | null
          tcs?: number | null
          tds?: number | null
          total_estimated_value?: number | null
          valid_from?: string
          valid_to?: string
          vendor_address?: string | null
          vendor_contact?: string | null
          wo_number?: string
          wo_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "site_daily_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      view_site_daily_cash_book: {
        Row: {
          accounting_head_id: string | null
          amount_cr: number | null
          amount_dt: number | null
          closing_balance: number | null
          contractor_id: string | null
          created_at: string | null
          date: string | null
          id: string | null
          internal_party_ref: string | null
          remarks: string | null
          site_id: string | null
          supplier_id: string | null
          voucher_no: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_cash_book_accounting_head_id_fkey"
            columns: ["accounting_head_id"]
            isOneToOne: false
            referencedRelation: "site_daily_accounting_heads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "site_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_cash_book_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "site_daily_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      view_site_daily_reports: {
        Row: {
          consumable_cost: number | null
          cost_per_element: number | null
          date: string | null
          elements_erected: number | null
          labour_cost: number | null
          machinery_cost: number | null
          report_id: string | null
          site_id: string | null
          total_costs: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_list_portal_users: {
        Args: never
        Returns: {
          created_at: string
          email: string
          id: string
          last_sign_in_at: string
          roles: string[]
        }[]
      }
      admin_reset_nmr_password: {
        Args: { _password_hash: string; _salt: string; _username: string }
        Returns: boolean
      }
      admin_set_user_password:
        | {
            Args: { _new_password: string; _user_id: string }
            Returns: boolean
          }
        | {
            Args: { _new_password: string; _user_id: string }
            Returns: boolean
          }
      calculate_bom_standard_cost: {
        Args: { target_bom_id: string }
        Returns: number
      }
      change_employee_password: {
        Args: { _emp_code: string; _new_password: string }
        Returns: boolean
      }
      check_site_access: { Args: { _site_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      initialize_monthly_payroll: {
        Args: { p_month: number; p_year: number }
        Returns: number
      }
      nmr_login_lookup: {
        Args: { _input: string }
        Returns: {
          department: string
          s_no: number
          salt: string
          username: string
        }[]
      }
      nmr_verify_hash: {
        Args: { _hash: string; _username: string }
        Returns: {
          department: string
          s_no: number
          username: string
        }[]
      }
      provision_missing_employee_auth_users: { Args: never; Returns: Json }
      verify_employee_code: {
        Args: { _emp_code: string; _password: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "Admin"
        | "Design Team"
        | "Planning Team"
        | "Production Team"
        | "QC Team"
        | "Store Team"
        | "Billing Team"
        | "Management"
        | "HR Admin"
        | "Department Head"
        | "Employee"
        | "Subcontractor Supervisor"
        | "Finance"
        | "Site Engineer"
        | "Accounts"
        | "Sales"
      attendance_status:
        | "present"
        | "absent"
        | "late"
        | "half_day"
        | "leave"
        | "od"
        | "holiday"
        | "weekoff"
      employee_category: "staff" | "rathinam" | "sub_contractor"
      employee_status: "active" | "notice" | "resigned" | "terminated"
      payroll_status: "draft" | "processed" | "paid"
      request_status: "pending" | "approved" | "rejected" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "Admin",
        "Design Team",
        "Planning Team",
        "Production Team",
        "QC Team",
        "Store Team",
        "Billing Team",
        "Management",
        "HR Admin",
        "Department Head",
        "Employee",
        "Subcontractor Supervisor",
        "Finance",
        "Site Engineer",
        "Accounts",
        "Sales",
      ],
      attendance_status: [
        "present",
        "absent",
        "late",
        "half_day",
        "leave",
        "od",
        "holiday",
        "weekoff",
      ],
      employee_category: ["staff", "rathinam", "sub_contractor"],
      employee_status: ["active", "notice", "resigned", "terminated"],
      payroll_status: ["draft", "processed", "paid"],
      request_status: ["pending", "approved", "rejected", "cancelled"],
    },
  },
} as const
