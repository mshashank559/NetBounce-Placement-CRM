-- ============================================================
-- Migration: Add Xmas KPIs to get_admin_dashboard_stats RPC
--
-- The Admin dashboard Xmas Enrollment / Xmas Convert-to-closed
-- cards were computed from the full 9k+ lead hydration on the
-- client, which often loads late or fails silently, showing 0.
-- Count them server-side so admins always see company-wide totals.
-- ============================================================

DROP FUNCTION IF EXISTS public.get_admin_dashboard_stats();

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_leads      BIGINT;
  v_pipeline         BIGINT;
  v_closures         BIGINT;
  v_revenue          NUMERIC;
  v_xmas_enrollment  BIGINT;
  v_xmas_converted   BIGINT;
  result             JSON;
BEGIN
  -- Total leads in the system
  SELECT COUNT(*) INTO v_total_leads
  FROM public.leads;

  -- Pipeline = leads NOT in a terminal state
  SELECT COUNT(*) INTO v_pipeline
  FROM public.leads
  WHERE lead_status NOT IN ('Closed', 'Non Interested');

  -- Closures count from lead_closures table
  SELECT COUNT(*) INTO v_closures
  FROM public.lead_closures;

  -- Revenue: sum of slot1_amount + slot2_amount + additional_slots paid amounts
  SELECT COALESCE(SUM(
    CASE WHEN slot1 = TRUE THEN COALESCE(slot1_amount, 0) ELSE 0 END
    + CASE WHEN slot2 = TRUE THEN COALESCE(slot2_amount, 0) ELSE 0 END
    + COALESCE((
        SELECT SUM((item->>'amount')::NUMERIC)
        FROM jsonb_array_elements(COALESCE(additional_slots, '[]'::jsonb)) AS item
        WHERE (item->>'paid')::BOOLEAN = TRUE
      ), 0)
  ), 0) INTO v_revenue
  FROM public.lead_closures;

  -- Xmas Enrollment: all leads currently in 'Xmas' status (company-wide)
  SELECT COUNT(*) INTO v_xmas_enrollment
  FROM public.leads
  WHERE lead_status = 'Xmas';

  -- Xmas Convert to closed: Xmas leads whose 8-day marketing window has elapsed
  -- (same definition the member/TL dashboards use client-side)
  SELECT COUNT(*) INTO v_xmas_converted
  FROM public.leads
  WHERE lead_status = 'Xmas'
    AND marketing_start = TRUE
    AND marketing_started_at IS NOT NULL
    AND marketing_started_at <= now() - INTERVAL '8 days';

  -- Build and return the JSON result
  SELECT json_build_object(
    'totalLeads',      v_total_leads,
    'pipeline',        v_pipeline,
    'closures',        v_closures,
    'revenue',         v_revenue,
    'xmasEnrollment',  v_xmas_enrollment,
    'xmasConverted',   v_xmas_converted
  ) INTO result;

  RETURN result;
END;
$$;

-- Grant execute permission to authenticated users only
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;
