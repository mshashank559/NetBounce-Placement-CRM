import React, { useState, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllLeads, fetchGlobalLeadsPage, getCachedGlobalLeadsPage, invalidateLeadsCache } from '@/lib/leads';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectSeparator } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { TrendingUp, CheckCircle, Phone, DollarSign, AlertTriangle, Clock, UserPlus, Eye, Search, RefreshCw, XCircle, Gift, Sparkles, Calendar } from 'lucide-react';
import LeadDetailDialog from './LeadDetailDialog';
import CallActivityDialog from './CallActivityDialog';
import { getWorkingDaysDifference, getISTYearAndMonth, getISTDateString, formatToISTDateString, getBDBusinessDate, isInCurrentShift, getShiftStart, getUSShiftRange } from '@/lib/dateUtils';
import { useDeferredRender } from '@/hooks/useDeferredRender';
import { DebouncedSearchInput } from '@/components/ui/DebouncedSearchInput';
import {
  LineChart, Line, BarChart, Bar, LabelList,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, Cell
} from 'recharts';

const COLORS = ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899'];

const formatDate = (dateString?: string) => formatToISTDateString(dateString);
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const STATUS_FUNNEL = ['New','DNR1','DNR2','DNR3','Connected','Qualified','Hot Prospect','Closed'];

interface SalesTLReassignDropdownMenuProps {
  candidates: any[];
  onSelect: (memberId: string) => void;
  onClose: () => void;
}

const SalesTLReassignDropdownMenu: React.FC<SalesTLReassignDropdownMenuProps> = ({ candidates, onSelect, onClose }) => {
  const [search, setSearch] = React.useState('');
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    return () => document.removeEventListener('mousedown', handleClickOutside, true);
  }, [onClose]);

  const filteredCandidates = React.useMemo(() => {
    const sorted = [...candidates].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    if (!search.trim()) return sorted;
    const q = search.toLowerCase();
    return sorted.filter(c => (c.full_name || '').toLowerCase().includes(q));
  }, [candidates, search]);

  return (
    <div
      ref={menuRef}
      className="absolute right-0 mt-1.5 w-60 rounded-md border border-border bg-popover text-popover-foreground shadow-md z-50 p-1 flex flex-col max-h-[300px]"
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-border/50">
        <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <Input
          placeholder="Search team member..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 text-xs border-0 bg-transparent p-0 focus-visible:ring-0 focus-visible:ring-offset-0"
        />
      </div>
      <div className="overflow-y-auto flex-1 mt-1 space-y-0.5 max-h-[220px]">
        {filteredCandidates.length === 0 ? (
          <div className="text-[11px] text-muted-foreground text-center py-2">No team members found</div>
        ) : (
          filteredCandidates.map((c) => (
            <button
              key={c.user_id}
              onClick={() => onSelect(c.user_id)}
              className="w-full text-left px-2 py-1.5 text-xs rounded-sm hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              {c.full_name}
            </button>
          ))
        )}
      </div>
    </div>
  );
};

const SalesTLDashboard: React.FC = () => {
  const { user, profile, role } = useAuth();
  const queryClient = useQueryClient();
  const renderDeferred = useDeferredRender(80);

  const [viewMode, setViewMode] = useState('team'); // 'personal', 'team', or 'global'
  const [selectedLead, setSelectedLead] = useState<any>(null);
  const [callLead, setCallLead] = useState<any>(null);
  const [reassigningLeadId, setReassigningLeadId] = useState<string | null>(null);
  const [monthFilter, setMonthFilter] = useState(() => {
    const saved = localStorage.getItem('netbounce_crm_month_filter_month_num');
    return saved || 'all';
  });
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [nameSearch, setNameSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [globalMemberFilter, setGlobalMemberFilter] = useState('all');
  const [globalLeadGenFilter, setGlobalLeadGenFilter] = useState('all');
  const [leadsPage, setLeadsPage] = useState(1);
  const PAGE_SIZE = 50;

  React.useEffect(() => {
    setLeadsPage(1);
  }, [viewMode, monthFilter, dateFrom, dateTo, nameSearch, statusFilter, globalMemberFilter, globalLeadGenFilter]);

  // ── Fetch all team leads (assigned to me or my team) ──
  const { data: leadsData } = useQuery({
    queryKey: ['salestl-leads', user?.id, role, viewMode],
    queryFn: async () => {
      if (role === 'SALES_TL' && viewMode !== 'global') {
        const { data: teamProfiles } = await supabase
          .from('profiles')
          .select('user_id')
          .or(`reports_to.eq.${user!.id},user_id.eq.${user!.id}`);
        const teamUserIds = teamProfiles?.map(p => p.user_id) || [user!.id];

        let allLeads: any[] = [];
        let from = 0;
        const step = 1000;
        let hasMore = true;
        
        while (hasMore) {
          const { data, error } = await supabase
            .from('leads')
            .select('*')
            .or(`assigned_to.in.(${teamUserIds.join(',')}),team_lead_id.eq.${user!.id},lead_generated_by.in.(${teamUserIds.join(',')})`)
            .order('created_at', { ascending: false })
            .range(from, from + step - 1);
            
          if (error) throw error;
          
          if (data && data.length > 0) {
            allLeads = [...allLeads, ...data];
            if (data.length < step) {
              hasMore = false;
            } else {
              from += step;
            }
          } else {
            hasMore = false;
          }
        }
        return allLeads;
      } else {
        return fetchAllLeads();
      }
    },
    enabled: !!user && !!role,
  });

  const leads = leadsData || [];

  // ── Instant Global View & background prefetch on mount ──
  const isUnfilteredStlGlobal =
    leadsPage === 1 &&
    !nameSearch.trim() &&
    !dateFrom &&
    !dateTo &&
    monthFilter === 'all' &&
    statusFilter === 'all' &&
    globalMemberFilter === 'all' &&
    globalLeadGenFilter === 'all';

  React.useEffect(() => {
    if (!user || !role) return;
    queryClient.prefetchQuery({
      queryKey: ['salestl-global-instant', 1, PAGE_SIZE, '', '', '', monthFilter, 'all', 'all', 'all'],
      queryFn: () =>
        fetchGlobalLeadsPage({
          page: 1,
          pageSize: PAGE_SIZE,
          month: monthFilter,
          requireAssigned: true,
          cacheScope: monthFilter === 'all' ? 'assigned' : undefined,
        }),
      staleTime: 60000,
    });
    if (role === 'SALES_TL' && viewMode !== 'global') {
      queryClient.prefetchQuery({
        queryKey: ['salestl-leads', user.id, role, 'global'],
        queryFn: () => fetchAllLeads(),
        staleTime: 60000,
      });
    }
  }, [user, role, viewMode, monthFilter, PAGE_SIZE, queryClient]);

  const { data: instantStlGlobal } = useQuery({
    queryKey: [
      'salestl-global-instant',
      leadsPage,
      PAGE_SIZE,
      nameSearch,
      dateFrom,
      dateTo,
      monthFilter,
      statusFilter,
      globalMemberFilter,
      globalLeadGenFilter,
    ],
    queryFn: () =>
      fetchGlobalLeadsPage({
        page: leadsPage,
        pageSize: PAGE_SIZE,
        search: nameSearch,
        dateFrom,
        dateTo,
        month: monthFilter,
        statusFilter,
        assignedTo: globalMemberFilter,
        generatedBy: globalLeadGenFilter,
        requireAssigned: true,
        cacheScope: monthFilter === 'all' ? 'assigned' : undefined,
      }),
    enabled: viewMode === 'global' && !leadsData,
    initialData: isUnfilteredStlGlobal ? getCachedGlobalLeadsPage('assigned') : undefined,
    initialDataUpdatedAt: 0,
    staleTime: 60000,
  });

  // ── Sales team members ──
  const { data: salesMembers = [] } = useQuery({
    queryKey: ['sales-team-members', user?.id, role],
    queryFn: async () => {
      const { data: roles } = await supabase.from('user_roles').select('user_id, role').in('role', ['SALES_TM', 'SALES_TL']);
      if (!roles?.length) return [];
      
      const tlIds = roles.filter(r => r.role === 'SALES_TL').map(r => r.user_id);
      const tmIds = roles.filter(r => r.role === 'SALES_TM').map(r => r.user_id);
      
      let tlQuery = supabase.from('profiles').select('*').in('user_id', tlIds) as any;
      if (role === 'SALES_TL') {
        tlQuery = tlQuery.eq('user_id', user!.id);
      }
      const { data: tlProfiles } = await tlQuery;
      
      let tmQuery = supabase.from('profiles').select('*').in('user_id', tmIds) as any;
      if (role === 'SALES_TL') {
        tmQuery = tmQuery.eq('reports_to', user!.id);
      }
      const { data: tmProfiles } = await tmQuery;
      
      const combined = [...(tlProfiles || []), ...(tmProfiles || [])];
      const uniqueMap: Record<string, any> = {};
      combined.forEach(p => {
        uniqueMap[p.user_id] = p;
      });
      return Object.values(uniqueMap);
    },
    enabled: !!user && !!role,
  });

  // ── All profiles map ──
  const { data: profiles = [] } = useQuery({
    queryKey: ['all-profiles-stl'],
    queryFn: async () => { const { data } = await supabase.from('profiles').select('*'); return data || []; }
  });

  // ── Fetch all sales users (TLs and TMs) for global view dropdown ──
  const { data: globalSalesUsers = [] } = useQuery({
    queryKey: ['global-sales-users'],
    queryFn: async () => {
      const { data: roles } = await supabase.from('user_roles').select('user_id').in('role', ['SALES_TM', 'SALES_TL']);
      if (!roles?.length) return [];
      const userIds = roles.map(r => r.user_id);
      const { data: profilesData } = await supabase.from('profiles').select('user_id, full_name').in('user_id', userIds);
      return (profilesData || []).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    },
    enabled: !!user && !!role,
  });

  // ── Fetch all BD users (LEAD_GEN and LEAD_TL) for global view dropdown ──
  const { data: bdUsers = [] } = useQuery({
    queryKey: ['global-bd-users-stl'],
    queryFn: async () => {
      const { data: roles } = await supabase.from('user_roles').select('user_id').in('role', ['LEAD_GEN', 'LEAD_TL']);
      if (!roles?.length) return [];
      const userIds = roles.map(r => r.user_id);
      const { data: profilesData } = await supabase.from('profiles').select('user_id, full_name').in('user_id', userIds);
      return (profilesData || []).sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    },
    enabled: !!user && !!role,
  });

  // ── Call & Follow-up activity logs ──
  const { data: callLogs = [] } = useQuery({
    queryKey: ['all-call-logs-tl', user?.id, role],
    queryFn: async () => {
      let teamUserIds = [user!.id];
      if (role === 'SALES_TL') {
        const { data: teamProfiles } = await supabase
          .from('profiles')
          .select('user_id')
          .or(`reports_to.eq.${user!.id},user_id.eq.${user!.id}`);
        if (teamProfiles?.length) {
          teamUserIds = teamProfiles.map(p => p.user_id);
        }
      }

      const { data: cLogs } = await supabase
        .from('call_logs')
        .select('*')
        .in('user_id', teamUserIds);

      const { data: fLogs } = await supabase
        .from('followups')
        .select('*')
        .in('user_id', teamUserIds);

      const combined: any[] = [];
      (cLogs || []).forEach(c => {
        combined.push({
          id: c.id,
          user_id: c.user_id,
          lead_id: c.lead_id,
          call_date: c.call_date || getBDBusinessDate(c.created_at) || getISTDateString(c.created_at),
          call_count: c.call_count || 1
        });
      });
      (fLogs || []).forEach(f => {
        combined.push({
          id: f.id,
          user_id: f.user_id,
          lead_id: f.lead_id,
          call_date: getBDBusinessDate(f.created_at) || getISTDateString(f.created_at),
          call_count: 1
        });
      });

      return combined;
    },
    enabled: !!user && !!role,
  });

  // ── Closures with payment ──
  const { data: closureData = [] } = useQuery({
    queryKey: ['all-closures-stl', user?.id, role, viewMode],
    queryFn: async () => {
      if (role === 'SALES_TL') {
        const viewType = viewMode === 'personal' ? 'my_view' : 'team_view';
        const { data, error } = await (supabase as any).rpc('get_revenue_closures_v2', { view_type: viewType });
        if (!error && data) return data;
      }
      const { data } = await supabase.from('lead_closures').select('*, leads(*)');
      return data || [];
    },
    enabled: !!user && !!role,
  });

  // ── Filters ──
  const myTeamIds = useMemo(() => new Set(salesMembers.map(m => m.user_id)), [salesMembers]);

  const filteredLeads = useMemo(() => {
    const list = leads.filter(l => {
      if (viewMode === 'personal' && l.assigned_to !== user?.id) return false;
      if (viewMode === 'team') {
        const isAssignedToMeOrTeam = l.assigned_to && (myTeamIds.has(l.assigned_to) || l.assigned_to === user?.id);
        const isMyTeamLead = l.team_lead_id === user?.id;
        const isGeneratedByMyTeam = l.lead_generated_by && (myTeamIds.has(l.lead_generated_by) || l.lead_generated_by === user?.id);
        if (!isAssignedToMeOrTeam && !isMyTeamLead && !isGeneratedByMyTeam) return false;
      }
      if (viewMode === 'global') {
        if (!l.assigned_to) return false;
      }
      // Global view member filter
      if (viewMode === 'global' && globalMemberFilter !== 'all' && l.assigned_to !== globalMemberFilter) return false;
      if (viewMode === 'global' && globalLeadGenFilter !== 'all' && l.lead_generated_by !== globalLeadGenFilter) return false;
      const { month: leadMonth } = getISTYearAndMonth(l.created_at);
      if (monthFilter !== 'all' && leadMonth !== parseInt(monthFilter)) return false;
      const istDateStr = getISTDateString(l.created_at);
      if (dateFrom && istDateStr < dateFrom) return false;
      if (dateTo && istDateStr > dateTo) return false;
      if (nameSearch.trim()) {
        const raw = nameSearch.trim().toLowerCase();
        const digits = raw.replace(/\D/g, '');
        const matchesName = l.name?.toLowerCase().includes(raw);
        const matchesEmail = l.email?.toLowerCase().includes(raw);
        const matchesPhone = digits.length >= 4 ? (l.phone?.replace(/\D/g, '').includes(digits) || l.phone?.toLowerCase().includes(raw)) : l.phone?.toLowerCase().includes(raw);
        const matchesId = String(l.display_id || '').toLowerCase().includes(raw) || (digits.length >= 2 && String(l.display_id || '').toLowerCase().includes(digits)) || String(l.unique_id || '').toLowerCase().includes(raw);
        if (!matchesName && !matchesEmail && !matchesPhone && !matchesId) return false;
      }
      if (statusFilter !== 'all' && l.lead_status !== statusFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return String(b.unique_id || '').localeCompare(String(a.unique_id || ''));
    });

    return list;
  }, [leads, viewMode, monthFilter, dateFrom, dateTo, nameSearch, statusFilter, user?.id, myTeamIds, globalMemberFilter, globalLeadGenFilter]);

  // ── Unassigned to team member (pool leads) ──
  const poolLeads = leads
    .filter(l => 
      (l.assigned_to === user?.id && l.assignment_type === 'Team') ||
      (!l.assigned_to && (l.team_lead_id === user?.id || (l.lead_generated_by && (myTeamIds.has(l.lead_generated_by) || l.lead_generated_by === user?.id))))
    )
    .sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return String(b.unique_id || '').localeCompare(String(a.unique_id || ''));
    });

  const isUsingInstantStlGlobal = viewMode === 'global' && !leadsData && !!instantStlGlobal;
  const stlTotalCount = isUsingInstantStlGlobal ? instantStlGlobal.totalCount : filteredLeads.length;
  const stlPageRows = useMemo(() => {
    if (isUsingInstantStlGlobal) return instantStlGlobal.leads;
    return filteredLeads.slice((leadsPage - 1) * PAGE_SIZE, leadsPage * PAGE_SIZE);
  }, [isUsingInstantStlGlobal, instantStlGlobal, filteredLeads, leadsPage, PAGE_SIZE]);

  // ── KPIs ──
  const { businessDate: today, start: shiftStart, end: shiftEnd } = getUSShiftRange();
  const activeLeads = filteredLeads.filter(l => l.lead_status !== 'Closed').length;

  // Xmas KPIs for Sales TL (Scoped strictly to filteredLeads based on My View / Team View)
  const xmasEnrollment = useMemo(() => {
    return filteredLeads.filter(l => l.lead_status === 'Xmas').length;
  }, [filteredLeads]);

  const xmasConvertToClosed = useMemo(() => {
    return filteredLeads.filter(l => {
      if (l.lead_status !== 'Xmas' || !l.marketing_start || !l.marketing_started_at) return false;
      const diffDays = (Date.now() - new Date(l.marketing_started_at).getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= 8;
    }).length;
  }, [filteredLeads]);
  
  const closures = useMemo(() => {
    const closedLeadsCount = filteredLeads.filter(l => l.lead_status === 'Closed').length;
    const closureDataMatchesCount = closureData.filter(c => {
      const lead = leads.find(l => l.unique_id === c.lead_id);
      if (!lead || lead.lead_status !== 'Closed') return false;
      if (viewMode === 'personal' && lead.assigned_to !== user?.id) return false;
      if (viewMode === 'team' && (!lead.assigned_to || (!myTeamIds.has(lead.assigned_to) && lead.assigned_to !== user?.id))) return false;
      if (viewMode === 'global') {
        if (!lead.assigned_to) return false;
        if (globalMemberFilter !== 'all' && lead.assigned_to !== globalMemberFilter) return false;
        if (globalLeadGenFilter !== 'all' && lead.lead_generated_by !== globalLeadGenFilter) return false;
      }
      if (monthFilter !== 'all') {
        const closureDate = c.created_at || lead.updated_at;
        const { month } = getISTYearAndMonth(closureDate);
        if (month !== parseInt(monthFilter)) return false;
      }
      const cDateStr = getISTDateString(c.created_at || lead.updated_at);
      if (dateFrom && cDateStr < dateFrom) return false;
      if (dateTo && cDateStr > dateTo) return false;
      return true;
    }).length;

    return Math.max(closedLeadsCount, closureDataMatchesCount);
  }, [closureData, leads, filteredLeads, viewMode, monthFilter, dateFrom, dateTo, user?.id, myTeamIds, globalMemberFilter, globalLeadGenFilter]);

  const filteredLeadIds = useMemo(() => new Set(filteredLeads.map(l => l.unique_id)), [filteredLeads]);

  const todayCalls = useMemo(() => {
    return callLogs
      .filter(c => {
        if (!filteredLeadIds.has(c.lead_id)) return false;
        if (c.call_date === today) return true;
        if (c.created_at) {
          const d = new Date(c.created_at);
          return d >= shiftStart && d <= shiftEnd;
        }
        return false;
      })
      .reduce((s, c) => s + (c.call_count || 0), 0);
  }, [callLogs, today, shiftStart, shiftEnd, filteredLeadIds]);

  const totalCalls = useMemo(() => {
    return callLogs
      .filter(c => {
        if (!c.call_date) return false;
        if (dateFrom && c.call_date < dateFrom) return false;
        if (dateTo && c.call_date > dateTo) return false;
        if (monthFilter && monthFilter !== 'all') {
          const parts = c.call_date.split('-');
          const m = parseInt(parts[1], 10);
          if (m !== parseInt(monthFilter)) return false;
        }
        return filteredLeadIds.has(c.lead_id);
      })
      .reduce((s, c) => s + (c.call_count || 0), 0);
  }, [callLogs, filteredLeadIds, monthFilter, dateFrom, dateTo]);

  const revenue = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const payments: { amount: number; date: string }[] = [];
    const seenClosureIds = new Set<string>();

    (closureData || []).forEach((c: any) => {
      if (c.id && seenClosureIds.has(c.id)) return;
      if (c.id) seenClosureIds.add(c.id);

      const assignedTo = c.assigned_to || c.lead_assigned_to || c.leads?.assigned_to || leads.find(l => l.unique_id === c.lead_id)?.assigned_to;
      if (viewMode === 'personal' && assignedTo && assignedTo !== user?.id) return;
      if (viewMode === 'team' && assignedTo && assignedTo !== user?.id && !myTeamIds.has(assignedTo)) return;

      // 1. Slot 1 (ONLY if slot1 is true / marked as paid)
      if (c.slot1 && Number(c.slot1_amount || c.upfront_amount) > 0) {
        payments.push({
          amount: Number(c.slot1_amount || c.upfront_amount),
          date: c.slot1_due_date || c.created_at
        });
      }
      // 2. Slot 2 (If slot2 is true/paid)
      if (c.slot2 && Number(c.slot2_amount) > 0) {
        payments.push({
          amount: Number(c.slot2_amount),
          date: c.next_slot_due_date || c.created_at
        });
      }
      // 3. Additional Slots
      if (Array.isArray(c.additional_slots)) {
        c.additional_slots.forEach((slot: any) => {
          if (slot.paid === true && Number(slot.amount) > 0) {
            payments.push({
              amount: Number(slot.amount),
              date: slot.due_date || slot.paid_at || c.created_at
            });
          }
        });
      }
    });

    return payments
      .filter(p => {
        if (!p.date) return false;
        const dStr = getISTDateString(p.date);
        if (dateFrom && dStr < dateFrom) return false;
        if (dateTo && dStr > dateTo) return false;
        if (!dateFrom && !dateTo) {
          const ist = getISTYearAndMonth(p.date);
          if (monthFilter && monthFilter !== 'all') {
            if (ist.month !== parseInt(monthFilter)) return false;
          } else {
            if (ist.year !== currentYear) return false;
          }
        }
        return true;
      })
      .reduce((sum, p) => sum + p.amount, 0);
  }, [closureData, leads, user?.id, myTeamIds, dateFrom, dateTo, monthFilter, viewMode]);

  // ── SLA Alerts ──
  const staleLeads = useMemo(() => {
    return leads.filter(l => {
      if (l.assigned_to !== user?.id && !myTeamIds.has(l.assigned_to)) return false;
      if (['Closed','Non Interested'].includes(l.lead_status || '')) return false;

      if (l.lead_status === 'New') {
        const assignmentDate = l.assigned_at ? new Date(l.assigned_at) : new Date(l.updated_at);
        const daysSinceAssignment = getWorkingDaysDifference(assignmentDate, new Date());
        return daysSinceAssignment > 5;
      }

      const hrs = (Date.now() - new Date(l.updated_at).getTime()) / 3600000;
      return hrs > 24;
    });
  }, [leads, myTeamIds, user?.id]);

  const concernLeads = useMemo(() => {
    return leads.filter(l => {
      if (l.assigned_to !== user?.id && !myTeamIds.has(l.assigned_to)) return false;
      return l.concern === true;
    });
  }, [leads, myTeamIds, user?.id]);

  // ── Follow-Up Alerts for Sales TL (Scoped to My View / Team View) ──
  const dueTodayLeads = useMemo(() => {
    return leads.filter(l => {
      if (viewMode === 'personal' && l.assigned_to !== user?.id) return false;
      if (viewMode === 'team' && l.assigned_to !== user?.id && !myTeamIds.has(l.assigned_to)) return false;
      return (
        l.next_followup_date === today &&
        !['Closed', 'Non Interested'].includes(l.lead_status || '')
      );
    });
  }, [leads, today, viewMode, user?.id, myTeamIds]);

  const overdueLeads = useMemo(() => {
    return leads.filter(l => {
      if (viewMode === 'personal' && l.assigned_to !== user?.id) return false;
      if (viewMode === 'team' && l.assigned_to !== user?.id && !myTeamIds.has(l.assigned_to)) return false;
      return (
        l.next_followup_date &&
        l.next_followup_date < today &&
        !['Closed', 'Non Interested', 'Stagnant'].includes(l.lead_status || '')
      );
    });
  }, [leads, today, viewMode, user?.id, myTeamIds]);



  // ── Chart Data ──
  const chartData = useMemo(() => {
    const isAllMonths = monthFilter === 'all' && !dateFrom && !dateTo;

    // Filter calls for selected view mode (personal vs team)
    const activeCalls = callLogs.filter(c => {
      if (viewMode === 'personal' && c.user_id !== user?.id) return false;
      if (viewMode === 'team' && c.user_id !== user?.id && !myTeamIds.has(c.user_id)) return false;
      return true;
    });

    if (isAllMonths) {
      // Group by Month (Jan - Dec)
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const monthMap: Record<number, number> = {};

      activeCalls.forEach(c => {
        const dateStr = c.call_date;
        if (!dateStr) return;
        const parts = dateStr.split('T')[0].split('-');
        if (parts.length >= 2) {
          const mIndex = parseInt(parts[1], 10) - 1;
          if (mIndex >= 0 && mIndex < 12) {
            monthMap[mIndex] = (monthMap[mIndex] || 0) + (c.call_count || 1);
          }
        }
      });

      const currentMonthIndex = new Date().getMonth();
      const callTrend: { date: string; calls: number }[] = [];
      for (let i = 0; i <= Math.max(currentMonthIndex, 7); i++) {
        if (i < 12) {
          callTrend.push({
            date: monthNames[i],
            calls: monthMap[i] || 0
          });
        }
      }

      const funnelData = STATUS_FUNNEL.map(s => ({
        name: s, value: filteredLeads.filter(l => l.lead_status === s).length
      }));

      const memberPerf = salesMembers.map(m => ({
        name: m.full_name?.split(' ')[0],
        leads: filteredLeads.filter(l => l.assigned_to === m.user_id).length,
        closed: filteredLeads.filter(l => l.assigned_to === m.user_id && l.lead_status === 'Closed').length,
      }));

      return { callTrend, funnelData, memberPerf, title: 'Monthly Call Trend' };
    } else {
      // Group by Day for selected date range or month
      const callMap: Record<string, number> = {};
      activeCalls.forEach(c => {
        const dateStr = c.call_date;
        if (!dateStr) return;

        if (dateFrom && dateStr < dateFrom) return;
        if (dateTo && dateStr > dateTo) return;
        if (monthFilter !== 'all') {
          const m = parseInt(dateStr.split('-')[1], 10);
          if (m !== parseInt(monthFilter)) return;
        }

        callMap[dateStr] = (callMap[dateStr] || 0) + (c.call_count || 1);
      });

      let dates = Object.keys(callMap).sort();
      if (dates.length === 0) {
        const todayObj = new Date();
        for (let i = 6; i >= 0; i--) {
          const d = new Date(todayObj);
          d.setDate(d.getDate() - i);
          const dStr = getISTDateString(d);
          dates.push(dStr);
        }
      }

      const callTrend = dates.map(d => ({
        date: d.length >= 10 ? d.slice(5) : d,
        calls: callMap[d] || 0
      }));

      const funnelData = STATUS_FUNNEL.map(s => ({
        name: s, value: filteredLeads.filter(l => l.lead_status === s).length
      }));

      const memberPerf = salesMembers.map(m => ({
        name: m.full_name?.split(' ')[0],
        leads: filteredLeads.filter(l => l.assigned_to === m.user_id).length,
        closed: filteredLeads.filter(l => l.assigned_to === m.user_id && l.lead_status === 'Closed').length,
      }));

      return { callTrend, funnelData, memberPerf, title: 'Daily Call Trend' };
    }
  }, [callLogs, filteredLeads, salesMembers, monthFilter, dateFrom, dateTo, viewMode, myTeamIds, user?.id]);

  // ── Assign lead mutation ──
  const assignMutation = useMutation({
    mutationFn: async ({ leadId, memberId }: { leadId: string; memberId: string }) => {
      const lead = leads.find(l => l.unique_id === leadId);
      const prevOwnerId = lead?.assigned_to;
      const prevOwnerName = prevOwnerId ? (profiles.find(p => p.user_id === prevOwnerId)?.full_name || 'Unknown') : 'Unassigned Pool';
      const performerName = profile?.full_name || profiles.find(p => p.user_id === user?.id)?.full_name || 'System';
      const memberName = salesMembers.find(m => m.user_id === memberId)?.full_name || 'salesperson';
      const msg = prevOwnerId
        ? `Lead "${lead?.name}" has been reassigned from ${prevOwnerName} to ${memberName} by ${performerName}.`
        : `Lead "${lead?.name}" has been assigned from ${prevOwnerName} to ${memberName} by ${performerName}.`;

      const { error: updateErr } = await supabase
        .from('leads')
        .update({ 
          assigned_to: memberId, 
          assignment_type: 'Personal',
          team_lead_id: user!.id 
        } as any)
        .eq('unique_id', leadId);
      if (updateErr) throw updateErr;

      const { error: notifErr } = await supabase.from('notifications').insert([
        { user_id: memberId, title: prevOwnerId ? 'Lead Reassigned' : 'Lead Assigned', message: msg, type: 'assignment', lead_id: leadId },
      ]);
      if (notifErr) console.warn('Notification insert warning:', notifErr);
    },
    onSuccess: () => { 
      invalidateLeadsCache();
      queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['team-queue-leads'] });
      queryClient.invalidateQueries({ queryKey: ['aging-leads'] });
      toast.success('Lead assigned!'); 
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ── Reassign for SLA ──
  const reassignMutation = useMutation({
    mutationFn: async ({ leadId, memberId }: { leadId: string; memberId: string }) => {
      const lead = leads.find(l => l.unique_id === leadId);
      const prevOwnerId = lead?.assigned_to;
      const prevOwnerName = prevOwnerId ? (profiles.find(p => p.user_id === prevOwnerId)?.full_name || 'Unknown') : 'Unassigned Pool';
      const performerName = profile?.full_name || profiles.find(p => p.user_id === user?.id)?.full_name || 'System';
      const memberName = salesMembers.find(m => m.user_id === memberId)?.full_name || 'salesperson';
      const msg = prevOwnerId
        ? `Lead "${lead?.name}" has been reassigned from ${prevOwnerName} to ${memberName} by ${performerName}.`
        : `Lead "${lead?.name}" has been assigned from ${prevOwnerName} to ${memberName} by ${performerName}.`;

      const { error: updateErr } = await supabase
        .from('leads')
        .update({ 
          assigned_to: memberId,
          team_lead_id: user!.id 
        } as any)
        .eq('unique_id', leadId);
      if (updateErr) throw updateErr;

      const notifs: any[] = [];
      notifs.push({
        user_id: memberId,
        title: prevOwnerId ? 'Lead Reassigned' : 'Lead Assigned',
        message: msg,
        type: 'reassign',
        lead_id: leadId
      });

      if (prevOwnerId && prevOwnerId !== memberId) {
        notifs.push({
          user_id: prevOwnerId,
          title: 'Lead Reassigned',
          message: msg,
          type: 'reassign',
          lead_id: leadId
        });
      }

      if (user!.id !== memberId && user!.id !== prevOwnerId) {
        notifs.push({
          user_id: user!.id,
          title: 'Lead Reassigned',
          message: msg,
          type: 'reassign',
          lead_id: leadId
        });
      }

      const { error: notifErr } = await supabase.from('notifications').insert(notifs);
      if (notifErr) console.warn('Notification insert warning:', notifErr);
    },
    onSuccess: () => { 
      invalidateLeadsCache();
      queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['team-queue-leads'] });
      queryClient.invalidateQueries({ queryKey: ['aging-leads'] });
      toast.success('Lead reassigned!'); 
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ── Sales TL Within-Team Reassignment ──
  const salesReassignLead = useMutation({
    mutationFn: async ({ leadId, newMemberId }: { leadId: string; newMemberId: string }) => {
      const { data: lead, error: fetchErr } = await supabase
        .from('leads')
        .select('name, assigned_to')
        .eq('unique_id', leadId)
        .single();
      if (fetchErr) throw fetchErr;

      const leadName = lead?.name || 'Lead';
      const oldAssigneeId = lead?.assigned_to;

      const { error: updateErr } = await supabase
        .from('leads')
        .update({
          assigned_to: newMemberId,
          assignment_type: 'Personal',
          team_lead_id: user!.id
        } as any)
        .eq('unique_id', leadId);
      if (updateErr) throw updateErr;

      await supabase.from('lead_history_logs').insert({
        lead_id: leadId,
        changed_by: user!.id,
        action_type: 'OWNER_CHANGE',
        old_value: oldAssigneeId || 'Unassigned',
        new_value: newMemberId,
        comments: `Reassigned within team by Sales TL.`
      });

      const oldName = oldAssigneeId ? (profiles.find(p => p.user_id === oldAssigneeId)?.full_name || 'Unknown') : 'Unassigned Pool';
      const newName = profiles.find(p => p.user_id === newMemberId)?.full_name || 'new salesperson';
      const performerName = profile?.full_name || profiles.find(p => p.user_id === user?.id)?.full_name || 'System';
      const msg = oldAssigneeId
        ? `Lead "${leadName}" has been reassigned from ${oldName} to ${newName} by ${performerName}.`
        : `Lead "${leadName}" has been assigned from ${oldName} to ${newName} by ${performerName}.`;

      const notifs: any[] = [];
      notifs.push({
        user_id: newMemberId,
        title: oldAssigneeId ? 'Lead Reassigned' : 'Lead Assigned',
        message: msg,
        type: 'reassign',
        lead_id: leadId
      });

      if (oldAssigneeId && oldAssigneeId !== newMemberId) {
        notifs.push({
          user_id: oldAssigneeId,
          title: 'Lead Reassigned',
          message: msg,
          type: 'reassign',
          lead_id: leadId
        });
      }

      if (user!.id !== newMemberId && user!.id !== oldAssigneeId) {
        notifs.push({
          user_id: user!.id,
          title: 'Lead Reassigned',
          message: msg,
          type: 'reassign',
          lead_id: leadId
        });
      }

      const { error: notifErr } = await supabase.from('notifications').insert(notifs);
      if (notifErr) console.warn('Notification insert warning:', notifErr);
    },
    onSuccess: () => {
      invalidateLeadsCache();
      queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['team-queue-leads'] });
      queryClient.invalidateQueries({ queryKey: ['aging-leads'] });
      toast.success('Lead reassigned successfully within team!');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resolveSalesConcernMutation = useMutation({
    mutationFn: async (leadId: string) => {
      // Find unresolved concern
      const { data: unresolved, error: fetchErr } = await supabase
        .from('concerns')
        .select('id, raised_by')
        .eq('lead_id', leadId)
        .eq('resolved', false)
        .limit(1)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (unresolved) {
        const { error: err1 } = await supabase.from('concerns').update({ resolved: true }).eq('id', unresolved.id);
        if (err1) throw err1;
      }

      const { error: err2 } = await supabase.from('leads').update({ concern: false }).eq('unique_id', leadId);
      if (err2) throw err2;

      if (unresolved) {
        const { data: lead } = await supabase.from('leads').select('name').eq('unique_id', leadId).single();
        await supabase.from('notifications').insert({
          user_id: unresolved.raised_by,
          title: '✅ Concern Resolved',
          message: `The concern raised for lead "${lead?.name || 'Lead'}" has been resolved by Sales Team Lead.`,
          type: 'concern_resolved',
          lead_id: leadId,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
      toast.success('Concern resolved successfully!');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const getName = (id: string | null) => profiles.find(p => p.user_id === id)?.full_name || '—';

  return (
    <div className="space-y-8 pb-12">

      {/* Header & Filters */}
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h1 className="text-2xl font-display font-bold">Sales Team Lead Dashboard</h1>
          <p className="text-sm text-muted-foreground">Full team execution control & revenue tracking</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={viewMode} onValueChange={setViewMode} className="w-[300px]">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="personal">My View</TabsTrigger>
              <TabsTrigger value="team">Team View</TabsTrigger>
              <TabsTrigger value="global">Global View</TabsTrigger>
            </TabsList>
          </Tabs>
          <DebouncedSearchInput value={nameSearch} onChange={setNameSearch} className="w-56" placeholder="Search name, id, email, phone..." />
          <Select value={monthFilter} onValueChange={(v) => { setMonthFilter(v); localStorage.setItem('netbounce_crm_month_filter_month_num', v); }} disabled={!!(dateFrom || dateTo)}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              {MONTHS.map((m, i) => <SelectItem key={m} value={String(i+1)}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {['New','Cold','DNR1','DNR2','DNR3','Connected','Qualified','Hot Prospect','Closed','Non Interested','Supreme'].map(s =>
                <SelectItem key={s} value={s}>{s}</SelectItem>
              )}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5 bg-background px-2.5 rounded-md border border-input h-10 shrink-0">
            <span className="text-xs text-muted-foreground font-medium pr-1 select-none">Date:</span>
            <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-[130px] h-8 text-xs border-0 bg-transparent pl-1.5 pr-3 focus-visible:ring-0 focus-visible:ring-offset-0 focus:bg-accent/40 rounded-sm" />
            <span className="text-muted-foreground text-xs px-0.5 select-none">—</span>
            <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-[130px] h-8 text-xs border-0 bg-transparent pl-1.5 pr-3 focus-visible:ring-0 focus-visible:ring-offset-0 focus:bg-accent/40 rounded-sm" />
            {(dateFrom || dateTo) && (
              <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground animate-in fade-in zoom-in duration-200" onClick={() => { setDateFrom(''); setDateTo(''); }}>
                <XCircle className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 1: KPI Cards */}
      {viewMode !== 'global' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {[
            { label: 'Active Leads', value: activeLeads, icon: TrendingUp, color: 'text-primary' },
            { label: 'Closures', value: closures, icon: CheckCircle, color: 'text-green-500' },
            { label: 'Revenue', value: `${revenue.toLocaleString()}`, icon: DollarSign, color: 'text-amber-500' },
              { label: 'Xmas Enrollment', value: xmasEnrollment, icon: Gift, color: 'text-emerald-500' },
              { label: 'Xmas Convert to closed', value: xmasConvertToClosed, icon: Sparkles, color: 'text-red-500 font-bold' },
          ].map(({ label, value, icon: Icon, color }, i) => (
            <motion.div key={label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
              <Card className="glass-card hover:nb-glow transition-shadow">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
                  <Icon className={`h-4 w-4 ${color}`} />
                </CardHeader>
                <CardContent><div className="text-3xl font-display font-bold">{value}</div></CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Follow-Up Action Required Alert */}
      {viewMode !== 'global' && (dueTodayLeads.length > 0 || overdueLeads.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {dueTodayLeads.length > 0 && (
            <Card className="border-amber-500/50 bg-amber-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-amber-600 flex items-center gap-2">
                  <Calendar className="h-4 w-4" /> Follow-Up Due Today ({dueTodayLeads.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
                {dueTodayLeads.map(l => {
                  const assignedMember = salesMembers.find(m => m.user_id === l.assigned_to);
                  return (
                    <Button
                      key={l.unique_id}
                      size="sm"
                      variant="outline"
                      className="border-amber-500/30 text-xs h-7 hover:bg-amber-500/10"
                      onClick={() => setCallLead(l)}
                      title={`Assigned: ${assignedMember?.full_name || 'Unassigned'} | Status: ${l.lead_status || 'New'}`}
                    >
                      <Phone className="h-3 w-3 mr-1" />
                      <span className="font-semibold">{l.name}</span>
                      {viewMode === 'team' && assignedMember && (
                        <span className="text-[10px] text-muted-foreground ml-1">({assignedMember.full_name})</span>
                      )}
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {overdueLeads.length > 0 && (
            <Card className="border-red-500/50 bg-red-500/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-red-600 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" /> Overdue Follow-Up ({overdueLeads.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
                {overdueLeads.map(l => {
                  const assignedMember = salesMembers.find(m => m.user_id === l.assigned_to);
                  return (
                    <Button
                      key={l.unique_id}
                      size="sm"
                      variant="outline"
                      className="border-red-500/30 text-xs h-7 text-red-600 hover:text-red-700 hover:bg-red-500/10"
                      onClick={() => setCallLead(l)}
                      title={`Assigned: ${assignedMember?.full_name || 'Unassigned'} | Due: ${l.next_followup_date}`}
                    >
                      <Phone className="h-3 w-3 mr-1" />
                      <span className="font-semibold">{l.name}</span>
                      {viewMode === 'team' && assignedMember && (
                        <span className="text-[10px] text-muted-foreground ml-1">({assignedMember.full_name})</span>
                      )}
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SLA Alerts & Concerns */}
      {viewMode !== 'global' && (staleLeads.length > 0 || concernLeads.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {staleLeads.length > 0 && (
            <Card className="border-red-500/50 bg-red-500/5">
              <CardHeader className="pb-2"><CardTitle className="text-sm text-red-600 flex items-center gap-2"><Clock className="h-4 w-4" /> Stale Leads — No Update &gt;24h ({staleLeads.length})</CardTitle></CardHeader>
              <CardContent className="space-y-2 max-h-40 overflow-y-auto">
                {staleLeads.map(l => (
                  <div key={l.unique_id} className="flex items-center justify-between text-xs p-2 bg-background rounded border border-red-500/20">
                    <span className="truncate max-w-[150px]"><b>{l.name}</b> — {l.lead_status}</span>
                    <Select onValueChange={v => reassignMutation.mutate({ leadId: l.unique_id, memberId: v })}>
                      <SelectTrigger className="w-24 h-6 text-xs"><SelectValue placeholder="Reassign" /></SelectTrigger>
                      <SelectContent>{salesMembers.map(m => <SelectItem key={m.user_id} value={m.user_id}>{m.full_name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          
          {concernLeads.length > 0 && (
            <Card className="border-orange-500/50 bg-orange-500/5 shadow-[0_0_15px_rgba(249,115,22,0.1)]">
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-orange-600 flex items-center"><AlertTriangle className="h-4 w-4 mr-2" /> Unresolved Concerns ({concernLeads.length})</CardTitle></CardHeader>
              <CardContent className="space-y-2 max-h-40 overflow-y-auto">
                {concernLeads.map(l => (
                  <div key={l.unique_id} className="text-xs p-2 bg-background rounded border border-orange-500/20 flex items-center justify-between gap-1">
                    <span className="font-semibold truncate max-w-[120px]" title={l.name}>{l.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px] text-orange-600 hover:bg-orange-500/10 border border-orange-500/20 shrink-0"
                      onClick={() => resolveSalesConcernMutation.mutate(l.unique_id)}
                      disabled={resolveSalesConcernMutation.isPending}
                    >
                      Resolve
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SECTION 3: Analytics */}
      {viewMode !== 'global' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="glass-card lg:col-span-2">
            <CardHeader><CardTitle className="text-sm font-medium">{chartData.title}</CardTitle></CardHeader>
            <CardContent className="h-[220px]">
              {!renderDeferred ? (
                <div className="h-full flex flex-col items-center justify-center space-y-2 text-muted-foreground text-xs animate-pulse">
                  <div className="h-4 w-24 bg-accent/40 rounded" />
                  <span>Loading trends...</span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData.callTrend} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="calls" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader><CardTitle className="text-sm font-medium">Lead Status Funnel</CardTitle></CardHeader>
            <CardContent className="h-[220px]">
              {!renderDeferred ? (
                <div className="h-full flex flex-col items-center justify-center space-y-2 text-muted-foreground text-xs animate-pulse">
                  <div className="h-4 w-24 bg-accent/40 rounded" />
                  <span>Loading funnel...</span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.funnelData} layout="vertical" margin={{ top: 0, right: 10, left: 60, bottom: 0 }}>
                    <XAxis type="number" tick={{ fontSize: 9 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 9 }} />
                    <Tooltip />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {chartData.funnelData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* SECTION 2: Team Performance */}
      {viewMode === 'team' && (
        <Card className="glass-card">
          <CardHeader><CardTitle className="text-lg font-display">Team Performance Overview</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    {['Member','Daily Calls','Monthly Calls','Leads Handled','Closures','Conv. Rate','Status'].map(h => (
                      <th key={h} className="text-left p-2 text-muted-foreground font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {salesMembers.map(m => {
                    const mLeads = leads.filter(l => l.assigned_to === m.user_id);
                    const currentISTMonth = getISTYearAndMonth(new Date()).month;
                    const targetMonth = parseInt(monthFilter === 'all' ? String(currentISTMonth) : monthFilter);
                    const mMonthLeads = mLeads.filter(l => getISTYearAndMonth(l.created_at).month === targetMonth);
                    const mClosed = mLeads.filter(l => l.lead_status === 'Closed').length;
                    const mDailyCalls = callLogs.filter(c => {
                      if (c.user_id !== m.user_id) return false;
                      if (c.call_date === today) return true;
                      if (c.created_at) {
                        const d = new Date(c.created_at);
                        return d >= shiftStart && d <= shiftEnd;
                      }
                      return false;
                    }).reduce((s, c) => s + (c.call_count || 0), 0);
                    const mMonthlyCalls = callLogs.filter(c => c.user_id === m.user_id && parseInt(c.call_date.split('-')[1], 10) === targetMonth).reduce((s, c) => s + (c.call_count || 0), 0);
                    const convRate = mLeads.length > 0 ? ((mClosed / mLeads.length) * 100).toFixed(1) : '0.0';
                    const isInactive = mDailyCalls === 0;
                    const isTop = mClosed >= 3;

                    return (
                      <tr key={m.user_id} className={`border-b border-border/50 ${isTop ? 'bg-green-500/5' : isInactive ? 'bg-red-500/5' : ''}`}>
                        <td className="p-2 font-medium">{m.full_name} {isTop && <span className="text-xs text-green-500 ml-1">⭐</span>}{isInactive && <span className="text-xs text-red-500 ml-1">⚠</span>}</td>
                        <td className="p-2">{mDailyCalls}</td>
                        <td className="p-2">{mMonthlyCalls}</td>
                        <td className="p-2">{mMonthLeads.length}</td>
                        <td className="p-2 text-green-500 font-bold">{mClosed}</td>
                        <td className="p-2">{convRate}%</td>
                        <td className="p-2"><Badge variant="outline" className={isTop ? 'border-green-500 text-green-500' : isInactive ? 'border-red-500 text-red-500' : ''}>{isTop ? 'Top' : isInactive ? 'Inactive' : 'Active'}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* SECTION 5: Assign Pool Leads to Team */}
      {viewMode !== 'global' && poolLeads.length > 0 && (
        <Card className="glass-card">
          <CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><UserPlus className="h-5 w-5 text-primary" /> Assign Leads to Team ({poolLeads.length} pending)</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {poolLeads.map(lead => (
                <div key={lead.unique_id} className="flex items-center justify-between p-3 rounded-lg bg-accent/30 border border-border">
                  <div>
                    <p className="font-medium text-sm">{lead.name}</p>
                    <p className="text-xs text-muted-foreground">{lead.email} · {lead.lead_status}</p>
                  </div>
                  <Select onValueChange={v => assignMutation.mutate({ leadId: lead.unique_id, memberId: v })}>
                    <SelectTrigger className="w-40 h-8 text-xs"><SelectValue placeholder="Assign to..." /></SelectTrigger>
                    <SelectContent>
                      {(() => {
                        const selfMember = salesMembers.find(m => m.user_id === user?.id);
                        const teamMembersOnly = salesMembers.filter(m => m.user_id !== user?.id);
                        return (
                          <>
                            {(role === 'SALES_TL' || role === 'ADMIN') && (
                              <>
                                <SelectItem value={user?.id || ''}>
                                  {(selfMember?.full_name || profile?.full_name || 'Self')} (Assign to Me / Self)
                                </SelectItem>
                                <SelectSeparator />
                              </>
                            )}
                            {teamMembersOnly.map(m => (
                              <SelectItem key={m.user_id} value={m.user_id}>
                                {m.full_name}
                              </SelectItem>
                            ))}
                          </>
                        );
                      })()}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}



      {/* SECTION 4: All Team Leads Table */}
      <Card className="glass-card">
        <CardHeader>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg font-display">
                {viewMode === 'global' ? 'Global Leads' : 'Team Leads'} ({filteredLeads.length})
              </CardTitle>
            </div>
            {/* Global View Filters */}
            {viewMode === 'global' && (
              <div className="flex flex-wrap items-center gap-3">
                <Select value={globalMemberFilter} onValueChange={setGlobalMemberFilter}>
                  <SelectTrigger className="w-44 h-8 text-xs bg-accent/30 border-border/50">
                    <SelectValue placeholder="All Members" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Members</SelectItem>
                    {globalSalesUsers.map((u: any) => (
                      <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={globalLeadGenFilter} onValueChange={setGlobalLeadGenFilter}>
                  <SelectTrigger className="w-48 h-8 text-xs bg-accent/30 border-border/50">
                    <SelectValue placeholder="All Lead Generators" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Lead Generators</SelectItem>
                    {bdUsers.map((u: any) => (
                      <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(globalMemberFilter !== 'all' || globalLeadGenFilter !== 'all') && (
                  <button onClick={() => { setGlobalMemberFilter('all'); setGlobalLeadGenFilter('all'); }} className="text-xs text-muted-foreground hover:text-foreground underline">
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  {['#','ID','Date','Name','Email','Phone','LinkedIn','Tech','Status', ...(viewMode === 'global' ? ['Generated By'] : []), 'Assigned To','Source','Last Activity', 'Payment', 'Actions'].map(h => (
                    <th key={h} className="text-left p-2 text-muted-foreground font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stlPageRows.length === 0 ? (
                  <tr>
                    <td colSpan={viewMode === 'global' ? 15 : 14} className="text-center py-8 text-muted-foreground">
                      No leads found.
                    </td>
                  </tr>
                ) : (
                  stlPageRows.map((lead, idx) => {
                    const closure = closureData.find(c => c.lead_id === lead.unique_id);
                    const hoursSince = (Date.now() - new Date(lead.updated_at).getTime()) / 3600000;
                    const isStale = hoursSince > 48 && !['Closed','Non Interested'].includes(lead.lead_status || '');
                    const isDNR = lead.lead_status?.startsWith('DNR');
                    return (
                      <tr key={lead.unique_id} className={`border-b border-border/50 hover:bg-accent/30 ${(() => {
                        if (lead.lead_status === 'Xmas' && lead.marketing_start && lead.marketing_started_at) {
                          const diffDays = (Date.now() - new Date(lead.marketing_started_at).getTime()) / (1000 * 60 * 60 * 24);
                          if (diffDays >= 8) return 'bg-red-500/15 border-l-4 border-l-red-500 font-semibold';
                        }
                        return isStale ? 'bg-red-500/5' : isDNR ? 'bg-orange-500/5' : '';
                      })()}`}>
                        <td className="p-2 text-xs text-muted-foreground font-medium">{(leadsPage - 1) * 50 + idx + 1}</td>
                        <td className="p-2 font-mono text-xs text-primary font-bold">{(lead as any).display_id || '—'}</td>
                        <td className="p-2 text-xs text-muted-foreground whitespace-nowrap">{formatDate(lead.created_at)}</td>
                        <td className="p-2 font-medium">{lead.name}</td>
                        <td className="p-2 text-xs text-muted-foreground">{lead.email}</td>
                        <td className="p-2 text-xs">{lead.phone || '—'}</td>
                        <td className="p-2 text-xs">
                          {lead.linkedin_url ? (
                            <a 
                              href={lead.linkedin_url.trim().startsWith('http') || lead.linkedin_url.trim().startsWith('//') ? lead.linkedin_url.trim() : `https://${lead.linkedin_url.trim()}`} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-primary underline text-xs"
                            >
                              View
                            </a>
                          ) : '—'}
                        </td>
                        <td className="p-2 text-xs">{lead.technology || '—'}</td>
                        <td className="p-2">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                            lead.lead_status === 'Closed' ? 'bg-green-500/10 text-green-600' :
                            isDNR ? 'bg-orange-500/10 text-orange-600' :
                            lead.lead_status === 'Non Interested' ? 'bg-destructive/10 text-destructive' :
                            'bg-secondary text-secondary-foreground'
                          }`}>{lead.lead_status}</span>
                          {isStale && <span className="ml-1 text-red-500 text-xs">⚠</span>}
                        </td>
                        {viewMode === 'global' && (
                          <td className="p-2 text-xs">
                            {lead.lead_generated_by ? (profiles.find(p => p.user_id === lead.lead_generated_by)?.full_name || 'System') : 'System'}
                          </td>
                        )}
                        <td className="p-2 text-xs">{getName(lead.assigned_to)}</td>
                        <td className="p-2 text-xs">{lead.lead_source || '—'}</td>
                        <td className="p-2 text-xs">{new Date(lead.updated_at).toLocaleDateString()}</td>
                        <td className="p-2 text-xs">
                          {closure ? (() => {
                            const s1 = closure.slot1 ? (Number(closure.slot1_amount || closure.upfront_amount) || 0) : 0;
                            const s2 = closure.slot2 ? (Number(closure.slot2_amount) || 0) : 0;
                            let additional = 0;
                            if (Array.isArray(closure.additional_slots)) {
                              closure.additional_slots.forEach((slot: any) => {
                                if (slot.paid === true) {
                                  additional += Number(slot.amount) || 0;
                                }
                              });
                            }
                            const amountReceived = s1 + s2 + additional;
                            if (amountReceived === 0) return <span className="text-muted-foreground">—</span>;
                            return (
                              <span className="text-green-500 font-medium">
                                ${amountReceived.toLocaleString()}
                              </span>
                            );
                          })() : '—'}
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              onClick={() => setSelectedLead(lead)}
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>

                            {/* Assign to Team Member Button (for Sales TL) - Hidden in Global View */}
                            {role === 'SALES_TL' && viewMode !== 'global' && (
                              <div className="relative reassign-dropdown-container">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                                  disabled={salesReassignLead.isPending}
                                  onClick={() => setReassigningLeadId(reassigningLeadId === lead.unique_id ? null : lead.unique_id)}
                                  title="Assign to Team Member"
                                >
                                  <UserPlus className={`h-4 w-4 ${salesReassignLead.isPending && reassigningLeadId === lead.unique_id ? 'animate-spin' : ''}`} />
                                </Button>
                                {reassigningLeadId === lead.unique_id && (
                                  <SalesTLReassignDropdownMenu
                                    candidates={salesMembers}
                                    onSelect={(memberId) => {
                                      salesReassignLead.mutate({ leadId: lead.unique_id, newMemberId: memberId });
                                      setReassigningLeadId(null);
                                    }}
                                    onClose={() => setReassigningLeadId(null)}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </CardContent>
        {stlTotalCount > 0 && (
          <div className="flex justify-between items-center p-4 border-t border-border flex-wrap gap-2 bg-accent/5">
            <span className="text-xs text-muted-foreground">
              Showing {Math.min(stlTotalCount, (leadsPage - 1) * 50 + 1)} to {Math.min(stlTotalCount, leadsPage * 50)} of {stlTotalCount} leads
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={leadsPage === 1}
                onClick={() => setLeadsPage(p => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs font-medium">
                Page {leadsPage} of {Math.ceil(stlTotalCount / 50) || 1}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={leadsPage * 50 >= stlTotalCount}
                onClick={() => setLeadsPage(p => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
      {/* Lead Detail Dialog */}
      {selectedLead && (
        <LeadDetailDialog
          open={selectedLead !== null}
          onClose={() => setSelectedLead(null)}
          lead={selectedLead}
        />
      )}
      {/* Call Activity Dialog */}
      {callLead && (
        <CallActivityDialog
          lead={callLead}
          open={!!callLead}
          onClose={() => {
            setCallLead(null);
            invalidateLeadsCache();
            queryClient.invalidateQueries({ queryKey: ['salestl-leads'] });
          }}
        />
      )}
    </div>
  );
};

export default SalesTLDashboard;
