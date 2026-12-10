import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { invalidateLeadsCache } from '@/lib/leads';

/**
 * useLeadsRealtime
 *
 * Subscribes to Supabase Realtime INSERT/UPDATE/DELETE events on the `leads`
 * and `lead_closures` tables. When any change is detected, it invalidates the
 * relevant React Query caches so every panel (Leads page, Admin Dashboard,
 * KPI cards) refreshes automatically without a full page reload.
 *
 * This hook should be mounted ONCE at the layout level (DashboardLayout).
 */
export const useLeadsRealtime = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    // Subscribe to all changes on the leads table
    const leadsChannel = supabase
      .channel('leads-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads' },
        () => {
          // Clear in-memory + snapshot caches and trigger background refetch
          invalidateLeadsCache();
          queryClient.invalidateQueries({ queryKey: ['leads'] });
          queryClient.invalidateQueries({ queryKey: ['all-leads-admin'] });
          queryClient.invalidateQueries({ queryKey: ['all-leads-pa'] });
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard-leads'] });
          queryClient.invalidateQueries({ queryKey: ['bd-member-leads-paginated'] });
          queryClient.invalidateQueries({ queryKey: ['bd-member-leads-stats'] });
          queryClient.invalidateQueries({ queryKey: ['bdtl-leads-master'] });
          queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
          queryClient.invalidateQueries({ queryKey: ['sm-leads-paginated'] });
          queryClient.invalidateQueries({ queryKey: ['all-leads-accountant'] });
          queryClient.invalidateQueries({ queryKey: ['account-closures'] });
          queryClient.invalidateQueries({ queryKey: ['admin-global-instant'] });
          queryClient.invalidateQueries({ queryKey: ['pa-global-instant'] });
          queryClient.invalidateQueries({ queryKey: ['bd-global-instant'] });
          queryClient.invalidateQueries({ queryKey: ['salestl-global-instant'] });
        }
      )
      .subscribe();

    // Subscribe to changes on lead_closures table (affects Revenue KPIs)
    const closuresChannel = supabase
      .channel('closures-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lead_closures' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['all-closures-admin'] });
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] });
          queryClient.invalidateQueries({ queryKey: ['account-closures'] });
          queryClient.invalidateQueries({ queryKey: ['all-leads-accountant'] });
        }
      )
      .subscribe();

    // Subscribe to changes on payment_ledgers table
    const ledgersChannel = supabase
      .channel('ledgers-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_ledgers' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['account-closures'] });
        }
      )
      .subscribe();

    // Cleanup subscriptions when the layout unmounts (e.g., user logs out)
    return () => {
      supabase.removeChannel(leadsChannel);
      supabase.removeChannel(closuresChannel);
      supabase.removeChannel(ledgersChannel);
    };
  }, [queryClient]);
};
