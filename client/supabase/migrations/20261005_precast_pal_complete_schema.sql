-- Consolidated Precast Pal Database Migrations
-- Generated on: 2026-10-05T12:13:00.804Z

-- ==========================================
-- MIGRATION: 0000_saved_configurations.sql
-- ==========================================
CREATE TABLE public.configurations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  product text NOT NULL DEFAULT 'tank',
  status text NOT NULL DEFAULT 'Draft',
  current_version integer NOT NULL DEFAULT 0,
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.configurations TO authenticated;
GRANT ALL ON public.configurations TO service_role;
ALTER TABLE public.configurations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own configs select" ON public.configurations FOR SELECT TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "own configs insert" ON public.configurations FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "own configs update" ON public.configurations FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "own configs delete" ON public.configurations FOR DELETE TO authenticated USING (auth.uid() = owner_id);

CREATE TABLE public.configuration_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id uuid NOT NULL REFERENCES public.configurations(id) ON DELETE CASCADE,
  version_no integer NOT NULL DEFAULT 0,
  inputs jsonb NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (configuration_id, version_no)
);
GRANT SELECT, INSERT ON public.configuration_versions TO authenticated;
GRANT ALL ON public.configuration_versions TO service_role;
ALTER TABLE public.configuration_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own versions select" ON public.configuration_versions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.configurations c WHERE c.id = configuration_id AND c.owner_id = auth.uid()));
CREATE POLICY "own versions insert" ON public.configuration_versions FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.configurations c WHERE c.id = configuration_id AND c.owner_id = auth.uid()));

CREATE TABLE public.configuration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id uuid NOT NULL REFERENCES public.configurations(id) ON DELETE CASCADE,
  action text NOT NULL,
  detail text,
  actor_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.configuration_events TO authenticated;
GRANT ALL ON public.configuration_events TO service_role;
ALTER TABLE public.configuration_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own events select" ON public.configuration_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.configurations c WHERE c.id = configuration_id AND c.owner_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.handle_config_version()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE prev jsonb; changes text;
BEGIN
  SELECT inputs INTO prev FROM public.configuration_versions
    WHERE configuration_id = NEW.configuration_id ORDER BY version_no DESC LIMIT 1;
  SELECT coalesce(max(version_no), 0) + 1 INTO NEW.version_no FROM public.configuration_versions WHERE configuration_id = NEW.configuration_id;
  SELECT string_agg(n.key || ': ' || coalesce(prev->>n.key, '–') || ' → ' || n.value #>> '{}', ', ')
    INTO changes FROM jsonb_each(NEW.inputs) n
    WHERE prev IS NOT NULL AND (prev->n.key) IS DISTINCT FROM n.value;
  UPDATE public.configurations SET current_version = NEW.version_no, inputs = NEW.inputs, updated_at = now() WHERE id = NEW.configuration_id;
  INSERT INTO public.configuration_events (configuration_id, action, detail, actor_id)
  VALUES (NEW.configuration_id, 'Saved V' || lpad(NEW.version_no::text, 2, '0'),
    coalesce(nullif(NEW.note, '') || CASE WHEN changes IS NOT NULL THEN ' · ' ELSE '' END, '') || coalesce(changes, CASE WHEN prev IS NULL THEN 'Initial snapshot' ELSE 'No parameter changes' END),
    NEW.created_by);
  RETURN NEW;
END $$;
CREATE TRIGGER config_version_before_insert BEFORE INSERT ON public.configuration_versions
  FOR EACH ROW EXECUTE FUNCTION public.handle_config_version();

CREATE OR REPLACE FUNCTION public.handle_config_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.configuration_events (configuration_id, action, detail, actor_id) VALUES (NEW.id, 'Created', NEW.name, NEW.owner_id);
  RETURN NEW;
END $$;
CREATE TRIGGER config_after_insert AFTER INSERT ON public.configurations
  FOR EACH ROW EXECUTE FUNCTION public.handle_config_created();

CREATE OR REPLACE FUNCTION public.handle_config_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.configuration_events (configuration_id, action, detail, actor_id) VALUES (NEW.id, 'Status changed', OLD.status || ' → ' || NEW.status, auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER config_after_update AFTER UPDATE ON public.configurations
  FOR EACH ROW EXECUTE FUNCTION public.handle_config_status();

REVOKE EXECUTE ON FUNCTION public.handle_config_version() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_config_created() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_config_status() FROM PUBLIC, anon, authenticated;

-- ==========================================
-- MIGRATION: 0001_config_lock.sql
-- ==========================================
-- Server-side enforcement for configuration management (scope C4, C7, C8).
-- The client can no longer set version bookkeeping directly; only name and status are writable.
REVOKE INSERT, UPDATE ON public.configurations FROM authenticated;
GRANT INSERT (name, product, inputs) ON public.configurations TO authenticated;
GRANT UPDATE (name, status) ON public.configurations TO authenticated;

ALTER TABLE public.configurations ADD CONSTRAINT configurations_status_check
  CHECK (status IN ('Draft', 'In review', 'For review', 'Approved', 'Rejected', 'Issued', 'Superseded'));

-- Issued configurations are locked: a new snapshot needs a new revision (status back to Draft) first.
-- Named "a_guard" so it fires before config_version_before_insert (BEFORE triggers run alphabetically).
CREATE OR REPLACE FUNCTION public.guard_config_version()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT status FROM public.configurations WHERE id = NEW.configuration_id) IN ('Issued', 'Superseded') THEN
    RAISE EXCEPTION 'Configuration is % and read-only; start a new revision first',
      (SELECT status FROM public.configurations WHERE id = NEW.configuration_id);
  END IF;
  NEW.created_at := now();
  NEW.created_by := auth.uid();
  RETURN NEW;
END $$;
CREATE TRIGGER config_version_a_guard BEFORE INSERT ON public.configuration_versions
  FOR EACH ROW EXECUTE FUNCTION public.guard_config_version();

-- Issued configurations (and their history) are retained: no delete once issued.
DROP POLICY "own configs delete" ON public.configurations;
CREATE POLICY "own configs delete" ON public.configurations FOR DELETE TO authenticated
  USING (auth.uid() = owner_id AND status NOT IN ('Issued', 'Superseded'));

REVOKE EXECUTE ON FUNCTION public.guard_config_version() FROM PUBLIC, anon, authenticated;


-- ==========================================
-- MIGRATION: 0002_projects.sql
-- ==========================================
-- Projects (scope §5.1, §6.7): client, job no, site, dates. Owner-scoped like configurations.
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  client text NOT NULL DEFAULT '',
  job_no text NOT NULL DEFAULT '',
  site text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'On hold', 'Closed')),
  start_date date,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX projects_owner_job_no ON public.projects (owner_id, job_no) WHERE job_no <> '';
GRANT SELECT, DELETE ON public.projects TO authenticated;
GRANT INSERT (name, client, job_no, site, status, start_date, end_date), UPDATE (name, client, job_no, site, status, start_date, end_date) ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own projects select" ON public.projects FOR SELECT TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "own projects insert" ON public.projects FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "own projects update" ON public.projects FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "own projects delete" ON public.projects FOR DELETE TO authenticated USING (auth.uid() = owner_id);

-- Configurations belong to a project (optional). Deleting a project keeps its configurations, unassigned.
ALTER TABLE public.configurations ADD COLUMN project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL;
CREATE INDEX configurations_project_id ON public.configurations (project_id);
GRANT INSERT (project_id), UPDATE (project_id) ON public.configurations TO authenticated;

-- A configuration may only point at one of its owner's own projects.
DROP POLICY "own configs insert" ON public.configurations;
CREATE POLICY "own configs insert" ON public.configurations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id AND (project_id IS NULL OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid())));
DROP POLICY "own configs update" ON public.configurations;
CREATE POLICY "own configs update" ON public.configurations FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id AND (project_id IS NULL OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid())));

-- Project moves show in the configuration's change history.
CREATE OR REPLACE FUNCTION public.handle_config_project()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    INSERT INTO public.configuration_events (configuration_id, action, detail, actor_id)
    VALUES (NEW.id, 'Project changed',
      coalesce((SELECT name FROM public.projects WHERE id = OLD.project_id), 'Unassigned') || ' → ' ||
      coalesce((SELECT name FROM public.projects WHERE id = NEW.project_id), 'Unassigned'), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER config_project_after_update AFTER UPDATE OF project_id ON public.configurations
  FOR EACH ROW EXECUTE FUNCTION public.handle_config_project();
REVOKE EXECUTE ON FUNCTION public.handle_config_project() FROM PUBLIC, anon, authenticated;


-- ==========================================
-- MIGRATION: 0003_platform.sql
-- ==========================================
-- Platform: organisations + members (roles), shared projects/configurations, role-checked status changes,
-- versioned rule sets / rate sets with approval, audit log, export history, comments + notifications, published presets.
-- Email sending is not included (needs an email service); invites and notifications are in-app.

-- ---------- Organisations and members ----------
CREATE TABLE public.organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.org_members (
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'Viewer' CHECK (role IN ('Admin', 'Design Engineer / Consultant', 'Detailer', 'Estimator', 'Sales', 'Viewer')),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);
CREATE TABLE public.org_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'Viewer' CHECK (role IN ('Admin', 'Design Engineer / Consultant', 'Detailer', 'Estimator', 'Sales', 'Viewer')),
  invited_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);
CREATE UNIQUE INDEX org_invites_open ON public.org_invites (org_id, lower(email)) WHERE accepted_at IS NULL;

-- Helpers (SECURITY DEFINER so policies can use them without recursive RLS)
CREATE OR REPLACE FUNCTION public.my_email() RETURNS text LANGUAGE sql STABLE AS $$ SELECT lower(coalesce(auth.jwt() ->> 'email', '')) $$;
CREATE OR REPLACE FUNCTION public.org_role(p_org uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.org_members WHERE org_id = p_org AND user_id = auth.uid() $$;
CREATE OR REPLACE FUNCTION public.is_org_member(p_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.org_members WHERE org_id = p_org AND user_id = auth.uid()) $$;
-- Role of the caller on a configuration: its project's organisation role, else Admin for the owner of an unshared config.
CREATE OR REPLACE FUNCTION public.config_role(p_config uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT m.role FROM public.configurations c JOIN public.projects p ON p.id = c.project_id JOIN public.org_members m ON m.org_id = p.org_id AND m.user_id = auth.uid() WHERE c.id = p_config),
    (SELECT 'Admin' FROM public.configurations c WHERE c.id = p_config AND c.owner_id = auth.uid())) $$;
CREATE OR REPLACE FUNCTION public.can_see_config(p_config uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.config_role(p_config) IS NOT NULL $$;
CREATE OR REPLACE FUNCTION public.can_edit_config(p_config uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.config_role(p_config) NOT IN ('Viewer'), false) $$;

CREATE OR REPLACE FUNCTION public.handle_org_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.org_members (org_id, user_id, email, role) VALUES (NEW.id, NEW.created_by, public.my_email(), 'Admin');
  RETURN NEW;
END $$;
CREATE TRIGGER org_after_insert AFTER INSERT ON public.organisations FOR EACH ROW EXECUTE FUNCTION public.handle_org_created();

-- Accept every open invite for the signed-in email.
CREATE OR REPLACE FUNCTION public.accept_invites() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer := 0; inv record;
BEGIN
  FOR inv IN SELECT * FROM public.org_invites WHERE accepted_at IS NULL AND lower(email) = public.my_email() LOOP
    INSERT INTO public.org_members (org_id, user_id, email, role) VALUES (inv.org_id, auth.uid(), public.my_email(), inv.role)
      ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role;
    UPDATE public.org_invites SET accepted_at = now() WHERE id = inv.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_invites ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organisations, public.org_members, public.org_invites TO authenticated;
GRANT ALL ON public.organisations, public.org_members, public.org_invites TO service_role;
CREATE POLICY "org select" ON public.organisations FOR SELECT TO authenticated USING (public.is_org_member(id) OR created_by = auth.uid());
CREATE POLICY "org insert" ON public.organisations FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "org update" ON public.organisations FOR UPDATE TO authenticated USING (public.org_role(id) = 'Admin');
CREATE POLICY "org delete" ON public.organisations FOR DELETE TO authenticated USING (public.org_role(id) = 'Admin');
CREATE POLICY "members select" ON public.org_members FOR SELECT TO authenticated USING (public.is_org_member(org_id));
CREATE POLICY "members admin" ON public.org_members FOR ALL TO authenticated USING (public.org_role(org_id) = 'Admin') WITH CHECK (public.org_role(org_id) = 'Admin');
CREATE POLICY "invites select" ON public.org_invites FOR SELECT TO authenticated USING (public.org_role(org_id) = 'Admin' OR lower(email) = public.my_email());
CREATE POLICY "invites admin" ON public.org_invites FOR ALL TO authenticated USING (public.org_role(org_id) = 'Admin') WITH CHECK (public.org_role(org_id) = 'Admin');

-- ---------- Projects and configurations shared through the organisation ----------
ALTER TABLE public.projects ADD COLUMN org_id uuid REFERENCES public.organisations(id) ON DELETE SET NULL;
GRANT INSERT (org_id), UPDATE (org_id) ON public.projects TO authenticated;
DROP POLICY "own projects select" ON public.projects;
DROP POLICY "own projects insert" ON public.projects;
DROP POLICY "own projects update" ON public.projects;
DROP POLICY "own projects delete" ON public.projects;
CREATE POLICY "projects select" ON public.projects FOR SELECT TO authenticated USING (owner_id = auth.uid() OR (org_id IS NOT NULL AND public.is_org_member(org_id)));
CREATE POLICY "projects insert" ON public.projects FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND (org_id IS NULL OR public.is_org_member(org_id)));
CREATE POLICY "projects update" ON public.projects FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.org_role(org_id) IN ('Admin', 'Design Engineer / Consultant', 'Detailer'))
  WITH CHECK (org_id IS NULL OR public.is_org_member(org_id));
CREATE POLICY "projects delete" ON public.projects FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.org_role(org_id) = 'Admin');

DROP POLICY "own configs select" ON public.configurations;
DROP POLICY "own configs update" ON public.configurations;
DROP POLICY "own configs insert" ON public.configurations;
CREATE POLICY "configs select" ON public.configurations FOR SELECT TO authenticated USING (public.can_see_config(id));
CREATE POLICY "configs insert" ON public.configurations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id AND (project_id IS NULL OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND (p.owner_id = auth.uid() OR (p.org_id IS NOT NULL AND public.org_role(p.org_id) NOT IN ('Viewer'))))));
CREATE POLICY "configs update" ON public.configurations FOR UPDATE TO authenticated
  USING (public.can_edit_config(id))
  WITH CHECK (project_id IS NULL OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND (p.owner_id = auth.uid() OR (p.org_id IS NOT NULL AND public.is_org_member(p.org_id)))));

DROP POLICY "own versions select" ON public.configuration_versions;
DROP POLICY "own versions insert" ON public.configuration_versions;
CREATE POLICY "versions select" ON public.configuration_versions FOR SELECT TO authenticated USING (public.can_see_config(configuration_id));
CREATE POLICY "versions insert" ON public.configuration_versions FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND public.can_edit_config(configuration_id));
DROP POLICY "own events select" ON public.configuration_events;
CREATE POLICY "events select" ON public.configuration_events FOR SELECT TO authenticated USING (public.can_see_config(configuration_id));

-- Status changes checked against the caller's role (scope §3, §5.3).
CREATE OR REPLACE FUNCTION public.guard_config_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := public.config_role(NEW.id);
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND auth.uid() IS NOT NULL THEN
    IF r IS NULL OR r = 'Viewer' THEN RAISE EXCEPTION 'Your role cannot change status'; END IF;
    IF NEW.status IN ('Approved', 'Rejected') AND r NOT IN ('Admin', 'Design Engineer / Consultant') THEN RAISE EXCEPTION 'Only a Design Engineer or Admin can % a configuration', lower(NEW.status); END IF;
    IF (NEW.status IN ('Issued', 'Superseded') OR (OLD.status = 'Issued' AND NEW.status = 'Draft')) AND r NOT IN ('Admin', 'Design Engineer / Consultant', 'Detailer') THEN RAISE EXCEPTION 'Only a Detailer or above can issue, supersede or revise'; END IF;
    IF NEW.status = 'Issued' AND OLD.status <> 'Approved' THEN RAISE EXCEPTION 'Only an approved configuration can be issued'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER config_status_guard BEFORE UPDATE OF status ON public.configurations FOR EACH ROW EXECUTE FUNCTION public.guard_config_status();

-- ---------- Rule sets and rate sets: versioned, approval recorded server-side ----------
CREATE TABLE public.rule_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid REFERENCES public.organisations(id) ON DELETE CASCADE,
  product text NOT NULL, code text NOT NULL, version integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Superseded')),
  data jsonb NOT NULL DEFAULT '[]'::jsonb, note text,
  created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_by_email text, approved_at timestamptz,
  UNIQUE (code, version)
);
CREATE TABLE public.rate_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid REFERENCES public.organisations(id) ON DELETE CASCADE,
  code text NOT NULL, version integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Superseded')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb, effective_from date, note text,
  created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_by_email text, approved_at timestamptz,
  UNIQUE (code, version)
);
CREATE OR REPLACE FUNCTION public.handle_library_version() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  EXECUTE format('SELECT coalesce(max(version), 0) + 1 FROM public.%I WHERE code = $1', TG_TABLE_NAME) INTO NEW.version USING NEW.code;
  NEW.status := 'Draft'; NEW.approved_by := NULL; NEW.approved_by_email := NULL; NEW.approved_at := NULL;
  NEW.created_by := auth.uid(); NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_library_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text := CASE WHEN NEW.org_id IS NULL THEN CASE WHEN OLD.created_by = auth.uid() THEN 'Admin' END ELSE public.org_role(NEW.org_id) END;
        approvers text[] := CASE WHEN TG_TABLE_NAME = 'rule_sets' THEN ARRAY['Admin', 'Design Engineer / Consultant'] ELSE ARRAY['Admin', 'Estimator'] END;
BEGIN
  IF OLD.status <> 'Draft' AND (NEW.data IS DISTINCT FROM OLD.data OR NEW.status = 'Draft') THEN RAISE EXCEPTION 'Approved versions are read-only; create a new draft version'; END IF;
  IF NEW.status = 'Approved' AND OLD.status = 'Draft' THEN
    IF r IS NULL OR NOT (r = ANY (approvers)) THEN RAISE EXCEPTION 'Your role cannot approve this set'; END IF;
    NEW.approved_by := auth.uid(); NEW.approved_by_email := public.my_email(); NEW.approved_at := now();
    EXECUTE format('UPDATE public.%I SET status = ''Superseded'' WHERE code = $1 AND id <> $2 AND status = ''Approved''', TG_TABLE_NAME) USING NEW.code, NEW.id;
  ELSE
    NEW.approved_by := OLD.approved_by; NEW.approved_by_email := OLD.approved_by_email; NEW.approved_at := OLD.approved_at;
  END IF;
  NEW.version := OLD.version; NEW.code := OLD.code; NEW.created_by := OLD.created_by;
  RETURN NEW;
END $$;
CREATE TRIGGER rule_sets_version BEFORE INSERT ON public.rule_sets FOR EACH ROW EXECUTE FUNCTION public.handle_library_version();
CREATE TRIGGER rate_sets_version BEFORE INSERT ON public.rate_sets FOR EACH ROW EXECUTE FUNCTION public.handle_library_version();
CREATE TRIGGER rule_sets_guard BEFORE UPDATE ON public.rule_sets FOR EACH ROW EXECUTE FUNCTION public.guard_library_update();
CREATE TRIGGER rate_sets_guard BEFORE UPDATE ON public.rate_sets FOR EACH ROW EXECUTE FUNCTION public.guard_library_update();
ALTER TABLE public.rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_sets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.rule_sets, public.rate_sets TO authenticated;
GRANT ALL ON public.rule_sets, public.rate_sets TO service_role;
CREATE POLICY "rules select" ON public.rule_sets FOR SELECT TO authenticated USING (created_by = auth.uid() OR (org_id IS NOT NULL AND public.is_org_member(org_id)));
CREATE POLICY "rules insert" ON public.rule_sets FOR INSERT TO authenticated WITH CHECK (org_id IS NULL OR public.org_role(org_id) IN ('Admin', 'Design Engineer / Consultant'));
CREATE POLICY "rules update" ON public.rule_sets FOR UPDATE TO authenticated USING (created_by = auth.uid() OR public.org_role(org_id) IN ('Admin', 'Design Engineer / Consultant'));
CREATE POLICY "rates select" ON public.rate_sets FOR SELECT TO authenticated USING (created_by = auth.uid() OR (org_id IS NOT NULL AND public.is_org_member(org_id)));
CREATE POLICY "rates insert" ON public.rate_sets FOR INSERT TO authenticated WITH CHECK (org_id IS NULL OR public.org_role(org_id) IN ('Admin', 'Estimator'));
CREATE POLICY "rates update" ON public.rate_sets FOR UPDATE TO authenticated USING (created_by = auth.uid() OR public.org_role(org_id) IN ('Admin', 'Estimator'));

-- ---------- Audit log and export history ----------
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid, entity text NOT NULL, entity_id uuid, action text NOT NULL, detail text,
  actor uuid DEFAULT auth.uid(), actor_email text DEFAULT public.my_email(), at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.export_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id uuid REFERENCES public.configurations(id) ON DELETE SET NULL,
  file text NOT NULL, format text NOT NULL, stamp text, version_no integer,
  created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_jobs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.audit_log TO authenticated;
GRANT SELECT, INSERT ON public.export_jobs TO authenticated;
GRANT ALL ON public.audit_log, public.export_jobs TO service_role;
CREATE POLICY "audit select" ON public.audit_log FOR SELECT TO authenticated USING (actor = auth.uid() OR (org_id IS NOT NULL AND public.org_role(org_id) = 'Admin'));
CREATE POLICY "exports select" ON public.export_jobs FOR SELECT TO authenticated USING (created_by = auth.uid() OR (configuration_id IS NOT NULL AND public.can_see_config(configuration_id)));
CREATE POLICY "exports insert" ON public.export_jobs FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND (configuration_id IS NULL OR public.can_see_config(configuration_id)));

CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE org uuid; act text; det text;
BEGIN
  IF TG_TABLE_NAME IN ('rule_sets', 'rate_sets') THEN
    org := NEW.org_id;
    act := CASE WHEN TG_OP = 'INSERT' THEN 'Draft created' WHEN NEW.status <> OLD.status THEN NEW.status ELSE 'Edited' END;
    det := NEW.code || ' v' || NEW.version;
  ELSIF TG_TABLE_NAME = 'export_jobs' THEN
    org := (SELECT p.org_id FROM public.configurations c JOIN public.projects p ON p.id = c.project_id WHERE c.id = NEW.configuration_id);
    act := 'Exported'; det := NEW.file || coalesce(' · ' || NEW.stamp, '');
  ELSIF TG_TABLE_NAME = 'configuration_events' THEN
    org := (SELECT p.org_id FROM public.configurations c JOIN public.projects p ON p.id = c.project_id WHERE c.id = NEW.configuration_id);
    act := NEW.action; det := NEW.detail;
  ELSIF TG_TABLE_NAME = 'org_members' THEN
    org := coalesce(NEW.org_id, OLD.org_id); act := 'Member ' || lower(TG_OP); det := coalesce(NEW.email, OLD.email) || coalesce(' · ' || NEW.role, '');
  END IF;
  INSERT INTO public.audit_log (org_id, entity, entity_id, action, detail) VALUES (org, TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.id END, act, det);
  RETURN coalesce(NEW, OLD);
EXCEPTION WHEN undefined_column THEN
  INSERT INTO public.audit_log (org_id, entity, action, detail) VALUES (org, TG_TABLE_NAME, coalesce(act, TG_OP), det);
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER audit_rule_sets AFTER INSERT OR UPDATE ON public.rule_sets FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_rate_sets AFTER INSERT OR UPDATE ON public.rate_sets FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_exports AFTER INSERT ON public.export_jobs FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_config_events AFTER INSERT ON public.configuration_events FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_members AFTER INSERT OR UPDATE OR DELETE ON public.org_members FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ---------- Comments and in-app notifications ----------
CREATE TABLE public.config_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id uuid NOT NULL REFERENCES public.configurations(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  author uuid NOT NULL DEFAULT auth.uid(), author_email text NOT NULL DEFAULT public.my_email(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL, text text NOT NULL, configuration_id uuid REFERENCES public.configurations(id) ON DELETE CASCADE,
  read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.config_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.config_comments TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.config_comments, public.notifications TO service_role;
CREATE POLICY "comments select" ON public.config_comments FOR SELECT TO authenticated USING (public.can_see_config(configuration_id));
CREATE POLICY "comments insert" ON public.config_comments FOR INSERT TO authenticated WITH CHECK (author = auth.uid() AND public.can_see_config(configuration_id));
CREATE POLICY "notifications own" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "notifications read" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- Who to tell: the owner, and for reviews the organisation's approvers.
CREATE OR REPLACE FUNCTION public.notify_config() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; org uuid; msg text;
BEGIN
  SELECT * INTO c FROM public.configurations WHERE id = NEW.configuration_id;
  org := (SELECT org_id FROM public.projects WHERE id = c.project_id);
  IF TG_TABLE_NAME = 'config_comments' THEN
    msg := public.my_email() || ' commented on ' || c.name || ': ' || left(NEW.body, 120);
    INSERT INTO public.notifications (user_id, text, configuration_id)
      SELECT DISTINCT u, msg, c.id FROM (SELECT c.owner_id AS u UNION SELECT author FROM public.config_comments WHERE configuration_id = c.id) x WHERE u <> auth.uid();
  ELSIF NEW.action = 'Status changed' THEN
    msg := c.name || ': ' || NEW.detail || ' by ' || public.my_email();
    IF NEW.detail LIKE '%→ In review' AND org IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, text, configuration_id)
        SELECT user_id, msg || ' — review requested', c.id FROM public.org_members WHERE org_id = org AND role IN ('Admin', 'Design Engineer / Consultant') AND user_id <> auth.uid();
    END IF;
    IF c.owner_id <> auth.uid() THEN INSERT INTO public.notifications (user_id, text, configuration_id) VALUES (c.owner_id, msg, c.id); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER notify_comments AFTER INSERT ON public.config_comments FOR EACH ROW EXECUTE FUNCTION public.notify_config();
CREATE TRIGGER notify_status AFTER INSERT ON public.configuration_events FOR EACH ROW EXECUTE FUNCTION public.notify_config();

-- ---------- Published presets ----------
CREATE TABLE public.presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid REFERENCES public.organisations(id) ON DELETE CASCADE,
  product text NOT NULL, name text NOT NULL, inputs jsonb NOT NULL,
  published boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.presets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.presets TO authenticated;
GRANT ALL ON public.presets TO service_role;
CREATE POLICY "presets select" ON public.presets FOR SELECT TO authenticated USING (created_by = auth.uid() OR (published AND (org_id IS NULL OR public.is_org_member(org_id))));
CREATE POLICY "presets write" ON public.presets FOR ALL TO authenticated
  USING (created_by = auth.uid() OR public.org_role(org_id) = 'Admin')
  WITH CHECK (org_id IS NULL OR public.org_role(org_id) = 'Admin');

REVOKE EXECUTE ON FUNCTION public.handle_org_created(), public.guard_config_status(), public.handle_library_version(), public.guard_library_update(), public.audit_row(), public.notify_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_invites(), public.my_email(), public.org_role(uuid), public.is_org_member(uuid), public.config_role(uuid), public.can_see_config(uuid), public.can_edit_config(uuid) TO authenticated;


