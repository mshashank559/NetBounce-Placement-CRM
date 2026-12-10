import React, { useState, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllLeads, fetchGlobalLeadsPage, getCachedGlobalLeadsPage } from '@/lib/leads';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { 
  Users, 
  TrendingUp, 
  Phone, 
  CheckCircle, 
  Search, 
  Filter, 
  RefreshCw,
  UserCircle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  DollarSign,
  Bell,
  Clock,
  BarChart3,
  Activity,
  ArrowUpRight,
  AlertTriangle,
  LayoutDashboard,
  PieChart as PieChartIcon
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  BarChart, 
  Bar, 
  LineChart, 
  Line, 
  PieChart, 
  Pie, 
  Cell, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  Legend,
  AreaChart,
  Area
} from 'recharts';
import { getWorkingDaysDifference, getISTYearAndMonth, getISTDateString, formatToISTDateString } from '@/lib/dateUtils';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const formatDate = (dateString?: string) => formatToISTDateString(dateString);

const formatISTShort = (isoString?: string | null) => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short'
  }) + ', ' + d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
};

const formatISTLong = (isoString?: string | null) => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }) + ' at ' + d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

const StatCard: React.FC<{
  title: string;
  value: string | number;
  icon: React.ElementType;
  delay?: number;
  isLoading?: boolean;
}> = ({ title, value, icon: Icon, delay = 0, isLoading }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.4, delay }}
  >
    <Card className="glass-card hover:nb-glow transition-all duration-300 border-primary/10 relative overflow-hidden group">
      <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
        <Icon className="h-12 w-12 text-primary" />
      </div>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className="p-2 bg-primary/10 rounded-lg">
          <Icon className="h-4 w-4 text-primary" />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="h-8 w-24 bg-muted animate-pulse rounded" />
        ) : (
          <div className="text-2xl font-display font-bold">{value}</div>
        )}
      </CardContent>
    </Card>
  </motion.div>
);

const ViewSkeleton = () => (
  <div className="flex flex-col items-center justify-center p-12 w-full space-y-3">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    <span className="text-xs text-muted-foreground animate-pulse">Loading view...</span>
  </div>
);

const ProcessAnalystDashboard: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('analytics');
  const [monthFilter, setMonthFilter] = useState(() => {
    const saved = localStorage.getItem('netbounce_crm_month_filter_yyyy_mm');
    if (saved) return saved;
    const { year, month } = getISTYearAndMonth(new Date());
    return `${year}-${String(month).padStart(2, '0')}`;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [globalSalesTLFilter, setGlobalSalesTLFilter] = useState('all');
  const [globalSalesMemberFilter, setGlobalSalesMemberFilter] = useState('all');
  const [leadsPage, setLeadsPage] = useState(1);
  const PAGE_SIZE = 50;
  const [notifPage, setNotifPage] = useState(1);
  const NOTIF_PAGE_SIZE = 10;

  const [renderDeferred, setRenderDeferred] = React.useState(false);

  React.useEffect(() => {
    setRenderDeferred(false);
    const timer = setTimeout(() => {
      setRenderDeferred(true);
    }, 150);
    return () => clearTimeout(timer);
  }, [activeTab]);

  React.useEffect(() => {
    setLeadsPage(1);
  }, [monthFilter, searchQuery, teamFilter, statusFilter, globalSalesTLFilter, globalSalesMemberFilter]);

  // Queries (READ ONLY)
  const { data: leads } = useQuery({
    queryKey: ['all-leads-pa'],
    queryFn: fetchAllLeads,
    staleTime: 60000, // 1 minute staleTime
  });

  // ── Instant System Leads View (50-row fast path while full array hydrates) ──
  const isUnfilteredPaGlobal =
    leadsPage === 1 &&
    globalSalesTLFilter === 'all' &&
    globalSalesMemberFilter === 'all';

  React.useEffect(() => {
    queryClient.prefetchQuery({
      queryKey: ['pa-global-instant', 1, PAGE_SIZE, 'all', 'all'],
      queryFn: () =>
        fetchGlobalLeadsPage({
          page: 1,
          pageSize: PAGE_SIZE,
          cacheScope: 'all',
        }),
      staleTime: 60000,
    });
  }, [queryClient, PAGE_SIZE]);

  const { data: instantPaGlobal } = useQuery({
    queryKey: ['pa-global-instant', leadsPage, PAGE_SIZE, globalSalesTLFilter, globalSalesMemberFilter],
    queryFn: () =>
      fetchGlobalLeadsPage({
        page: leadsPage,
        pageSize: PAGE_SIZE,
        teamLeadId: globalSalesTLFilter,
        assignedTo: globalSalesMemberFilter,
        cacheScope: 'all',
      }),
    enabled: activeTab === 'leads' && !leads,
    initialData: isUnfilteredPaGlobal ? getCachedGlobalLeadsPage('all') : undefined,
    initialDataUpdatedAt: 0,
    staleTime: 60000,
  });

  const { data: profiles } = useQuery({
    queryKey: ['all-profiles-pa'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 300000, // 5 minutes staleTime
  });

  const { data: userRoles } = useQuery({
    queryKey: ['all-user-roles-pa'],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_roles').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 300000, // 5 minutes staleTime
  });

  const { data: callLogs } = useQuery({
    queryKey: ['all-call-logs-pa'],
    queryFn: async () => {
      const { data, error } = await supabase.from('call_logs').select('*');
      if (error) throw error;
      return data || [];
    },
    enabled: activeTab === 'analytics',
    staleTime: 120000, // 2 minutes staleTime
  });

  const { data: leadClosures } = useQuery({
    queryKey: ['all-closures-pa'],
    queryFn: async () => {
      const { data, error } = await supabase.from('lead_closures').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 60000, // 1 minute staleTime
  });

  const isLoadingData = !leads || !leadClosures;

  const { data: notificationsData } = useQuery({
    queryKey: ['all-notifications-pa', notifPage],
    queryFn: async () => {
      try {
        const from = (notifPage - 1) * NOTIF_PAGE_SIZE;
        const to = from + NOTIF_PAGE_SIZE - 1;
        const { data, count, error } = await supabase
          .from('notifications')
          .select('id, title, message, created_at', { count: 'estimated' })
          .order('created_at', { ascending: false })
          .range(from, to);
        if (error) {
          console.warn('PA notifications query warning:', error);
          return { list: [], totalCount: 0 };
        }
        return { list: data || [], totalCount: count || 0 };
      } catch (err) {
        console.warn('PA notifications query error:', err);
        return { list: [], totalCount: 0 };
      }
    },
    enabled: activeTab === 'monitoring',
    retry: false,
  });

  const notifications = notificationsData?.list || [];
  const notificationsTotalCount = notificationsData?.totalCount || 0;

  const { data: concerns } = useQuery({
    queryKey: ['all-concerns-pa'],
    queryFn: async () => {
      const { data, error } = await supabase.from('concerns').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: activeTab === 'monitoring',
  });

  const allUsers = useMemo(() => {
    if (!profiles || !userRoles) return [];
    const roleMap: Record<string, string> = {};
    userRoles.forEach(r => { roleMap[r.user_id] = r.role; });
    return profiles.map(p => ({
      ...p,
      role: roleMap[p.user_id] || 'Unknown',
      team: roleMap[p.user_id]?.startsWith('SALES') ? 'Sales' : roleMap[p.user_id]?.startsWith('LEAD') ? 'Lead Gen' : 'Admin'
    }));
  }, [profiles, userRoles]);

  // Index users by ID for O(1) lookups
  const userMap = useMemo(() => {
    const map = new Map<string, typeof allUsers[number]>();
    allUsers.forEach(u => map.set(u.user_id, u));
    return map;
  }, [allUsers]);

  // Index leads by unique_id for O(1) lookups
  const leadMap = useMemo(() => {
    const map = new Map<string, any>();
    if (leads) {
      leads.forEach(l => map.set(l.unique_id, l));
    }
    return map;
  }, [leads]);

  // Filtering Logic
  const filteredData = useMemo(() => {
    if (!leads || !leadClosures) return { leads: [], closures: [] };
    let fLeads = leads;
    let fClosures = leadClosures;

    if (monthFilter && monthFilter !== 'all') {
      const [year, month] = monthFilter.split('-').map(Number);
      fLeads = fLeads.filter(l => {
        const ist = getISTYearAndMonth(l.created_at);
        return ist.year === year && ist.month === month;
      });
      fClosures = fClosures.filter(c => {
        const ist = getISTYearAndMonth(c.created_at);
        return ist.year === year && ist.month === month;
      });
    }
    if (statusFilter !== 'all') fLeads = fLeads.filter(l => l.lead_status === statusFilter);
    if (teamFilter !== 'all') {
      const teamUserIds = allUsers.filter(u => u.team === teamFilter).map(u => u.user_id);
      fLeads = fLeads.filter(l => (teamFilter === 'Lead Gen' && teamUserIds.includes(l.lead_generated_by || '')) || (teamFilter === 'Sales' && teamUserIds.includes(l.assigned_to || '')));
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase().trim();
      fLeads = fLeads.filter(
        l => l.name?.toLowerCase().includes(q) || 
             l.email?.toLowerCase().includes(q) || 
             l.phone?.toLowerCase().includes(q) || 
             (l.display_id || '').toLowerCase().includes(q)
      );
    }
    return { leads: fLeads, closures: fClosures };
  }, [leads, leadClosures, monthFilter, statusFilter, teamFilter, searchQuery, allUsers]);

  // Revenue Calculations
  const revenueStats = useMemo(() => {
    const calcRevenue = (closure: any) => {
      const s1 = closure.slot1 ? (Number(closure.slot1_amount) || 0) : 0;
      const s2 = closure.slot2 ? (Number(closure.slot2_amount) || 0) : 0;
      let additional = 0;
      if (Array.isArray(closure.additional_slots)) {
        closure.additional_slots.forEach((slot: any) => {
          if (slot.paid === true) {
            additional += Number(slot.amount) || 0;
          }
        });
      }
      return s1 + s2 + additional;
    };
    const total = filteredData.closures.reduce((sum, c) => sum + calcRevenue(c), 0);
    const salesTeamIds = new Set(allUsers.filter(u => u.team === 'Sales').map(u => u.user_id));
    const leadGenTeamIds = new Set(allUsers.filter(u => u.team === 'Lead Gen').map(u => u.user_id));

    let salesTotal = 0;
    let leadGenTotal = 0;

    filteredData.closures.forEach(c => {
      const l = leadMap.get(c.lead_id);
      if (l) {
        const rev = calcRevenue(c);
        if (salesTeamIds.has(l.assigned_to || '')) {
          salesTotal += rev;
        }
        if (leadGenTeamIds.has(l.lead_generated_by || '')) {
          leadGenTotal += rev;
        }
      }
    });

    return {
      total,
      team: {
        Sales: salesTotal,
        LeadGen: leadGenTotal
      }
    };
  }, [filteredData.closures, allUsers, leadMap]);

  const analyticsData = useMemo(() => {
    const last15Days = Array.from({ length: 15 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (14 - i));
      const targetISTStr = getISTDateString(d);
      
      const parts = targetISTStr.split('-');
      const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const name = dateObj.toLocaleDateString('en-IN', { month: 'short', day: '2-digit' });
      
      return {
        name,
        count: leads?.filter(l => getISTDateString(l.created_at) === targetISTStr).length || 0
      };
    });
    const statusMap: Record<string, number> = {};
    leads?.forEach(l => { statusMap[l.lead_status || 'Unknown'] = (statusMap[l.lead_status || 'Unknown'] || 0) + 1; });
    return { inflow: last15Days, funnel: [{ name: 'Total', value: leads?.length || 0 }, { name: 'Qualified', value: leads?.filter(l => l.lead_status === 'Qualified').length || 0 }, { name: 'Hot', value: leads?.filter(l => l.lead_status === 'Hot Prospect').length || 0 }, { name: 'Closed', value: leads?.filter(l => l.lead_status === 'Closed').length || 0 }], status: Object.entries(statusMap).map(([name, value]) => ({ name, value })) };
  }, [leads]);

  const slaAlerts = useMemo(() => {
    if (!leads) return [];
    const today = new Date();
    const todayStr = getISTDateString(today);
    return leads.filter(l => {
      if (['Closed', 'Non Interested'].includes(l.lead_status || '')) return false;
      const lastUpdateStr = getISTDateString(l.updated_at);
      const todayMs = new Date(todayStr).getTime();
      const lastUpdateMs = new Date(lastUpdateStr).getTime();
      const diffDays = Math.floor((todayMs - lastUpdateMs) / (1000 * 60 * 60 * 24));
      return diffDays >= 2;
    });
  }, [leads]);

  const teamPerformance = useMemo(() => {
    const teams = [{ name: 'Lead Gen Team', roles: ['LEAD_TL', 'LEAD_GEN'] }, { name: 'Sales Team', roles: ['SALES_TL', 'SALES_TM'] }];

    const leadsGeneratedByUser = new Map<string, number>();
    const leadsAssignedToUser = new Map<string, number>();
    const callsByUser = new Map<string, number>();

    if (leads) {
      leads.forEach(l => {
        if (l.lead_generated_by) {
          leadsGeneratedByUser.set(l.lead_generated_by, (leadsGeneratedByUser.get(l.lead_generated_by) || 0) + 1);
        }
        if (l.assigned_to) {
          leadsAssignedToUser.set(l.assigned_to, (leadsAssignedToUser.get(l.assigned_to) || 0) + 1);
        }
      });
    }

    if (callLogs) {
      callLogs.forEach(c => {
        callsByUser.set(c.user_id, (callsByUser.get(c.user_id) || 0) + (c.call_count || 0));
      });
    }

    return teams.map(team => {
      const teamUsers = allUsers.filter(u => team.roles.includes(u.role));
      const teamUserIds = new Set(teamUsers.map(u => u.user_id));

      const teamLeads = leads?.filter(l =>
        (team.name === 'Lead Gen Team' && l.lead_generated_by && teamUserIds.has(l.lead_generated_by)) ||
        (team.name === 'Sales Team' && l.assigned_to && teamUserIds.has(l.assigned_to))
      ) || [];

      let teamCalls = 0;
      teamUsers.forEach(u => {
        teamCalls += callsByUser.get(u.user_id) || 0;
      });

      return {
        name: team.name,
        leads: teamLeads.length,
        closures: teamLeads.filter(l => l.lead_status === 'Closed').length,
        calls: teamCalls,
        members: teamUsers.map(u => ({
          id: u.user_id,
          name: u.full_name,
          role: u.role,
          leads: team.name === 'Lead Gen Team'
            ? (leadsGeneratedByUser.get(u.user_id) || 0)
            : (leadsAssignedToUser.get(u.user_id) || 0)
        }))
      };
    });
  }, [allUsers, leads, callLogs]);

  // Derived lists for Global View filter dropdowns
  const globalSalesTLList = useMemo(() => allUsers.filter(u => u.role === 'SALES_TL'), [allUsers]);
  const globalSalesMemberList = useMemo(() => {
    if (globalSalesTLFilter === 'all') return allUsers.filter(u => u.role === 'SALES_TM');
    return allUsers.filter(u => u.role === 'SALES_TM' && u.reports_to === globalSalesTLFilter);
  }, [allUsers, globalSalesTLFilter]);

  // Leads filtered for the Global View (Leads tab)
  const paGlobalLeads = useMemo(() => {
    if (!leads) return [];
    return leads.filter(l => {
      if (globalSalesTLFilter !== 'all' && l.team_lead_id !== globalSalesTLFilter) return false;
      if (globalSalesMemberFilter !== 'all' && l.assigned_to !== globalSalesMemberFilter) return false;
      return true;
    });
  }, [leads, globalSalesTLFilter, globalSalesMemberFilter]);

  const isUsingInstantPaGlobal = activeTab === 'leads' && !leads && !!instantPaGlobal;
  const paGlobalTotalCount = isUsingInstantPaGlobal ? instantPaGlobal.totalCount : paGlobalLeads.length;
  const paGlobalPageRows = useMemo(() => {
    if (isUsingInstantPaGlobal) return instantPaGlobal.leads;
    return paGlobalLeads.slice((leadsPage - 1) * PAGE_SIZE, leadsPage * PAGE_SIZE);
  }, [isUsingInstantPaGlobal, instantPaGlobal, paGlobalLeads, leadsPage, PAGE_SIZE]);

  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'New': return <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20">New</Badge>;
      case 'Closed': return <Badge className="bg-green-500/10 text-green-500 border-green-500/20">Closed</Badge>;
      case 'Hot Prospect': return <Badge className="bg-red-500/10 text-red-500 border-red-500/20">Hot Prospect</Badge>;
      case 'Non Interested': return <Badge className="bg-slate-500/10 text-slate-500 border-slate-500/20">Non Interested</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['all-leads-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-profiles-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-user-roles-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-call-logs-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-closures-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-notifications-pa'] }),
      queryClient.invalidateQueries({ queryKey: ['all-concerns-pa'] }),
    ]);
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success('Dashboard data refreshed');
    }, 500);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6 bg-background/50 backdrop-blur-xl p-6 rounded-2xl border border-primary/10 shadow-2xl sticky top-0 z-30">
        <div className="flex items-center gap-4"><div className="p-3 bg-primary/10 rounded-xl"><LayoutDashboard className="h-6 w-6 text-primary" /></div><div><h1 className="text-2xl font-display font-bold tracking-tight nb-gradient bg-clip-text text-transparent">Process Analyst Dashboard</h1><p className="text-muted-foreground text-[10px] font-medium uppercase tracking-widest mt-0.5">Intelligence & Monitoring Engine</p></div></div>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="bg-accent/30 p-1 rounded-lg border border-border/50"><TabsList className="bg-transparent border-none"><TabsTrigger value="analytics" className="data-[state=active]:bg-background text-xs">Analytics</TabsTrigger><TabsTrigger value="leads" className="data-[state=active]:bg-background text-xs">Leads View</TabsTrigger><TabsTrigger value="monitoring" className="data-[state=active]:bg-background text-xs">Monitoring</TabsTrigger></TabsList></Tabs>
          <div className="h-8 w-[1px] bg-border/50 mx-1" />
          <Select value={monthFilter} onValueChange={(v) => { setMonthFilter(v); localStorage.setItem('netbounce_crm_month_filter_yyyy_mm', v); }}><SelectTrigger className="w-36 h-9 bg-accent/30 border-border/50 text-xs"><SelectValue placeholder="Month" /></SelectTrigger><SelectContent><SelectItem value="all">All Time</SelectItem>{["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m, i) => { const val = `${new Date().getFullYear()}-${String(i + 1).padStart(2, '0')}`; return <SelectItem key={val} value={val}>{m}</SelectItem>; })}</SelectContent></Select>
          <Select value={teamFilter} onValueChange={setTeamFilter}><SelectTrigger className="w-32 h-9 bg-accent/30 border-border/50 text-xs"><SelectValue placeholder="Team" /></SelectTrigger><SelectContent><SelectItem value="all">All Teams</SelectItem><SelectItem value="Lead Gen">Lead Gen</SelectItem><SelectItem value="Sales">Sales</SelectItem></SelectContent></Select>
          <div className="relative w-48 h-9"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input placeholder="Search name, id, email, phone..." className="pl-9 h-full bg-accent/30 border-border/50 focus-visible:ring-primary/30 text-xs" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} /></div>
          <Button
            size="icon"
            variant="outline"
            className="h-9 w-9 bg-accent/30 border-border/50 hover:bg-accent/50 text-foreground"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Refresh Dashboard Data"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'analytics' && (
          <motion.div key="analytics" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard title="Total Leads" value={filteredData.leads.length} icon={Users} delay={0} isLoading={isLoadingData} />
              <StatCard title="Active Leads" value={filteredData.leads.filter(l => !['Closed', 'Non Interested'].includes(l.lead_status || '')).length} icon={TrendingUp} delay={0.1} isLoading={isLoadingData} />
              <StatCard title="Closures" value={filteredData.leads.filter(l => l.lead_status === 'Closed').length} icon={CheckCircle} delay={0.2} isLoading={isLoadingData} />
              <StatCard title="Total Calls" value={callLogs?.reduce((sum, c) => sum + (c.call_count || 0), 0) || 0} icon={Phone} delay={0.3} isLoading={isLoadingData} />
              <StatCard title="Revenue" value={`$${revenueStats.total.toLocaleString()}`} icon={DollarSign} delay={0.4} isLoading={isLoadingData} />
            </div>

            {renderDeferred ? (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <Card className="glass-card"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><DollarSign className="h-5 w-5 text-green-500" /> Revenue Analytics</CardTitle></CardHeader><CardContent className="h-[250px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={[{ name: 'Sales', value: revenueStats.team.Sales }, { name: 'Lead Gen', value: revenueStats.team.LeadGen }]} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value"><Cell fill={COLORS[0]} /><Cell fill={COLORS[1]} /></Pie><Tooltip formatter={(v: number) => `$${v.toLocaleString()}`} /><Legend verticalAlign="bottom" /></PieChart></ResponsiveContainer></CardContent></Card>
                  <Card className="glass-card lg:col-span-2"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><Activity className="h-5 w-5 text-primary" /> Daily Activity Flow</CardTitle></CardHeader><CardContent className="h-[250px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={analyticsData.inflow}><defs><linearGradient id="colorInflow" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="name" tick={{fontSize: 10}} /><YAxis tick={{fontSize: 10}} /><Tooltip /><Area type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorInflow)" /></AreaChart></ResponsiveContainer></CardContent></Card>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <Card className="glass-card"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><BarChart3 className="h-5 w-5 text-amber-500" /> Lead Funnel</CardTitle></CardHeader><CardContent className="h-[300px]"><ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={analyticsData.funnel}><XAxis type="number" hide /><YAxis dataKey="name" type="category" tick={{fontSize: 12}} /><Tooltip /><Bar dataKey="value" radius={[0, 4, 4, 0]}>{analyticsData.funnel.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Bar></BarChart></ResponsiveContainer></CardContent></Card>
                  <Card className="glass-card"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><PieChartIcon className="h-5 w-5 text-purple-500" /> Status Distribution</CardTitle></CardHeader><CardContent className="h-[300px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={analyticsData.status} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label={({name}) => name}>{analyticsData.status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></CardContent></Card>
                </div>

                <Card className="glass-card"><CardHeader><CardTitle className="text-xl font-display">Team Contribution Analysis</CardTitle></CardHeader><CardContent className="space-y-4">{teamPerformance.map(team => (<div key={team.name} className="border border-border/50 rounded-xl overflow-hidden bg-accent/5"><div className="flex items-center justify-between p-4 cursor-pointer hover:bg-accent/20 transition-colors" onClick={() => setExpandedTeam(expandedTeam === team.name ? null : team.name)}><div className="flex items-center gap-3">{expandedTeam === team.name ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}<span className="font-bold">{team.name}</span></div><div className="flex gap-10"><div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Generated</p><p className="font-bold">{team.leads}</p></div><div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Closures</p><p className="font-bold text-green-500">{team.closures}</p></div><div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Calls</p><p className="font-bold text-blue-500">{team.calls}</p></div></div></div>{expandedTeam === team.name && (<div className="p-4 border-t border-border/50 bg-background/50"><Table><TableHeader><TableRow><TableHead>Member</TableHead><TableHead className="text-center">Leads</TableHead></TableRow></TableHeader><TableBody>{team.members.map(m => (<TableRow key={m.id}><TableCell className="text-xs font-medium">{m.name}</TableCell><TableCell className="text-center text-xs font-bold">{m.leads}</TableCell></TableRow>))}</TableBody></Table></div>)}</div>))}</CardContent></Card>
              </>
            ) : (
              <ViewSkeleton />
            )}
          </motion.div>
        )}

        {activeTab === 'leads' && (
          <motion.div key="leads" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            <Card className="glass-card overflow-hidden">
              <CardHeader className="flex flex-col gap-3 border-b border-border/50 bg-accent/5">
                <div className="flex flex-row items-center justify-between flex-wrap gap-3">
                  <div>
                    <CardTitle className="text-xl font-display">System Leads View (Read-Only)</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">Full visibility without modification access</p>
                  </div>
                  <Badge className="nb-gradient border-none">{paGlobalTotalCount} Records</Badge>
                </div>
                {/* Filter Row */}
                <div className="flex flex-wrap items-center gap-3">
                  <Select value={globalSalesTLFilter} onValueChange={v => { setGlobalSalesTLFilter(v); setGlobalSalesMemberFilter('all'); }}>
                    <SelectTrigger className="w-44 h-8 text-xs bg-accent/30 border-border/50">
                      <SelectValue placeholder="All Sales TLs" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sales TLs</SelectItem>
                      {globalSalesTLList.map(u => (
                        <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={globalSalesMemberFilter} onValueChange={setGlobalSalesMemberFilter}>
                    <SelectTrigger className="w-44 h-8 text-xs bg-accent/30 border-border/50">
                      <SelectValue placeholder="All Sales Members" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sales Members</SelectItem>
                      {globalSalesMemberList.map(u => (
                        <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(globalSalesTLFilter !== 'all' || globalSalesMemberFilter !== 'all') && (
                    <button onClick={() => { setGlobalSalesTLFilter('all'); setGlobalSalesMemberFilter('all'); }} className="text-xs text-muted-foreground hover:text-foreground underline">
                      Clear filters
                    </button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {renderDeferred ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-accent/50">
                        <TableRow>
                          <TableHead className="text-xs w-10">#</TableHead>
                          <TableHead className="text-xs">Date</TableHead>
                          <TableHead className="text-xs">Candidate</TableHead>
                          <TableHead className="text-xs">Assigned To</TableHead>
                          <TableHead className="text-xs">Status</TableHead>
                          <TableHead className="text-xs">Activity</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paGlobalPageRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-10 text-muted-foreground text-sm">No leads found</TableCell>
                          </TableRow>
                        ) : (
                          paGlobalPageRows.map((lead, idx) => (
                            <TableRow key={lead.unique_id}>
                              <TableCell className="text-xs text-muted-foreground font-medium w-10">
                                {(leadsPage - 1) * 50 + idx + 1}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {formatDate(lead.created_at)}
                              </TableCell>
                              <TableCell className="text-xs font-bold">
                                {lead.name}
                                <p className="text-[10px] font-normal text-muted-foreground">{lead.email}</p>
                              </TableCell>
                              <TableCell className="text-xs">
                                {lead.assigned_to ? (userMap.get(lead.assigned_to)?.full_name || 'Unassigned') : 'Unassigned'}
                              </TableCell>
                              <TableCell>
                                {getStatusBadge(lead.lead_status || '')}
                              </TableCell>
                              <TableCell className="text-[10px] text-muted-foreground font-mono">
                                {formatISTShort(lead.updated_at)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <ViewSkeleton />
                )}
              </CardContent>
              {renderDeferred && paGlobalTotalCount > 0 && (
                <div className="flex justify-between items-center p-4 border-t border-border flex-wrap gap-2 bg-accent/5">
                  <span className="text-xs text-muted-foreground">
                    Showing {Math.min(paGlobalTotalCount, (leadsPage - 1) * 50 + 1)} to {Math.min(paGlobalTotalCount, leadsPage * 50)} of {paGlobalTotalCount} leads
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
                      Page {leadsPage} of {Math.ceil(paGlobalTotalCount / 50) || 1}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={leadsPage * 50 >= paGlobalTotalCount}
                      onClick={() => setLeadsPage(p => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        )}

        {activeTab === 'monitoring' && (
          <motion.div key="monitoring" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, y: -20 }} className="space-y-6">
            {renderDeferred ? (
              <>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <Card className="glass-card border-red-500/20 bg-red-500/5"><CardHeader className="pb-2 text-red-500 flex flex-row items-center justify-between"><CardTitle className="text-lg font-display flex items-center gap-2"><Clock className="h-5 w-5" /> SLA Monitoring</CardTitle><Badge variant="destructive" className="animate-pulse">{slaAlerts.length} Alerts</Badge></CardHeader><CardContent className="p-0"><div className="max-h-[350px] overflow-y-auto"><Table><TableHeader className="bg-red-500/10"><TableRow><TableHead className="text-xs">Lead</TableHead><TableHead className="text-xs">Assigned</TableHead><TableHead className="text-xs text-right">Status</TableHead></TableRow></TableHeader><TableBody>{slaAlerts.slice(0, 10).map(l => (<TableRow key={l.unique_id} className="border-red-500/10"><TableCell className="text-xs font-bold">{l.name}</TableCell><TableCell className="text-xs">{l.assigned_to ? (userMap.get(l.assigned_to)?.full_name || 'Unassigned') : 'Unassigned'}</TableCell><TableCell className="text-right text-[10px] font-bold text-red-500">INACTIVE</TableCell></TableRow>))}</TableBody></Table></div></CardContent></Card>
                  <Card className="glass-card border-amber-500/20 bg-amber-500/5"><CardHeader className="pb-2 text-amber-500"><CardTitle className="text-lg font-display flex items-center gap-2"><AlertTriangle className="h-5 w-5" /> Concern Center</CardTitle></CardHeader><CardContent className="p-0"><div className="max-h-[350px] overflow-y-auto"><Table><TableHeader className="bg-amber-500/10"><TableRow><TableHead className="text-xs">Lead</TableHead><TableHead className="text-xs">Issue</TableHead></TableRow></TableHeader><TableBody>{concerns?.slice(0, 10).map(c => (<TableRow key={c.id} className="border-amber-500/10"><TableCell className="text-xs font-bold">{leadMap.get(c.lead_id)?.name || 'Unknown'}</TableCell><TableCell className="text-xs italic">"{c.description}"</TableCell></TableRow>))}</TableBody></Table></div></CardContent></Card>
                </div>
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg font-display flex items-center gap-2">
                      <Bell className="h-5 w-5 text-primary animate-bell-shake" /> Notification Monitoring
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 flex flex-col">
                    <div className="max-h-[400px] overflow-y-auto divide-y divide-border/50 flex-1">
                      {notifications.length === 0 ? (
                        <div className="p-8 text-center text-xs text-muted-foreground">No notifications</div>
                      ) : (
                        notifications.map(n => (
                          <div key={n.id} className="p-4 hover:bg-accent/20 flex items-start gap-4">
                            <div className="p-2 rounded-full bg-primary/10 text-primary">
                              <Activity className="h-4 w-4" />
                            </div>
                            <div className="flex-1">
                              <p className="text-sm font-bold">{n.title}</p>
                              <p className="text-xs text-muted-foreground">{n.message}</p>
                              <p className="text-[9px] text-muted-foreground mt-1 font-mono uppercase">
                                {formatISTLong(n.created_at)}
                              </p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    {notificationsTotalCount > NOTIF_PAGE_SIZE && (
                      <div className="flex justify-between items-center p-3 border-t border-border flex-wrap gap-2 bg-accent/5">
                        <span className="text-[10px] text-muted-foreground">
                          Showing {Math.min(notificationsTotalCount, (notifPage - 1) * NOTIF_PAGE_SIZE + 1)} to {Math.min(notificationsTotalCount, notifPage * NOTIF_PAGE_SIZE)} of {notificationsTotalCount}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs px-2"
                            disabled={notifPage === 1}
                            onClick={() => setNotifPage(p => Math.max(1, p - 1))}
                          >
                            Prev
                          </Button>
                          <span className="text-[10px] font-medium px-1">
                            Page {notifPage} of {Math.ceil(notificationsTotalCount / NOTIF_PAGE_SIZE)}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs px-2"
                            disabled={notifPage * NOTIF_PAGE_SIZE >= notificationsTotalCount}
                            onClick={() => setNotifPage(p => p + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : (
              <ViewSkeleton />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ProcessAnalystDashboard;
