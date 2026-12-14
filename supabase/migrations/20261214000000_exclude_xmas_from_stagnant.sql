-- ==============================================================================
-- Migration: Exclude 'Xmas' leads from the automated Stagnant sweep + repair
--
-- Xmas leads run on a marketing timer (marketing_start / 8-day window), not the
-- follow-up SLA. The update_stagnant_leads() function only protected
-- Closed / Non Interested / Stagnant, so Xmas leads with a missed follow-up
-- were silently flipped to Stagnant, deflating the Xmas Enrollment KPI.
-- ==============================================================================

-- 1. Repair leads that the system auto-flipped from 'Xmas' to 'Stagnant'
--    (identified from the audit trail: system user, Xmas -> Stagnant, auto template)
UPDATE public.leads l
SET lead_status = 'Xmas'
WHERE l.lead_status = 'Stagnant'
  AND l.unique_id IN (
    -- Latest STATUS_CHANGE per lead must be the system auto-stagnant one
    SELECT DISTINCT ON (h.lead_id) h.lead_id
    FROM public.lead_history_logs h
    WHERE h.action_type = 'STATUS_CHANGE'
      AND h.old_value = 'Xmas'
      AND h.new_value = 'Stagnant'
      AND h.changed_by = '00000000-0000-0000-0000-000000000000'
      AND h.comments LIKE 'System Notification:%'
    ORDER BY h.lead_id, h.created_at DESC
  );

-- 2. Protect 'Xmas' from future auto-stagnant sweeps
CREATE OR REPLACE FUNCTION public.update_stagnant_leads()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  -- Iterate through active leads whose next follow-up date has passed (excluding weekends)
  FOR r IN
    SELECT unique_id, lead_status, assigned_to, name, next_followup_date
    FROM public.leads
    WHERE next_followup_date IS NOT NULL
      AND public.get_working_days_diff(next_followup_date, CURRENT_DATE) >= 1
      AND lead_status NOT IN ('Closed', 'Non Interested', 'Stagnant', 'Xmas')
  LOOP
    -- Update lead status to Stagnant
    UPDATE public.leads
    SET lead_status = 'Stagnant'
    WHERE unique_id = r.unique_id;

    -- Log this automatic change to lead history
    -- We use '00000000-0000-0000-0000-000000000000' as the system identifier.
    -- Since it does not correspond to any user profile, the UI (LeadDetailDialog and LeadHistorySidebar)
    -- will display 'System' as the author.
    INSERT INTO public.lead_history_logs (lead_id, changed_by, action_type, old_value, new_value, comments)
    VALUES (
      r.unique_id,
      '00000000-0000-0000-0000-000000000000',
      'STATUS_CHANGE',
      r.lead_status,
      'Stagnant',
      'System Notification: Since no follow-up was recorded for ' || r.name || ' on the scheduled follow-up date (' || to_char(r.next_followup_date, 'FMDD Month YYYY') || '), this lead has been automatically marked as Stagnant. Kindly complete the follow-up to remove the Stagnant status.'
    );

    -- Dispatch notification to the assigned salesperson
    IF r.assigned_to IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, lead_id)
      VALUES (
        r.assigned_to,
        '⚠️ Lead Stagnant',
        'System Notification: Since no follow-up was recorded for ' || r.name || ' on the scheduled follow-up date (' || to_char(r.next_followup_date, 'FMDD Month YYYY') || '), this lead has been automatically marked as Stagnant. Kindly complete the follow-up to remove the Stagnant status.',
        'stagnant',
        r.unique_id
      );
    END IF;
  END LOOP;
END;
$$;

-- 3. Grant execution permissions on function
GRANT EXECUTE ON FUNCTION public.update_stagnant_leads() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_stagnant_leads() TO anon;
GRANT EXECUTE ON FUNCTION public.update_stagnant_leads() TO service_role;
