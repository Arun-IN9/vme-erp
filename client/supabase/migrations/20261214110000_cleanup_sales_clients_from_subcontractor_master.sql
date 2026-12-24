-- Remove Sales Order / Enquiry client rows from subcontractor_master safely.
-- 1. Detach any Sales Order rows in work_orders that still point to those client rows
--    (so ON DELETE CASCADE does not delete existing Sales Orders).
UPDATE public.work_orders wo
   SET contractor_id = NULL
 WHERE wo.wo_type ILIKE '%sales%'
   AND wo.contractor_id IN (
     SELECT id
       FROM public.subcontractor_master
      WHERE code LIKE 'CLI-%'
         OR remarks ILIKE '%"party_type":"client"%'
         OR remarks ILIKE '%"source":"enquiry"%'
         OR remarks ILIKE '%"source":"sales_order"%'
         OR (
           code IS NULL
           AND company_name IN (
             'SRI BALAJI BUILDERS',
             'Goodwill Builders',
             'Prestige Builders',
             'Chennai Corporation ltd',
             'Global Builders'
           )
         )
   );

-- 2. Delete client rows from subcontractor_master (skipping any row still referenced by a non-sales work_order).
DELETE FROM public.subcontractor_master sm
 WHERE (
   sm.code LIKE 'CLI-%'
   OR sm.remarks ILIKE '%"party_type":"client"%'
   OR sm.remarks ILIKE '%"source":"enquiry"%'
   OR sm.remarks ILIKE '%"source":"sales_order"%'
   OR (
     sm.code IS NULL
     AND sm.company_name IN (
       'SRI BALAJI BUILDERS',
       'Goodwill Builders',
       'Prestige Builders',
       'Chennai Corporation ltd',
       'Global Builders'
     )
   )
 )
 AND NOT EXISTS (
   SELECT 1 FROM public.work_orders wo WHERE wo.contractor_id = sm.id
 );
