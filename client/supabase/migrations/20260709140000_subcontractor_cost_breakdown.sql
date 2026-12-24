-- 1. Extend Subcontractor Master
ALTER TABLE public.subcontractor_master 
ADD COLUMN IF NOT EXISTS resource_type TEXT DEFAULT 'UNCLASSIFIED' 
CHECK (resource_type IN ('LABOUR', 'MACHINERY', 'LABOUR_MACHINERY', 'UNCLASSIFIED'));

-- 2. Modify Work Orders (Allow POs without an end date to be currently active)
ALTER TABLE public.work_orders ALTER COLUMN valid_to DROP NOT NULL;

-- 3. Extend Work Order Lines
ALTER TABLE public.work_order_lines 
ADD COLUMN IF NOT EXISTS stage TEXT CHECK (stage IN ('MOULD', 'STEEL', 'CONCRETE'));

ALTER TABLE public.work_order_lines 
ADD COLUMN IF NOT EXISTS resource_category TEXT CHECK (resource_category IN ('LABOUR', 'MACHINERY'));

-- 4. Extend Daily Progress Reports
ALTER TABLE public.daily_progress_reports 
ADD COLUMN IF NOT EXISTS stage TEXT CHECK (stage IN ('MOULD', 'STEEL', 'CONCRETE'));

-- Optional data backfill for daily_progress_reports if activity_type is mapped to stage
UPDATE public.daily_progress_reports
SET stage = CASE 
    WHEN activity_type = 'Mould_Prep' THEN 'MOULD'
    WHEN activity_type = 'Steel_Tied' THEN 'STEEL'
    WHEN activity_type = 'Casted' THEN 'CONCRETE'
END
WHERE stage IS NULL;

-- 5. Auto-derivation logic for Subcontractor resource_type
-- Create a function that checks DPR and Machinery logs and updates the subcontractor
CREATE OR REPLACE FUNCTION public.update_subcontractor_resource_type_fn()
RETURNS TRIGGER AS $$
DECLARE
    target_subcontractor_id UUID;
    has_labour BOOLEAN;
    has_machinery BOOLEAN;
    new_type TEXT;
BEGIN
    -- Determine the subcontractor_id to check depending on the table that triggered this
    IF TG_TABLE_NAME = 'daily_progress_reports' THEN
        target_subcontractor_id := NEW.subcontractor_id;
        IF target_subcontractor_id IS NULL THEN
            target_subcontractor_id := OLD.subcontractor_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'site_daily_machinery_logs' THEN
        target_subcontractor_id := NEW.supplier_id;
        IF target_subcontractor_id IS NULL THEN
            target_subcontractor_id := OLD.supplier_id;
        END IF;
    END IF;

    -- If we have a subcontractor to check
    IF target_subcontractor_id IS NOT NULL THEN
        -- Check for labour activity (approved DPR lines)
        SELECT EXISTS (
            SELECT 1 FROM public.daily_progress_reports 
            WHERE subcontractor_id = target_subcontractor_id AND status = 'Approved'
        ) INTO has_labour;

        -- Check for machinery activity
        SELECT EXISTS (
            SELECT 1 FROM public.site_daily_machinery_logs 
            WHERE supplier_id = target_subcontractor_id
        ) INTO has_machinery;

        -- Determine new resource type
        IF has_labour AND has_machinery THEN
            new_type := 'LABOUR_MACHINERY';
        ELSIF has_labour THEN
            new_type := 'LABOUR';
        ELSIF has_machinery THEN
            new_type := 'MACHINERY';
        ELSE
            new_type := 'UNCLASSIFIED';
        END IF;

        -- Update the subcontractor_master table
        UPDATE public.subcontractor_master
        SET resource_type = new_type
        WHERE id = target_subcontractor_id AND (resource_type IS NULL OR resource_type != new_type);
    END IF;

    RETURN NULL; -- AFTER trigger can return NULL
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create triggers on daily_progress_reports
DROP TRIGGER IF EXISTS trg_dpr_update_subcontractor_resource ON public.daily_progress_reports;
CREATE TRIGGER trg_dpr_update_subcontractor_resource
AFTER INSERT OR UPDATE OF subcontractor_id, status OR DELETE
ON public.daily_progress_reports
FOR EACH ROW EXECUTE FUNCTION public.update_subcontractor_resource_type_fn();

-- Create triggers on site_daily_machinery_logs
DROP TRIGGER IF EXISTS trg_machinery_update_subcontractor_resource ON public.site_daily_machinery_logs;
CREATE TRIGGER trg_machinery_update_subcontractor_resource
AFTER INSERT OR UPDATE OF supplier_id OR DELETE
ON public.site_daily_machinery_logs
FOR EACH ROW EXECUTE FUNCTION public.update_subcontractor_resource_type_fn();
