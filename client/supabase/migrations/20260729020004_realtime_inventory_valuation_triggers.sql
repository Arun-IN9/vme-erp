-- Real-Time Inventory Valuation & Automated GL Accounting Triggers

-- 1. Function to process real-time GL journal entries for every stock movement
CREATE OR REPLACE FUNCTION process_realtime_stock_valuation() RETURNS TRIGGER AS $$
DECLARE
    item_rec RECORD;
    open_period_id UUID;
    new_journal_id UUID;
    raw_material_acct UUID;
    wip_acct UUID;
    finished_goods_acct UUID;
    ap_acct UUID;
    cogs_acct UUID;
    adj_acct UUID;
    dr_acct UUID;
    cr_acct UUID;
    mv_type TEXT;
    abs_val NUMERIC(15, 2);
BEGIN
    -- Fetch item details
    SELECT * INTO item_rec FROM public.item_master WHERE id = NEW.item_id;
    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    -- Calculate absolute transaction value
    abs_val := ABS(NEW.total_value);
    IF abs_val = 0 THEN
        RETURN NEW;
    END IF;

    -- Fetch an open fiscal period matching movement date
    SELECT id INTO open_period_id 
    FROM public.fiscal_periods 
    WHERE start_date <= NEW.movement_date AND end_date >= NEW.movement_date AND status <> 'Closed'
    LIMIT 1;

    IF open_period_id IS NULL THEN
        -- Fallback to any open period if date range check falls out in dev
        SELECT id INTO open_period_id FROM public.fiscal_periods WHERE status <> 'Closed' LIMIT 1;
    END IF;

    -- Fetch standard GL accounts by code
    SELECT id INTO raw_material_acct FROM public.ledger_accounts WHERE account_code = 'AST-020' LIMIT 1; -- Inventory - Raw Material
    SELECT id INTO wip_acct FROM public.ledger_accounts WHERE account_code = 'AST-030' LIMIT 1;          -- WIP Inventory
    SELECT id INTO finished_goods_acct FROM public.ledger_accounts WHERE account_code = 'AST-040' LIMIT 1;  -- Finished Goods Inventory
    SELECT id INTO ap_acct FROM public.ledger_accounts WHERE account_code = 'LIA-010' LIMIT 1;              -- Accounts Payable
    SELECT id INTO cogs_acct FROM public.ledger_accounts WHERE account_code = 'EXP-010' LIMIT 1;            -- Cost of Goods Sold
    SELECT id INTO adj_acct FROM public.ledger_accounts WHERE account_code = 'EXP-030' LIMIT 1;             -- Inventory Variance/Adjustment

    -- Determine Dr and Cr accounts based on movement type
    mv_type := NEW.movement_type;

    IF mv_type = 'GRN' THEN
        -- Receipt of Raw Materials: Dr Inventory / Cr AP
        dr_acct := raw_material_acct;
        cr_acct := ap_acct;
        
        -- Recalculate Weighted Average if item uses MovingAverage
        IF item_rec.valuation_method = 'MovingAverage' AND (item_rec.current_stock + NEW.quantity) > 0 THEN
            UPDATE public.item_master 
            SET standard_cost = ((item_rec.current_stock * item_rec.standard_cost) + (NEW.quantity * NEW.unit_cost)) / (item_rec.current_stock + NEW.quantity)
            WHERE id = NEW.item_id;
        END IF;

    ELSIF mv_type = 'IssueToProduction' THEN
        -- Issue to WIP: Dr WIP / Cr Raw Material
        dr_acct := wip_acct;
        cr_acct := raw_material_acct;

    ELSIF mv_type = 'FinishedGoodsReceipt' THEN
        -- Completion to FG: Dr Finished Goods / Cr WIP
        dr_acct := finished_goods_acct;
        cr_acct := wip_acct;

    ELSIF mv_type = 'SalesDelivery' THEN
        -- Delivery to Customer: Dr COGS / Cr Finished Goods
        dr_acct := cogs_acct;
        cr_acct := finished_goods_acct;

    ELSIF mv_type = 'Adjustment' THEN
        -- Inventory Variance/Adjustment
        IF NEW.quantity > 0 THEN
            dr_acct := raw_material_acct;
            cr_acct := adj_acct;
        ELSE
            dr_acct := adj_acct;
            cr_acct := raw_material_acct;
        END IF;
    END IF;

    -- If GL accounts are mapped and period is available, auto-create balanced journal entry
    IF dr_acct IS NOT NULL AND cr_acct IS NOT NULL AND open_period_id IS NOT NULL THEN
        INSERT INTO public.journal_entries (
            entry_date, 
            period_id, 
            entry_type, 
            source_document_type, 
            source_document_id, 
            narration, 
            status
        ) VALUES (
            NEW.movement_date,
            open_period_id,
            'InventoryValuation',
            NEW.movement_type,
            NEW.reference_no,
            'Auto real-time inventory journal for ' || NEW.movement_type || ' (' || NEW.reference_no || ')',
            'Posted'
        ) RETURNING id INTO new_journal_id;

        -- Line 1: Debit
        INSERT INTO public.journal_lines (
            journal_entry_id, 
            account_id, 
            debit_amount, 
            credit_amount
        ) VALUES (
            new_journal_id, 
            dr_acct, 
            abs_val, 
            0
        );

        -- Line 2: Credit
        INSERT INTO public.journal_lines (
            journal_entry_id, 
            account_id, 
            debit_amount, 
            credit_amount
        ) VALUES (
            new_journal_id, 
            cr_acct, 
            0, 
            abs_val
        );

        -- Link journal entry back to stock ledger record
        NEW.journal_entry_id := new_journal_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to process GL journal BEFORE inserting stock ledger row
DROP TRIGGER IF EXISTS trigger_process_realtime_stock_valuation ON public.stock_ledger;
CREATE TRIGGER trigger_process_realtime_stock_valuation
BEFORE INSERT ON public.stock_ledger
FOR EACH ROW EXECUTE FUNCTION process_realtime_stock_valuation();
