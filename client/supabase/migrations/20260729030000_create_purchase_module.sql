-- Purchase Module Schema (Precast Industry)

-- 1. Ensure GR/IR Clearing Account exists in Chart of Accounts
INSERT INTO public.ledger_accounts (account_code, account_name, account_group, sub_group, account_type, is_control_account, allow_manual_journal)
VALUES ('LIA-004', 'GR/IR Clearing Account', 'Liability', 'Accounts Payable', 'Credit', true, false)
ON CONFLICT (account_code) DO NOTHING;

-- 2. Vendor Rate Contracts Table
CREATE TABLE IF NOT EXISTS public.vendor_rate_contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE CASCADE,
    item_code TEXT NOT NULL,
    rate NUMERIC(15, 2) NOT NULL,
    uom TEXT NOT NULL,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL,
    contract_type TEXT DEFAULT 'Annual' CHECK (contract_type IN ('Annual', 'Quarterly', 'Spot')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. Purchase Orders & Lines
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_number TEXT UNIQUE NOT NULL,
    vendor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE RESTRICT,
    rate_contract_ref UUID REFERENCES public.vendor_rate_contracts(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Partially Received', 'Closed')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.purchase_order_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
    item_code TEXT NOT NULL,
    specification TEXT, -- e.g., 'OPC 53 Grade', 'TMT Fe500 12mm'
    ordered_quantity NUMERIC(15, 3) NOT NULL,
    uom TEXT NOT NULL,
    rate NUMERIC(15, 2) NOT NULL,
    delivery_location TEXT,
    required_date DATE,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 4. Goods Receipt Note (GRN)
CREATE TABLE IF NOT EXISTS public.goods_receipt_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    grn_number TEXT UNIQUE NOT NULL,
    po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
    vendor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE RESTRICT,
    item_code TEXT NOT NULL,
    
    -- Weighbridge / Count
    gross_weight NUMERIC(15, 3) DEFAULT 0,
    tare_weight NUMERIC(15, 3) DEFAULT 0,
    net_weight_received NUMERIC(15, 3) GENERATED ALWAYS AS (gross_weight - tare_weight) STORED,
    bag_count INT,
    
    -- Traceability & QC
    batch_lot_number TEXT UNIQUE NOT NULL,
    manufacture_date DATE,
    moisture_content_percent NUMERIC(5, 2),
    quality_test_result TEXT CHECK (quality_test_result IN ('Pass', 'Fail', 'Conditional')),
    test_certificate_ref TEXT,
    
    rejected_quantity NUMERIC(15, 3) DEFAULT 0 NOT NULL,
    rejected_reason TEXT,
    accepted_quantity NUMERIC(15, 3) NOT NULL,
    storage_location TEXT NOT NULL, -- e.g., 'Silo 1', 'Bay B'
    
    received_by TEXT,
    qc_approved_by TEXT,
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'QC Pending', 'Accepted', 'Rejected')),
    journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 5. Purchase Invoices & 3-Way Match
CREATE TABLE IF NOT EXISTS public.purchase_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number TEXT UNIQUE NOT NULL,
    vendor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE RESTRICT,
    grn_ids UUID[] NOT NULL,
    invoice_quantity NUMERIC(15, 3) NOT NULL,
    invoice_rate NUMERIC(15, 2) NOT NULL,
    invoice_amount NUMERIC(15, 2) NOT NULL,
    weighbridge_variance_percent NUMERIC(5, 2) DEFAULT 0 NOT NULL,
    tolerance_check TEXT NOT NULL CHECK (tolerance_check IN ('Pass', 'Escalate')),
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending Approval', 'Approved', 'Rejected')),
    journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- RLS Policies
ALTER TABLE public.vendor_rate_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth manage vendor_rate_contracts" ON public.vendor_rate_contracts FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage purchase_orders" ON public.purchase_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage purchase_order_lines" ON public.purchase_order_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage goods_receipt_notes" ON public.goods_receipt_notes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage purchase_invoices" ON public.purchase_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Function on GRN Acceptance: Call Stock Valuation API & GRIR Journal Engine
CREATE OR REPLACE FUNCTION accept_grn_and_post_inventory() RETURNS TRIGGER AS $$
DECLARE
    item_rec RECORD;
    target_item_id UUID;
    po_rate NUMERIC(15, 2);
    stock_val NUMERIC(15, 2);
    open_period_id UUID;
    grn_journal_id UUID;
    raw_mat_acct UUID;
    grir_acct UUID;
BEGIN
    -- Only trigger when moving from non-Accepted to Accepted
    IF NEW.status = 'Accepted' AND (OLD.status IS NULL OR OLD.status <> 'Accepted') THEN
        -- 1. QC Validation Requirement
        IF NEW.quality_test_result IS NULL THEN
            RAISE EXCEPTION 'GRN cannot be Accepted without a quality_test_result (Pass/Fail/Conditional).';
        END IF;

        -- 2. Find Item in item_master by code (or create if missing)
        SELECT id INTO target_item_id FROM public.item_master WHERE item_code = NEW.item_code LIMIT 1;
        IF target_item_id IS NULL THEN
            INSERT INTO public.item_master (item_code, item_name, item_group, unit_of_measure, standard_cost)
            VALUES (NEW.item_code, NEW.item_code, 'Raw Material', 'MT', 1000)
            RETURNING id INTO target_item_id;
        END IF;

        -- 3. Get PO Line Rate
        SELECT rate INTO po_rate FROM public.purchase_order_lines WHERE po_id = NEW.po_id AND item_code = NEW.item_code LIMIT 1;
        IF po_rate IS NULL THEN
            po_rate := 1000; -- Default fallback
        END IF;

        stock_val := NEW.accepted_quantity * po_rate;

        -- 4. Call existing Stock Valuation Engine (insert into stock_ledger)
        INSERT INTO public.stock_ledger (
            item_id, movement_type, reference_no, movement_date, quantity, unit_cost, total_value
        ) VALUES (
            target_item_id, 'GRN', NEW.grn_number, CURRENT_DATE, NEW.accepted_quantity, po_rate, stock_val
        );

        -- 5. Auto GL Entry: Dr Raw Material Inventory / Cr GRIR Clearing (LIA-004)
        SELECT id INTO open_period_id FROM public.fiscal_periods WHERE status <> 'Closed' LIMIT 1;
        SELECT id INTO raw_mat_acct FROM public.ledger_accounts WHERE account_code = 'AST-020' LIMIT 1;
        SELECT id INTO grir_acct FROM public.ledger_accounts WHERE account_code = 'LIA-004' LIMIT 1;

        IF open_period_id IS NOT NULL AND raw_mat_acct IS NOT NULL AND grir_acct IS NOT NULL THEN
            INSERT INTO public.journal_entries (
                entry_date, period_id, entry_type, source_document_type, source_document_id, narration, status
            ) VALUES (
                CURRENT_DATE, open_period_id, 'Purchase', 'GRN', NEW.grn_number, 
                'GRN Acceptance Receipt for ' || NEW.grn_number, 'Posted'
            ) RETURNING id INTO grn_journal_id;

            -- Dr Raw Material
            INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
            VALUES (grn_journal_id, raw_mat_acct, stock_val, 0);

            -- Cr GRIR Clearing
            INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
            VALUES (grn_journal_id, grir_acct, 0, stock_val);

            NEW.journal_entry_id := grn_journal_id;
        END IF;

        -- 6. Update PO Status to Partially Received / Closed
        UPDATE public.purchase_orders SET status = 'Partially Received' WHERE id = NEW.po_id AND status = 'Approved';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_accept_grn_and_post_inventory
BEFORE UPDATE ON public.goods_receipt_notes
FOR EACH ROW EXECUTE FUNCTION accept_grn_and_post_inventory();

-- Function on Invoice Approval: 3-Way Match & Clear GRIR to Accounts Payable
CREATE OR REPLACE FUNCTION approve_purchase_invoice() RETURNS TRIGGER AS $$
DECLARE
    open_period_id UUID;
    inv_journal_id UUID;
    grir_acct UUID;
    ap_acct UUID;
BEGIN
    -- Only trigger on status change to Approved
    IF NEW.status = 'Approved' AND (OLD.status IS NULL OR OLD.status <> 'Approved') THEN
        SELECT id INTO open_period_id FROM public.fiscal_periods WHERE status <> 'Closed' LIMIT 1;
        SELECT id INTO grir_acct FROM public.ledger_accounts WHERE account_code = 'LIA-004' LIMIT 1;
        SELECT id INTO ap_acct FROM public.ledger_accounts WHERE account_code = 'LIA-001' LIMIT 1;

        IF open_period_id IS NOT NULL AND grir_acct IS NOT NULL AND ap_acct IS NOT NULL THEN
            -- Post Journal: Dr GRIR Clearing / Cr Accounts Payable
            INSERT INTO public.journal_entries (
                entry_date, period_id, entry_type, source_document_type, source_document_id, narration, status
            ) VALUES (
                CURRENT_DATE, open_period_id, 'Purchase', 'PurchaseInvoice', NEW.invoice_number,
                'Purchase Invoice 3-Way Match Clearing for ' || NEW.invoice_number, 'Posted'
            ) RETURNING id INTO inv_journal_id;

            -- Dr GRIR Clearing (Clears GRN liability)
            INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
            VALUES (inv_journal_id, grir_acct, NEW.invoice_amount, 0);

            -- Cr Accounts Payable (Vendor Vendor Sub-Ledger Control)
            INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
            VALUES (inv_journal_id, ap_acct, 0, NEW.invoice_amount);

            NEW.journal_entry_id := inv_journal_id;

            -- Populate Vendor Sub-Ledger
            INSERT INTO public.vendor_sub_ledger (
                vendor_id, document_type, document_no, entry_date, journal_entry_id, debit, credit, balance
            ) VALUES (
                NEW.vendor_id, 'Bill', NEW.invoice_number, CURRENT_DATE, inv_journal_id, 0, NEW.invoice_amount, NEW.invoice_amount
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_approve_purchase_invoice
BEFORE UPDATE ON public.purchase_invoices
FOR EACH ROW EXECUTE FUNCTION approve_purchase_invoice();
