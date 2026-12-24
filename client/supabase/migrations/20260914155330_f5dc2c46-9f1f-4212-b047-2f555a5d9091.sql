
CREATE TABLE public.sales_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_no text NOT NULL UNIQUE,
  enquiry_date date NOT NULL DEFAULT CURRENT_DATE,
  customer_name text NOT NULL,
  contact_person text,
  phone text,
  email text,
  location text,
  product_type text,
  requirement_details text,
  estimated_value numeric(15,2) NOT NULL DEFAULT 0,
  source text,
  status text NOT NULL DEFAULT 'New',
  owner_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sales_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_no text NOT NULL UNIQUE,
  enquiry_id uuid REFERENCES public.sales_enquiries(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  quote_date date NOT NULL DEFAULT CURRENT_DATE,
  valid_until date,
  quote_amount numeric(15,2) NOT NULL DEFAULT 0,
  tax_percent numeric(6,2) NOT NULL DEFAULT 18,
  total_amount numeric(15,2) NOT NULL DEFAULT 0,
  notes text,
  sent_on date,
  status text NOT NULL DEFAULT 'Draft',
  conversion_type text NOT NULL DEFAULT 'Not Converted',
  converted_ref_no text,
  converted_on date,
  owner_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sales_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no text NOT NULL UNIQUE,
  quote_id uuid REFERENCES public.sales_quotes(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date,
  invoice_amount numeric(15,2) NOT NULL DEFAULT 0,
  tax_amount numeric(15,2) NOT NULL DEFAULT 0,
  total_amount numeric(15,2) NOT NULL DEFAULT 0,
  amount_received numeric(15,2) NOT NULL DEFAULT 0,
  sent_on date,
  paid_on date,
  status text NOT NULL DEFAULT 'Draft',
  payment_status text NOT NULL DEFAULT 'Unpaid',
  notes text,
  owner_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_enquiries TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_quotes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_invoices TO authenticated;
GRANT ALL ON public.sales_enquiries TO service_role;
GRANT ALL ON public.sales_quotes TO service_role;
GRANT ALL ON public.sales_invoices TO service_role;

ALTER TABLE public.sales_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sales team manage enquiries" ON public.sales_enquiries FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'))
  WITH CHECK (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'));

CREATE POLICY "Sales team manage quotes" ON public.sales_quotes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'))
  WITH CHECK (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'));

CREATE POLICY "Sales team manage invoices" ON public.sales_invoices FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'))
  WITH CHECK (public.has_role(auth.uid(), 'Sales') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Management') OR public.has_role(auth.uid(), 'Billing Team') OR public.has_role(auth.uid(), 'Accounts'));

CREATE TRIGGER trg_sales_enquiries_updated BEFORE UPDATE ON public.sales_enquiries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_sales_quotes_updated BEFORE UPDATE ON public.sales_quotes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_sales_invoices_updated BEFORE UPDATE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
