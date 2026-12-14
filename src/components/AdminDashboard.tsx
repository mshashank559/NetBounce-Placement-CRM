import React, { useState, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllLeads, fetchGlobalLeadsPage, getCachedGlobalLeadsPage } from '@/lib/leads';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { 
  Users, 
  TrendingUp, 
  Phone, 
  CheckCircle, 
  UserPlus, 
  Trash2, 
  Search, 
  Filter, 
  RefreshCw,
  MoreVertical,
  UserCircle,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  DollarSign,
  Bell,
  Gift,
  Sparkles,
  Clock,
  BarChart3,
  Activity,
  ArrowUpRight,
  AlertTriangle,
  LayoutDashboard,
  PieChart as PieChartIcon,
  Eye,
  Palette,
  FileSignature,
  FileText,
  Pencil,
  XCircle,
  ShieldAlert,
  Lock,
  Unlock,
  KeyRound,
  ShieldCheck
} from 'lucide-react';
import { isWeekendLockdownActive, isRoleRestrictedOnWeekend, getUpcomingMondayLockdownEndIST } from '@/lib/weekendLock';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

import LeadDetailDialog from '@/components/LeadDetailDialog';
import ClosureDialog from '@/components/ClosureDialog';
import CallActivityDialog from '@/components/CallActivityDialog';
import AgreementDialog from '@/components/AgreementDialog';
import AccountantCommentDialog from '@/components/AccountantCommentDialog';
import EditLeadDialog from '@/components/EditLeadDialog';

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
  Area,
  CartesianGrid
} from 'recharts';
import { format, subDays, isBefore, parseISO, isSameDay } from 'date-fns';
import { getWorkingDaysDifference, getISTYearAndMonth, getISTDateString, formatToISTDateString } from '@/lib/dateUtils';

const ROLES = [
  'SALES_TM',
  'SALES_TL',
  'LEAD_GEN',
  'LEAD_TL',
  'PROCESS_ANALYST',
  'ACCOUNTANT',
  'ACCOUNT_MANAGER',
  'ADMIN'
] as const;

const ROLE_LABELS: Record<string, string> = {
  SALES_TM: 'Sales Member',
  SALES_TL: 'Sales Team Lead',
  LEAD_GEN: 'BD Member',
  LEAD_TL: 'BD Team Lead',
  PROCESS_ANALYST: 'Process Analyst',
  ACCOUNTANT: 'Accountant',
  ACCOUNT_MANAGER: 'Account Manager',
  ADMIN: 'Admin',
};
const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const formatDate = (dateString?: string) => formatToISTDateString(dateString);

const StatCard: React.FC<{
  title: string;
  value: string | number;
  icon: React.ElementType;
  delay?: number;
  trend?: { value: string; positive: boolean };
  isLoading?: boolean;
}> = ({ title, value, icon: Icon, delay = 0, trend, isLoading }) => (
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
          <>
            <div className="text-2xl font-display font-bold">{value}</div>
            {trend && (
              <div className={`flex items-center gap-1 text-xs mt-1 ${trend.positive ? 'text-green-500' : 'text-red-500'}`}>
                {trend.positive ? <ArrowUpRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                {trend.value}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  </motion.div>
);

const statusColors: Record<string, string> = {
  'New': 'bg-primary/10 text-primary',
  'DNR1': 'bg-orange-500/10 text-orange-600',
  'DNR2': 'bg-orange-500/10 text-orange-600',
  'DNR3': 'bg-orange-500/10 text-orange-600',
  'Connected': 'bg-blue-500/10 text-blue-600',
  'Qualified': 'bg-indigo-500/10 text-indigo-600',
  'Hot Prospect': 'bg-amber-500/10 text-amber-600',
  'Closed': 'bg-green-500/10 text-green-600',
  'Non Interested': 'bg-destructive/10 text-destructive',
};

const ViewSkeleton = () => (
  <div className="flex flex-col items-center justify-center p-12 w-full space-y-3">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    <span className="text-xs text-muted-foreground animate-pulse">Loading view...</span>
  </div>
);

const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' },
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Red', value: '#ef4444' },
  { label: 'Purple', value: '#a855f7' },
];

const AdminDashboard: React.FC = () => {
  const { user, role: currentRole, profile } = useAuth();
  const queryClient = useQueryClient();

  const isAdmin = currentRole === 'ADMIN';

  // Global Filters
  const [activeTab, setActiveTab] = useState('control');
  const [monthFilter, setMonthFilter] = useState(() => {
    const saved = localStorage.getItem('netbounce_crm_month_filter_yyyy_mm');
    if (saved) return saved;
    const { year, month } = getISTYearAndMonth(new Date());
    return `${year}-${String(month).padStart(2, '0')}`;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [salesMetric, setSalesMetric] = useState<'calls' | 'revenue' | 'closures'>('revenue');
  const [bdMetric, setBdMetric] = useState<'calls' | 'leads'>('leads');
  const [adminViewMode, setAdminViewMode] = useState<'personal' | 'team' | 'global'>('global');
  const [globalDateFrom, setGlobalDateFrom] = useState('');
  const [globalDateTo, setGlobalDateTo] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalSalesMemberFilter, setGlobalSalesMemberFilter] = useState('all');
  const [selectedGenerator, setSelectedGenerator] = useState('all');
  const [globalPage, setGlobalPage] = useState(1);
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
    setGlobalPage(1);
  }, [globalDateFrom, globalDateTo, globalSearch, globalSalesMemberFilter, selectedGenerator]);

  const [controlPage, setControlPage] = useState(1);

  React.useEffect(() => {
    setControlPage(1);
  }, [adminViewMode, monthFilter, statusFilter, teamFilter, searchQuery, dateFrom, dateTo]);

  // Dialog state
  const [selectedLead, setSelectedLead] = useState<any>(null);
  const [closureLead, setClosureLead] = useState<any>(null);
  const [callLead, setCallLead] = useState<any>(null);
  const [agreementLead, setAgreementLead] = useState<any>(null);
  const [highlightLead, setHighlightLead] = useState<string | null>(null);
  const [accountantLead, setAccountantLead] = useState<any>(null);
  const [editLead, setEditLead] = useState<any>(null);


  // Concern Dialog State
  const [concernLead, setConcernLead] = useState<any>(null);
  const [concernText, setConcernText] = useState('');
  const [concernRecipient, setConcernRecipient] = useState('');

  // Helper to resolve profile name
  const getName = (id: string | null) => id ? (userMap.get(id)?.full_name || '—') : '—';

  // ── Fetch Concern Recipients ──────────────────────────────────
  const { data: concernRecipients = [] } = useQuery({
    queryKey: ['concern-recipients', user?.id, currentRole],
    queryFn: async () => {
      if (!user || !currentRole) return [];

      const { data: profilesData } = await supabase
        .from('profiles')
        .select('user_id, full_name, reports_to');
      
      const { data: rolesData } = await supabase
        .from('user_roles')
        .select('user_id, role');

      const profiles = profilesData || [];
      const roles = rolesData || [];

      const myProfile = profiles.find(p => p.user_id === user.id);
      const reportsTo = myProfile?.reports_to;

      let list: { user_id: string; label: string }[] = [];

      const adminUserIds = new Set(roles.filter(r => r.role === 'ADMIN').map(r => r.user_id));
      const salesTlUserIds = new Set(roles.filter(r => r.role === 'SALES_TL').map(r => r.user_id));
      const leadTlUserIds = new Set(roles.filter(r => r.role === 'LEAD_TL').map(r => r.user_id));
      const salesTmUserIds = new Set(roles.filter(r => r.role === 'SALES_TM').map(r => r.user_id));
      const leadGenUserIds = new Set(roles.filter(r => r.role === 'LEAD_GEN').map(r => r.user_id));

      profiles.forEach(p => {
        if (p.user_id !== user.id) {
          let roleLabel = '';
          if (adminUserIds.has(p.user_id)) roleLabel = 'Admin';
          else if (salesTlUserIds.has(p.user_id)) roleLabel = 'Sales TL';
          else if (leadTlUserIds.has(p.user_id)) roleLabel = 'BD TL';
          else if (salesTmUserIds.has(p.user_id)) roleLabel = 'Sales Member';
          else if (leadGenUserIds.has(p.user_id)) roleLabel = 'Lead Member';
          
          list.push({
            user_id: p.user_id,
            label: roleLabel ? `${p.full_name} (${roleLabel})` : p.full_name
          });
        }
      });

      return list;
    },
    enabled: !!user && !!currentRole,
  });

  // ── Raise Concern mutation ────────────────────────────────────
  const raiseConcern = useMutation({
    mutationFn: async ({ leadId, recipientId, comment }: { leadId: string; recipientId: string; comment: string }) => {
      if (!comment.trim()) throw new Error('Please enter a comment');
      if (!recipientId) throw new Error('Please select a recipient');

      const lead = leads?.find(l => l.unique_id === leadId);

      // Mark lead as having a concern
      const { error: updateErr } = await supabase.from('leads').update({ concern: true }).eq('unique_id', leadId);
      if (updateErr) throw updateErr;
      
      // Add concern entry
      const { error: concernErr } = await supabase.from('concerns').insert({
        lead_id: leadId,
        raised_by: user!.id,
        description: comment.trim()
      });
      if (concernErr) throw concernErr;

      // Send notification to the selected recipient
      const { error: notifyErr } = await supabase.from('notifications').insert({
        user_id: recipientId,
        title: '⚠️ Concern Raised',
        message: `Concern raised for lead "${lead?.name}": ${comment.trim()}`,
        type: 'concern',
        lead_id: leadId,
      });
      if (notifyErr) throw notifyErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-leads-admin'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['all-concerns-admin'] });
      toast.success('Concern raised and recipient notified');
      setConcernLead(null);
      setConcernText('');
      setConcernRecipient('');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateHighlight = useMutation({
    mutationFn: async ({ leadId, color }: { leadId: string; color: string }) => {
      const { error } = await supabase.from('leads')
        .update({ highlight_color: color || null })
        .eq('unique_id', leadId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-leads-admin'] });
      setHighlightLead(null);
      toast.success('Highlight updated');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // User Management State
  const [userForm, setUserForm] = useState({
    email: '',
    password: '',
    full_name: '',
    role: '' as string,
    department: '',
    reports_to: '',
  });

  // Safe User Deletion Modal State
  const [userToDelete, setUserToDelete] = useState<{ user_id: string; full_name: string; role?: string } | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  const handleRoleChange = (role: string) => {
    let dept = '';
    if (role === 'SALES_TM' || role === 'SALES_TL') dept = 'Sales';
    else if (role === 'LEAD_GEN' || role === 'LEAD_TL') dept = 'BD';
    else if (role === 'ACCOUNTANT' || role === 'ACCOUNT_MANAGER') dept = 'Accounts';
    else if (role === 'PROCESS_ANALYST') dept = 'Operations';
    else if (role === 'ADMIN') dept = 'Management';
    setUserForm(f => ({ ...f, role, department: dept, reports_to: '' }));
  };

  // Queries

  // ── Server-side KPI stats (lightweight — returns only 4 numbers) ──────────
  const { data: dashboardStats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['admin-dashboard-stats'],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_admin_dashboard_stats');
      if (error) throw error;
      return data as { totalLeads: number; pipeline: number; closures: number; revenue: number; xmasEnrollment?: number; xmasConverted?: number };
    },
    staleTime: 60000, // 1 minute staleTime
  });

  const { data: leads } = useQuery({
    queryKey: ['all-leads-admin'],
    queryFn: fetchAllLeads,
    staleTime: 60000, // 1 minute staleTime
  });

  // ── Instant Global View (50-row fast path while full 9k array hydrates) ──
  const isUnfilteredAdminGlobal =
    globalPage === 1 &&
    !globalSearch.trim() &&
    !globalDateFrom &&
    !globalDateTo &&
    globalSalesMemberFilter === 'all' &&
    selectedGenerator === 'all';

  React.useEffect(() => {
    queryClient.prefetchQuery({
      queryKey: ['admin-global-instant', 1, PAGE_SIZE, '', '', '', 'all', 'all'],
      queryFn: () =>
        fetchGlobalLeadsPage({
          page: 1,
          pageSize: PAGE_SIZE,
          cacheScope: 'all',
        }),
      staleTime: 60000,
    });
  }, [queryClient, PAGE_SIZE]);

  const { data: instantGlobalData } = useQuery({
    queryKey: [
      'admin-global-instant',
      globalPage,
      PAGE_SIZE,
      globalSearch,
      globalDateFrom,
      globalDateTo,
      globalSalesMemberFilter,
      selectedGenerator,
    ],
    queryFn: () =>
      fetchGlobalLeadsPage({
        page: globalPage,
        pageSize: PAGE_SIZE,
        search: globalSearch,
        dateFrom: globalDateFrom,
        dateTo: globalDateTo,
        assignedTo: globalSalesMemberFilter,
        generatedBy: selectedGenerator,
        cacheScope: 'all',
      }),
    enabled: activeTab === 'global' && !leads,
    initialData: isUnfilteredAdminGlobal ? getCachedGlobalLeadsPage('all') : undefined,
    initialDataUpdatedAt: 0,
    staleTime: 60000,
  });

  const { data: profiles } = useQuery({
    queryKey: ['all-profiles-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 300000, // 5 minutes staleTime
  });

  const { data: userRoles } = useQuery({
    queryKey: ['all-user-roles-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('user_roles').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 300000, // 5 minutes staleTime
  });

  const { data: weekendPasses = [] } = useQuery({
    queryKey: ['weekend-access-passes'],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from('weekend_access_passes')
          .select('*');
        if (error) return [];
        return data || [];
      } catch {
        return [];
      }
    },
    staleTime: 30000, // 30 seconds staleTime
  });

  const activeWeekendPassesMap = useMemo(() => {
    const map = new Map<string, { valid_until: string; is_active: boolean }>();
    const now = Date.now();
    weekendPasses.forEach((p: any) => {
      if (p.is_active && new Date(p.valid_until).getTime() > now) {
        map.set(p.user_id, p);
      }
    });
    return map;
  }, [weekendPasses]);

  const { data: callLogs } = useQuery({
    queryKey: ['all-call-logs-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('call_logs').select('*');
      if (error) throw error;
      return data || [];
    },
    enabled: activeTab === 'analytics',
    staleTime: 120000, // 2 minutes staleTime
  });

  const { data: leadClosures } = useQuery({
    queryKey: ['all-closures-admin'],
    queryFn: async () => {
      const { data, error } = await supabase.from('lead_closures').select('*');
      if (error) throw error;
      return data || [];
    },
    staleTime: 60000, // 1 minute staleTime
  });

  const isLoadingData = !leads || !leadClosures;

  const { data: notificationsData } = useQuery({
    queryKey: ['all-notifications-admin', notifPage],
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
          console.warn('Admin notifications query warning:', error);
          return { list: [], totalCount: 0 };
        }
        return { list: data || [], totalCount: count || 0 };
      } catch (err) {
        console.warn('Admin notifications query error:', err);
        return { list: [], totalCount: 0 };
      }
    },
    enabled: activeTab === 'monitoring',
    retry: false,
  });

  const notifications = notificationsData?.list || [];
  const notificationsTotalCount = notificationsData?.totalCount || 0;

  const { data: concerns } = useQuery({
    queryKey: ['all-concerns-admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('concerns')
        .select('*')
        .eq('resolved', false)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: activeTab === 'monitoring',
  });

  const resolveConcernMutation = useMutation({
    mutationFn: async ({ concernId, leadId, raisedBy }: { concernId: string; leadId: string; raisedBy: string }) => {
      // Update concern resolved status
      const { error: err1 } = await supabase.from('concerns').update({ resolved: true }).eq('id', concernId);
      if (err1) throw err1;
      
      // Reset lead concern flag
      const { error: err2 } = await supabase.from('leads').update({ concern: false }).eq('unique_id', leadId);
      if (err2) throw err2;
      
      // Send notification to reporter
      const { data: lead } = await supabase.from('leads').select('name').eq('unique_id', leadId).single();
      await supabase.from('notifications').insert({
        user_id: raisedBy,
        title: '✅ Concern Resolved',
        message: `The concern raised for lead "${lead?.name || 'Lead'}" has been resolved by Admin.`,
        type: 'concern_resolved',
        lead_id: leadId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-concerns-admin'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast.success('Concern marked as resolved!');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Combined User Data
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

  // SLA Monitoring Logic
  const slaAlerts = useMemo(() => {
    if (activeTab !== 'monitoring') return [];
    if (!leads) return [];
    const today = new Date();
    const todayStr = getISTDateString(today);
    return leads.filter(l => {
      if (['Closed', 'Non Interested'].includes(l.lead_status || '')) return false;

      if (l.lead_status === 'New') {
        const assignmentDate = l.assigned_at ? new Date(l.assigned_at) : new Date(l.created_at || l.updated_at);
        const daysSinceAssignment = getWorkingDaysDifference(assignmentDate, today);
        return daysSinceAssignment > 5;
      }

      const lastUpdateStr = getISTDateString(l.updated_at);
      const todayMs = new Date(todayStr).getTime();
      const lastUpdateMs = new Date(lastUpdateStr).getTime();
      const diffDays = Math.floor((todayMs - lastUpdateMs) / (1000 * 60 * 60 * 24));
      return diffDays >= 2;
    });
  }, [leads, activeTab]);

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
    }

    if (dateFrom) {
      fLeads = fLeads.filter(l => getISTDateString(l.created_at) >= dateFrom);
    }
    if (dateTo) {
      fLeads = fLeads.filter(l => getISTDateString(l.created_at) <= dateTo);
    }

    const isFilterActive = (monthFilter && monthFilter !== 'all') || dateFrom || dateTo;
    if (isFilterActive) {
      fClosures = fClosures.filter(c => {
        let hasPaymentInFilter = false;
        const checkPaymentDate = (dateVal: string) => {
          const dStr = getISTDateString(dateVal);
          if (dateFrom && dStr < dateFrom) return false;
          if (dateTo && dStr > dateTo) return false;
          if (monthFilter && monthFilter !== 'all') {
            const [year, month] = monthFilter.split('-').map(Number);
            const ist = getISTYearAndMonth(dateVal);
            if (ist.year !== year || ist.month !== month) return false;
          }
          return true;
        };
        if (c.slot1 && c.slot1_due_date && checkPaymentDate(c.slot1_due_date)) hasPaymentInFilter = true;
        if (c.slot2 && c.next_slot_due_date && checkPaymentDate(c.next_slot_due_date)) hasPaymentInFilter = true;
        if (Array.isArray(c.additional_slots)) {
          c.additional_slots.forEach((slot: any) => {
            if (slot.paid && slot.due_date && checkPaymentDate(slot.due_date)) {
              hasPaymentInFilter = true;
            }
          });
        }
        return hasPaymentInFilter;
      });
    }

    if (statusFilter !== 'all') fLeads = fLeads.filter(l => l.lead_status === statusFilter);
    if (teamFilter !== 'all') {
      const teamUserIds = allUsers.filter(u => u.team === teamFilter).map(u => u.user_id);
      fLeads = fLeads.filter(l => (teamFilter === 'Lead Gen' && teamUserIds.includes(l.lead_generated_by || '')) || (teamFilter === 'Sales' && teamUserIds.includes(l.assigned_to || '')));
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase().trim();
      const qDigits = q.replace(/\D/g, '');
      fLeads = fLeads.filter(l => {
        const lDigits = (l.phone || '').replace(/\D/g, '');
        const phoneMatch = qDigits.length >= 4 
          ? (lDigits.includes(qDigits) || (l.phone || '').toLowerCase().includes(q))
          : (l.phone || '').toLowerCase().includes(q);
        return (
          l.name?.toLowerCase().includes(q) || 
          l.email?.toLowerCase().includes(q) || 
          phoneMatch || 
          (l.display_id || '').toLowerCase().includes(q)
        );
      });
    }
    return { leads: fLeads, closures: fClosures };
  }, [leads, leadClosures, monthFilter, statusFilter, teamFilter, searchQuery, allUsers, dateFrom, dateTo]);

  // Admin lead view filtered by viewMode
  const adminViewLeads = useMemo(() => {
    return filteredData.leads.filter(l => {
      if (adminViewMode === 'personal') return l.assigned_to === null || l.assigned_to === undefined;
      if (adminViewMode === 'team') return !!l.assigned_to;
      return true;
    });
  }, [filteredData.leads, adminViewMode]);

  // Global view — all leads with optional date/search/team filter
  const globalLeads = useMemo(() => {
    if (activeTab !== 'global') return [];
    if (!leads) return [];
    return leads.filter(l => {
      const leadDateStr = getISTDateString(l.created_at);
      if (globalDateFrom && leadDateStr < globalDateFrom) return false;
      if (globalDateTo && leadDateStr > globalDateTo) return false;
      if (globalSalesMemberFilter !== 'all' && l.assigned_to !== globalSalesMemberFilter) return false;
      if (selectedGenerator !== 'all' && l.lead_generated_by !== selectedGenerator) return false;
      if (globalSearch) {
        const q = globalSearch.toLowerCase().trim();
        const qDigits = q.replace(/\D/g, '');
        const lDigits = (l.phone || '').replace(/\D/g, '');
        const phoneMatch = qDigits.length >= 4 
          ? (lDigits.includes(qDigits) || (l.phone || '').toLowerCase().includes(q))
          : (l.phone || '').toLowerCase().includes(q);
        return (
          l.name?.toLowerCase().includes(q) ||
          l.email?.toLowerCase().includes(q) ||
          (l.display_id || '').toLowerCase().includes(q) ||
          phoneMatch
        );
      }
      return true;
    });
  }, [leads, globalDateFrom, globalDateTo, globalSearch, globalSalesMemberFilter, selectedGenerator, activeTab]);

  const isUsingInstantGlobal = activeTab === 'global' && !leads && !!instantGlobalData;
  const globalTotalCount = isUsingInstantGlobal ? instantGlobalData.totalCount : globalLeads.length;
  const globalPageRows = useMemo(() => {
    if (isUsingInstantGlobal) return instantGlobalData.leads;
    return globalLeads.slice((globalPage - 1) * PAGE_SIZE, globalPage * PAGE_SIZE);
  }, [isUsingInstantGlobal, instantGlobalData, globalLeads, globalPage, PAGE_SIZE]);

  // Derived lists for Global View filter dropdowns
  const globalSalesMembersList = useMemo(() => {
    return allUsers
      .filter(u => u.role === 'SALES_TL' || u.role === 'SALES_TM')
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);
  const globalBdUsersList = useMemo(() => {
    return allUsers.filter(u => u.role === 'LEAD_GEN' || u.role === 'LEAD_TL').sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);

  // Derived lists for Admin User Creation TL dropdowns
  const availableSalesTLs = useMemo(() => {
    return allUsers
      .filter(u => u.role === 'SALES_TL')
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);

  const availableBdTLs = useMemo(() => {
    return allUsers
      .filter(u => u.role === 'LEAD_TL')
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers]);

  // Revenue
  // Total combined Xmas KPIs for Admin across all Sales TLs and Members.
  // Prefer server-side totals from the stats RPC (always complete); the
  // client-side lead list is only a fallback while hydration may be partial.
  const xmasStats = useMemo(() => {
    const list = (filteredData.leads || []) as any[];
    const clientEnrollment = list.filter(l => l.lead_status === 'Xmas').length;
    const clientConverted = list.filter(l => {
      if (l.lead_status !== 'Xmas' || !l.marketing_start || !l.marketing_started_at) return false;
      const diffDays = (Date.now() - new Date(l.marketing_started_at).getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= 8;
    }).length;

    return {
      enrollment: dashboardStats?.xmasEnrollment ?? clientEnrollment,
      convertToClosed: dashboardStats?.xmasConverted ?? clientConverted,
    };
  }, [filteredData.leads, dashboardStats]);

  const revenueStats = useMemo(() => {
    const isFilterActive = (monthFilter && monthFilter !== 'all') || dateFrom || dateTo;
    // If server-side stats are already fetched and no filter is active, bypass calculations
    if (dashboardStats && !isFilterActive) {
      return {
        total: dashboardStats.revenue,
        team: {
          Sales: 0,
          LeadGen: 0
        }
      };
    }

    const checkDate = (dateVal: string) => {
      const dStr = getISTDateString(dateVal);
      if (dateFrom && dStr < dateFrom) return false;
      if (dateTo && dStr > dateTo) return false;
      if (monthFilter && monthFilter !== 'all') {
        const [year, month] = monthFilter.split('-').map(Number);
        const ist = getISTYearAndMonth(dateVal);
        if (ist.year !== year || ist.month !== month) return false;
      }
      return true;
    };

    const calcRevenue = (closure: any) => {
      let s1 = 0;
      let s2 = 0;
      let additional = 0;

      if (closure.slot1 && Number(closure.slot1_amount) > 0) {
        const d = closure.slot1_due_date || closure.created_at;
        if (checkDate(d)) {
          s1 = Number(closure.slot1_amount) || 0;
        }
      }

      if (closure.slot2 && Number(closure.slot2_amount) > 0) {
        const d = closure.next_slot_due_date || closure.created_at;
        if (checkDate(d)) {
          s2 = Number(closure.slot2_amount) || 0;
        }
      }

      if (Array.isArray(closure.additional_slots)) {
        closure.additional_slots.forEach((slot: any) => {
          if (slot.paid === true && Number(slot.amount) > 0) {
            const d = slot.due_date || closure.created_at;
            if (checkDate(d)) {
              additional += Number(slot.amount) || 0;
            }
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
  }, [filteredData.closures, allUsers, leadMap, dashboardStats, dateFrom, dateTo, monthFilter]);

  // Charts
  const analyticsData = useMemo(() => {
    if (activeTab !== 'analytics') {
      return { inflow: [], funnel: [], status: [] };
    }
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
  }, [leads, activeTab]);

  // ── Sorted users for comparison charts ──
  const sortedSalesUsers = useMemo(() => {
    const tls = allUsers.filter(u => u.role === 'SALES_TL');
    const tms = allUsers.filter(u => u.role === 'SALES_TM');
    const result: typeof allUsers = [];
    tls.forEach(tl => {
      result.push(tl);
      tms.filter(tm => tm.reports_to === tl.user_id).forEach(tm => result.push(tm));
    });
    const assigned = new Set(result.map(u => u.user_id));
    tms.filter(tm => !assigned.has(tm.user_id)).forEach(tm => result.push(tm));
    return result;
  }, [allUsers]);

  const sortedBdUsers = useMemo(() => {
    const tls = allUsers.filter(u => u.role === 'LEAD_TL');
    const tms = allUsers.filter(u => u.role === 'LEAD_GEN');
    const result: typeof allUsers = [];
    tls.forEach(tl => {
      result.push(tl);
      tms.filter(tm => tm.reports_to === tl.user_id).forEach(tm => result.push(tm));
    });
    const assigned = new Set(result.map(u => u.user_id));
    tms.filter(tm => !assigned.has(tm.user_id)).forEach(tm => result.push(tm));
    return result;
  }, [allUsers]);

  const calcRevenueLocal = (closure: any) => {
    const checkDate = (dateVal: string) => {
      const dStr = getISTDateString(dateVal);
      if (dateFrom && dStr < dateFrom) return false;
      if (dateTo && dStr > dateTo) return false;
      if (monthFilter && monthFilter !== 'all') {
        const [year, month] = monthFilter.split('-').map(Number);
        const ist = getISTYearAndMonth(dateVal);
        if (ist.year !== year || ist.month !== month) return false;
      }
      return true;
    };

    let s1 = 0;
    let s2 = 0;
    let additional = 0;

    if (closure.slot1 && Number(closure.slot1_amount) > 0) {
      const d = closure.slot1_due_date || closure.created_at;
      if (checkDate(d)) {
        s1 = Number(closure.slot1_amount) || 0;
      }
    }

    if (closure.slot2 && Number(closure.slot2_amount) > 0) {
      const d = closure.next_slot_due_date || closure.created_at;
      if (checkDate(d)) {
        s2 = Number(closure.slot2_amount) || 0;
      }
    }

    if (Array.isArray(closure.additional_slots)) {
      closure.additional_slots.forEach((slot: any) => {
        if (slot.paid === true && Number(slot.amount) > 0) {
          const d = slot.due_date || closure.created_at;
          if (checkDate(d)) {
            additional += Number(slot.amount) || 0;
          }
        }
      });
    }

    return s1 + s2 + additional;
  };

  const salesChartData = useMemo(() => {
    if (activeTab !== 'analytics') return [];
    const callLogsMap = new Map<string, number>();
    if (callLogs) {
      callLogs.forEach(c => {
        let isMatch = true;
        if (monthFilter && monthFilter !== 'all') {
          const [yr, mo] = monthFilter.split('-').map(Number);
          const d = new Date(c.call_date);
          isMatch = d.getFullYear() === yr && (d.getMonth() + 1) === mo;
        }
        if (isMatch) {
          callLogsMap.set(c.user_id, (callLogsMap.get(c.user_id) || 0) + (c.call_count || 0));
        }
      });
    }

    const closuresByUser = new Map<string, any[]>();
    filteredData.closures.forEach(c => {
      const lead = leadMap.get(c.lead_id);
      const userId = lead?.assigned_to;
      if (userId) {
        if (!closuresByUser.has(userId)) {
          closuresByUser.set(userId, []);
        }
        closuresByUser.get(userId)!.push(c);
      }
    });

    return sortedSalesUsers.map(u => {
      const callsCount = callLogsMap.get(u.user_id) || 0;
      const userClosures = closuresByUser.get(u.user_id) || [];
      const revenueSum = userClosures.reduce((sum, c) => sum + calcRevenueLocal(c), 0);
      const closuresCount = userClosures.length;

      return {
        name: u.full_name?.split(' ')[0] || u.full_name,
        fullName: u.full_name,
        role: u.role === 'SALES_TL' ? 'TL' : 'Member',
        value: salesMetric === 'calls' ? callsCount : salesMetric === 'revenue' ? revenueSum : closuresCount,
      };
    });
  }, [sortedSalesUsers, callLogs, filteredData.closures, leadMap, monthFilter, salesMetric, activeTab]);

  const bdChartData = useMemo(() => {
    if (activeTab !== 'analytics') return [];
    const callLogsMap = new Map<string, number>();
    if (callLogs) {
      callLogs.forEach(c => {
        let isMatch = true;
        if (monthFilter && monthFilter !== 'all') {
          const [yr, mo] = monthFilter.split('-').map(Number);
          const d = new Date(c.call_date);
          isMatch = d.getFullYear() === yr && (d.getMonth() + 1) === mo;
        }
        if (isMatch) {
          callLogsMap.set(c.user_id, (callLogsMap.get(c.user_id) || 0) + (c.call_count || 0));
        }
      });
    }

    const leadsByUser = new Map<string, number>();
    filteredData.leads.forEach(l => {
      const userId = l.lead_generated_by;
      if (userId) {
        leadsByUser.set(userId, (leadsByUser.get(userId) || 0) + 1);
      }
    });

    return sortedBdUsers.map(u => {
      const callsCount = callLogsMap.get(u.user_id) || 0;
      const leadsCount = leadsByUser.get(u.user_id) || 0;

      return {
        name: u.full_name?.split(' ')[0] || u.full_name,
        fullName: u.full_name,
        role: u.role === 'LEAD_TL' ? 'TL' : 'Member',
        value: bdMetric === 'calls' ? callsCount : leadsCount,
      };
    });
  }, [sortedBdUsers, callLogs, filteredData.leads, monthFilter, bdMetric, activeTab]);

  // Mutations
  const createUserMutation = useMutation({
    mutationFn: async () => {
      const { email, password, full_name, role, department, reports_to } = userForm;
      const cleanedEmail = email.replace(/['"]/g, '').trim();
      const cleanedName = full_name.trim();

      if (!cleanedEmail || !password || !cleanedName || !role) {
        throw new Error('Please fill in all required fields (Name, Email, Password, Role)');
      }

      // Strict company email domain validation (@netbounceplacement.com, case-insensitive)
      const emailLower = cleanedEmail.toLowerCase();
      const emailDomainRegex = /^[a-zA-Z0-9._%+-]+@netbounceplacement\.com$/i;
      if (!emailDomainRegex.test(cleanedEmail) || !emailLower.endsWith('@netbounceplacement.com')) {
        throw new Error('Only @netbounceplacement.com email addresses are allowed.');
      }

      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters long');
      }
      if (role === 'SALES_TM' && !reports_to) {
        throw new Error('Please select a Sales Team Lead (TL) for this Sales Member');
      }
      if (role === 'LEAD_GEN' && !reports_to) {
        throw new Error('Please select a BD Team Lead (TL) for this BD Member');
      }

      const effectiveDept = department.trim() || (
        role === 'SALES_TM' || role === 'SALES_TL' ? 'Sales' :
        role === 'LEAD_GEN' || role === 'LEAD_TL' ? 'BD' :
        role === 'ACCOUNTANT' || role === 'ACCOUNT_MANAGER' ? 'Accounts' :
        role === 'PROCESS_ANALYST' ? 'Operations' : 'Management'
      );

      const { data, error } = await supabase.auth.signUp({
        email: cleanedEmail,
        password,
        options: {
          data: {
            full_name: cleanedName,
            role,
            department: effectiveDept,
            reports_to: reports_to || null,
          },
        },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success('User account created successfully');
      queryClient.invalidateQueries({ queryKey: ['all-profiles-admin'] });
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      queryClient.invalidateQueries({ queryKey: ['concern-recipients'] });
      setUserForm({ email: '', password: '', full_name: '', role: '', department: '', reports_to: '' });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to create user')
  });

  const toggleWeekendAccessMutation = useMutation({
    mutationFn: async ({ userId, grant }: { userId: string; grant: boolean }) => {
      if (grant) {
        const expiry = getUpcomingMondayLockdownEndIST();
        const { error } = await (supabase as any)
          .from('weekend_access_passes')
          .upsert({
            user_id: userId,
            granted_by: user?.id,
            granted_at: new Date().toISOString(),
            valid_until: expiry.toISOString(),
            is_active: true,
          }, { onConflict: 'user_id' });
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from('weekend_access_passes')
          .update({ is_active: false })
          .eq('user_id', userId);
        if (error) throw error;
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['weekend-access-passes'] });
      toast.success(variables.grant ? 'Weekend Access pass granted until Monday 7:30 PM' : 'Weekend Access pass revoked');
    },
    onError: (err: any) => toast.error(err.message || 'Failed to update weekend access pass'),
  });

  const reassignLeadMutation = useMutation({
    mutationFn: async ({ leadId, userId }: { leadId: string, userId: string }) => {
      const lead = leads?.find(l => l.unique_id === leadId);
      const leadName = lead?.name || 'Lead';
      const oldAssignee = lead?.assigned_to;
      const prevOwnerName = oldAssignee ? (allUsers.find(u => u.user_id === oldAssignee)?.full_name || 'Unknown') : 'Unassigned Pool';
      const salesName = allUsers.find(u => u.user_id === userId)?.full_name || 'Salesperson';
      const performerName = profile?.full_name || 'Admin';

      const { error } = await supabase.from('leads').update({ assigned_to: userId }).eq('unique_id', leadId);
      if (error) throw error;

      // Notifications
      const admins = allUsers.filter(u => u.role === 'ADMIN').map(u => u.user_id);
      const targets = new Set<string>([...admins, userId]);
      const msg = oldAssignee
        ? `Lead "${leadName}" has been reassigned from ${prevOwnerName} to ${salesName} by ${performerName}.`
        : `Lead "${leadName}" has been assigned from ${prevOwnerName} to ${salesName} by ${performerName}.`;

      const notifs = Array.from(targets).map(tId => ({
        user_id: tId,
        title: oldAssignee ? 'Lead Reassigned' : 'Lead Assigned',
        message: msg,
        type: 'reassign',
        lead_id: leadId,
      }));
      await supabase.from('notifications').insert(notifs);
    },
    onSuccess: () => { toast.success('Reassigned'); queryClient.invalidateQueries({ queryKey: ['all-leads-admin'] }); },
    onError: (err: any) => toast.error(err.message)
  });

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
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-stats'] }),
      queryClient.invalidateQueries({ queryKey: ['all-leads-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['leads'] }),
      queryClient.invalidateQueries({ queryKey: ['all-profiles-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['all-user-roles-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['all-call-logs-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['all-closures-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['all-concerns-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['all-notifications-admin'] }),
    ]);
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success('Dashboard data refreshed');
    }, 500);
  };

  const isFilterActive = (monthFilter && monthFilter !== 'all') || dateFrom || dateTo;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6 bg-background/50 backdrop-blur-xl p-6 rounded-2xl border border-primary/10 shadow-2xl sticky top-0 z-30">
        <div className="flex items-center gap-4"><div className="p-3 bg-primary/10 rounded-xl"><LayoutDashboard className="h-6 w-6 text-primary" /></div><div><h1 className="text-2xl font-display font-bold tracking-tight nb-gradient bg-clip-text text-transparent">Admin Dashboard</h1><p className="text-muted-foreground text-[10px] font-medium uppercase tracking-widest mt-0.5">Admin Analytics & Monitoring Layer</p></div></div>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="bg-accent/30 p-1 rounded-lg border border-border/50"><TabsList className="bg-transparent border-none"><TabsTrigger value="control" className="data-[state=active]:bg-background text-xs">Control</TabsTrigger><TabsTrigger value="analytics" className="data-[state=active]:bg-background text-xs">Analytics</TabsTrigger><TabsTrigger value="monitoring" className="data-[state=active]:bg-background text-xs">Monitoring</TabsTrigger><TabsTrigger value="global" className="data-[state=active]:bg-background text-xs">Global View</TabsTrigger></TabsList></Tabs>
          <div className="h-8 w-[1px] bg-border/50 mx-1" />
          <div className="flex items-center gap-1.5 bg-background/50 px-2.5 rounded-md border border-border/50 h-9 shrink-0">
            <span className="text-[10px] text-muted-foreground font-medium pr-0.5 select-none">Date:</span>
            <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-[120px] h-7 text-[11px] border-0 bg-transparent pl-1.5 pr-2 focus-visible:ring-0 focus-visible:ring-offset-0 focus:bg-accent/40 rounded-sm" />
            <span className="text-muted-foreground text-[10px] px-0.5 select-none">—</span>
            <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-[120px] h-7 text-[11px] border-0 bg-transparent pl-1.5 pr-2 focus-visible:ring-0 focus-visible:ring-offset-0 focus:bg-accent/40 rounded-sm" />
            {(dateFrom || dateTo) && (
              <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" onClick={() => { setDateFrom(''); setDateTo(''); }}>
                <XCircle className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Select value={monthFilter} onValueChange={(v) => { setMonthFilter(v); localStorage.setItem('netbounce_crm_month_filter_yyyy_mm', v); }} disabled={!!(dateFrom || dateTo)}>
            <SelectTrigger className="w-28 h-9 bg-accent/30 border-border/50 text-xs">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Time</SelectItem>
              {["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m, i) => {
                const val = `${new Date().getFullYear()}-${String(i + 1).padStart(2, '0')}`;
                return <SelectItem key={val} value={val}>{m}</SelectItem>;
              })}
            </SelectContent>
          </Select>
          <Select value={teamFilter} onValueChange={setTeamFilter}><SelectTrigger className="w-32 h-9 bg-accent/30 border-border/50 text-xs"><SelectValue placeholder="Team" /></SelectTrigger><SelectContent><SelectItem value="all">All Teams</SelectItem><SelectItem value="Lead Gen">Lead Gen</SelectItem><SelectItem value="Sales">Sales</SelectItem></SelectContent></Select>
          <div className="relative w-48 h-9"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input type="search" autoComplete="off" placeholder="Search name, id, email, phone..." className="pl-9 h-full bg-accent/30 border-border/50 focus-visible:ring-primary/30 text-xs" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} /></div>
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
        {activeTab === 'control' && (
          <motion.div key="control" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <StatCard title="Total Leads" value={(dashboardStats && !isFilterActive) ? dashboardStats.totalLeads : filteredData.leads.length} icon={Users} delay={0} isLoading={isLoadingStats} />
              <StatCard title="Pipeline" value={(dashboardStats && !isFilterActive) ? dashboardStats.pipeline : filteredData.leads.filter(l => !['Closed', 'Non Interested'].includes(l.lead_status || '')).length} icon={TrendingUp} delay={0.1} isLoading={isLoadingStats} />
              <StatCard title="Closures" value={(dashboardStats && !isFilterActive) ? dashboardStats.closures : filteredData.leads.filter(l => l.lead_status === 'Closed').length} icon={CheckCircle} delay={0.2} isLoading={isLoadingStats} />
              <StatCard title="Revenue" value={`$${((dashboardStats && !isFilterActive) ? dashboardStats.revenue : revenueStats.total).toLocaleString()}`} icon={DollarSign} delay={0.3} isLoading={isLoadingStats} />
                <StatCard title="Xmas Enrollment" value={xmasStats.enrollment} icon={Gift} delay={0.2} isLoading={isLoadingStats} />
                <StatCard title="Xmas Convert to closed" value={xmasStats.convertToClosed} icon={Sparkles} delay={0.25} isLoading={isLoadingStats} />
            </div>
            {isAdmin && (
              <>
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <Card className="glass-card xl:col-span-1 border-primary/20">
                  <CardHeader className="pb-3 border-b border-border/40">
                    <CardTitle className="text-xl font-display flex items-center gap-2">
                      <UserPlus className="h-5 w-5 text-primary" /> Create User
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground">
                      Provision authorized CRM account with team mapping
                    </CardDescription>
                  </CardHeader>
                  <form onSubmit={(e) => { e.preventDefault(); createUserMutation.mutate(); }}>
                    <CardContent className="space-y-3 pt-4">
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Full Name *</Label>
                        <Input 
                          placeholder="e.g. Rahul Sharma" 
                          value={userForm.full_name} 
                          onChange={e => setUserForm(f => ({...f, full_name: e.target.value}))} 
                          className="h-9 bg-accent/20 text-xs" 
                          autoComplete="new-name"
                          required
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Official Email *</Label>
                        <Input 
                          placeholder="name@netbounceplacement.com" 
                          type="email"
                          value={userForm.email} 
                          onChange={e => setUserForm(f => ({...f, email: e.target.value}))} 
                          className="h-9 bg-accent/20 text-xs" 
                          autoComplete="new-email"
                          required
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Password *</Label>
                        <Input 
                          placeholder="Min 6 characters" 
                          type="password" 
                          value={userForm.password} 
                          onChange={e => setUserForm(f => ({...f, password: e.target.value}))} 
                          className="h-9 bg-accent/20 text-xs" 
                          autoComplete="new-password"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Role *</Label>
                          <Select value={userForm.role} onValueChange={handleRoleChange}>
                            <SelectTrigger className="h-9 bg-accent/20 text-xs">
                              <SelectValue placeholder="Select Role" />
                            </SelectTrigger>
                            <SelectContent>
                              {ROLES.map(r => (
                                <SelectItem key={r} value={r}>
                                  {ROLE_LABELS[r] || r}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Department</Label>
                          <Input 
                            placeholder="Dept" 
                            value={userForm.department} 
                            onChange={e => setUserForm(f => ({...f, department: e.target.value}))} 
                            className="h-9 bg-accent/20 text-xs" 
                            autoComplete="new-dept"
                          />
                        </div>
                      </div>

                      {/* Dynamic Sales Team Lead dropdown */}
                      {userForm.role === 'SALES_TM' && (
                        <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/20 space-y-1.5 animate-fadeIn">
                          <Label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" /> Sales Team Lead (TL) <span className="text-red-500">*</span>
                          </Label>
                          <Select 
                            value={userForm.reports_to} 
                            onValueChange={v => setUserForm(f => ({ ...f, reports_to: v }))}
                          >
                            <SelectTrigger className="h-9 bg-background/80 text-xs border-primary/30">
                              <SelectValue placeholder="Select Sales TL" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableSalesTLs.map(tl => (
                                <SelectItem key={tl.user_id} value={tl.user_id}>
                                  {tl.full_name}
                                </SelectItem>
                              ))}
                              {availableSalesTLs.length === 0 && (
                                <div className="p-2 text-xs text-muted-foreground text-center">
                                  No Sales TLs found in database
                                </div>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {/* Dynamic BD Team Lead dropdown */}
                      {userForm.role === 'LEAD_GEN' && (
                        <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 space-y-1.5 animate-fadeIn">
                          <Label className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" /> BD Team Lead (TL) <span className="text-red-500">*</span>
                          </Label>
                          <Select 
                            value={userForm.reports_to} 
                            onValueChange={v => setUserForm(f => ({ ...f, reports_to: v }))}
                          >
                            <SelectTrigger className="h-9 bg-background/80 text-xs border-emerald-500/30">
                              <SelectValue placeholder="Select BD TL" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableBdTLs.map(tl => (
                                <SelectItem key={tl.user_id} value={tl.user_id}>
                                  {tl.full_name}
                                </SelectItem>
                              ))}
                              {availableBdTLs.length === 0 && (
                                <div className="p-2 text-xs text-muted-foreground text-center">
                                  No BD TLs found in database
                                </div>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      <Button 
                        type="submit" 
                        className="w-full nb-gradient h-9 text-xs font-medium shadow-md mt-2"
                        disabled={createUserMutation.isPending}
                      >
                        {createUserMutation.isPending ? 'Creating Member...' : 'Create Member'}
                      </Button>
                    </CardContent>
                  </form>
                </Card>

                <Card className="glass-card xl:col-span-2 overflow-hidden">
                  <CardHeader className="pb-2 border-b border-border/30 flex flex-row items-center justify-between flex-wrap gap-2">
                    <div>
                      <CardTitle className="text-xl font-display">Active Directory</CardTitle>
                      <CardDescription className="text-xs text-muted-foreground">
                        {allUsers.length} total active users provisioned
                      </CardDescription>
                    </div>
                    <div>
                      {isWeekendLockdownActive() ? (
                        <Badge variant="destructive" className="flex items-center gap-1 text-[10px] font-normal">
                          <Lock className="h-3 w-3 animate-pulse" /> Weekend Lockdown Active (Sat 4:30 AM – Mon 7:30 PM IST)
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-emerald-400 border-emerald-500/30 flex items-center gap-1 text-[10px] font-normal">
                          <Unlock className="h-3 w-3" /> Standard Hours (Next Lock: Sat 4:30 AM)
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {renderDeferred ? (
                      <div className="max-h-[340px] overflow-y-auto">
                        <Table>
                          <TableHeader className="bg-accent/50 sticky top-0">
                            <TableRow>
                              <TableHead className="text-xs">User / Email</TableHead>
                              <TableHead className="text-xs">Role & Team</TableHead>
                              <TableHead className="text-xs">Weekend Pass</TableHead>
                              <TableHead className="text-xs text-right">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {allUsers.map(u => {
                              const tlName = u.reports_to ? (allUsers.find(tl => tl.user_id === u.reports_to)?.full_name || null) : null;
                              const isRestrictedRole = isRoleRestrictedOnWeekend(u.role);
                              const hasActivePass = activeWeekendPassesMap.has(u.user_id);
                              return (
                                <TableRow key={u.user_id} className="hover:bg-accent/20 transition-colors">
                                  <TableCell className="text-xs">
                                    <div className="font-medium text-foreground">{u.full_name}</div>
                                    <div className="text-[11px] text-muted-foreground">{u.email || '—'}</div>
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <Badge variant="outline" className="text-[10px]">
                                        {ROLE_LABELS[u.role] || u.role}
                                      </Badge>
                                      {tlName && (
                                        <span className="text-[10px] text-muted-foreground bg-accent/40 px-1.5 py-0.5 rounded border border-border/40">
                                          TL: {tlName}
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    {!isRestrictedRole ? (
                                      <span className="text-[10px] text-emerald-400/90 flex items-center gap-1 font-medium">
                                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Always Active
                                      </span>
                                    ) : hasActivePass ? (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-6 text-[10px] px-2 border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 flex items-center gap-1 font-medium shadow-sm"
                                        title="Click to revoke weekend pass"
                                        onClick={() => toggleWeekendAccessMutation.mutate({ userId: u.user_id, grant: false })}
                                        disabled={toggleWeekendAccessMutation.isPending}
                                      >
                                        <KeyRound className="h-3 w-3 text-emerald-400" /> Pass Active (Revoke)
                                      </Button>
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-6 text-[10px] px-2 border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/50 flex items-center gap-1"
                                        title="Grant Weekend Pass expiring Monday 7:30 PM IST"
                                        onClick={() => toggleWeekendAccessMutation.mutate({ userId: u.user_id, grant: true })}
                                        disabled={toggleWeekendAccessMutation.isPending}
                                      >
                                        <Lock className="h-3 w-3" /> Grant Pass
                                      </Button>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                      title="Delete user account"
                                      onClick={() => setUserToDelete({ user_id: u.user_id, full_name: u.full_name || 'User', role: u.role })}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <ViewSkeleton />
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Safe User Deletion Confirmation Dialog */}
              <Dialog open={!!userToDelete} onOpenChange={open => !open && !isDeletingUser && setUserToDelete(null)}>
                <DialogContent className="max-w-md bg-[#0a1128] border-border text-white">
                  <DialogHeader>
                    <DialogTitle className="text-lg font-display text-destructive flex items-center gap-2">
                      <ShieldAlert className="h-5 w-5" /> Delete User Account
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground pt-2 space-y-2">
                      <p>
                        Are you sure you want to delete <strong className="text-white">{userToDelete?.full_name}</strong>?
                      </p>
                      <p className="text-[11px] bg-accent/20 p-2 rounded border border-border/50 text-[#a0aec0]">
                        🛡️ <strong>Safety Guarantee:</strong> This action will remove the user's CRM access. All historical CRM data (leads, calls, payments, closures, revenue) will remain completely intact.
                      </p>
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter className="gap-2 sm:gap-0 mt-4">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setUserToDelete(null)}
                      disabled={isDeletingUser}
                    >
                      Cancel
                    </Button>
                    <Button 
                      variant="destructive" 
                      size="sm"
                      disabled={isDeletingUser}
                      onClick={async () => {
                        if (!userToDelete) return;
                        const uid = userToDelete.user_id;
                        setIsDeletingUser(true);
                        try {
                          await supabase.from('user_roles').delete().eq('user_id', uid);
                          await supabase.from('profiles').delete().eq('user_id', uid);
                          queryClient.invalidateQueries({ queryKey: ['all-profiles-admin'] });
                          queryClient.invalidateQueries({ queryKey: ['all-users'] });
                          queryClient.invalidateQueries({ queryKey: ['concern-recipients'] });
                          toast.success('User account removed successfully');
                          setUserToDelete(null);
                        } catch (err: any) {
                          toast.error(err.message || 'Failed to delete user');
                        } finally {
                          setIsDeletingUser(false);
                        }
                      }}
                    >
                      {isDeletingUser ? 'Deleting...' : 'Confirm Delete'}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          )}
            {/* Lead View with Personal/Team/Global toggle */}
            <Card className="glass-card border-primary/10 overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between border-b border-border/50 bg-accent/5 flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <CardTitle className="text-xl font-display">Lead Management</CardTitle>
                  <Badge className="nb-gradient border-none">{adminViewLeads.length} Records</Badge>
                </div>
                <div className="flex items-center gap-1 bg-accent/40 rounded-lg p-1">
                  {(['personal', 'team', 'global'] as const).map(m => (
                    <button
                      key={m}
                      onClick={() => setAdminViewMode(m)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
                        adminViewMode === m
                          ? 'nb-gradient text-white shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {m === 'personal' ? 'Unassigned' : m === 'team' ? 'Assigned' : 'All Leads'}
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {renderDeferred ? (
                  <div className="max-h-[520px] overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-accent/50 sticky top-0">
                        <TableRow>
                          <TableHead className="text-xs">ID</TableHead>
                          <TableHead className="text-xs">Date</TableHead>
                          <TableHead className="text-xs">Candidate</TableHead>
                          <TableHead className="text-xs">Status</TableHead>
                          <TableHead className="text-xs">Assigned To</TableHead>
                          <TableHead className="text-xs">Generated By</TableHead>
                          <TableHead className="text-xs text-right">Reassign</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {adminViewLeads.slice((controlPage - 1) * 30, controlPage * 30).map(lead => (
                          <TableRow key={lead.unique_id} className={lead.lead_status === 'Hot Prospect' ? 'bg-red-500/10' : ''}>
                            <TableCell className="text-[10px] text-muted-foreground font-mono">{lead.display_id || lead.unique_id?.slice(0,8)}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{formatDate(lead.created_at)}</TableCell>
                            <TableCell>
                              <div className="text-xs font-bold">{lead.name}</div>
                              <div className="text-[10px] text-muted-foreground">{lead.email}</div>
                            </TableCell>
                            <TableCell>
                              <Badge className="text-[10px]" variant={lead.lead_status === 'Closed' ? 'default' : 'outline'}>{lead.lead_status}</Badge>
                            </TableCell>
                            <TableCell className="text-xs">{lead.assigned_to ? (userMap.get(lead.assigned_to)?.full_name || <span className="text-muted-foreground italic">Unassigned</span>) : <span className="text-muted-foreground italic">Unassigned</span>}</TableCell>
                            <TableCell className="text-xs">{lead.lead_generated_by ? (userMap.get(lead.lead_generated_by)?.full_name || '—') : '—'}</TableCell>
                            <TableCell className="text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-8 w-8"><RefreshCw className="h-3.5 w-3.5" /></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                  <div className="px-2 py-1.5 text-[10px] font-bold text-muted-foreground uppercase border-b mb-1">Reassign To</div>
                                  {allUsers.filter(u => u.team === 'Sales').map(u => (
                                    <DropdownMenuItem key={u.user_id} className="text-xs" onClick={() => reassignLeadMutation.mutate({ leadId: lead.unique_id, userId: u.user_id })}>{u.full_name}</DropdownMenuItem>
                                  ))}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {adminViewLeads.length === 0 && (
                      <div className="text-center py-10 text-muted-foreground text-sm">No leads in this view</div>
                    )}
                  </div>
                ) : (
                  <ViewSkeleton />
                )}
              </CardContent>
              {renderDeferred && adminViewLeads.length > 0 && (
                <div className="flex justify-between items-center p-4 border-t border-border flex-wrap gap-2 bg-accent/5">
                  <span className="text-xs text-muted-foreground">
                    Showing {Math.min(adminViewLeads.length, (controlPage - 1) * 30 + 1)} to {Math.min(adminViewLeads.length, controlPage * 30)} of {adminViewLeads.length} leads
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={controlPage === 1}
                      onClick={() => setControlPage(p => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-xs font-medium">
                      Page {controlPage} of {Math.ceil(adminViewLeads.length / 30) || 1}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={controlPage * 30 >= adminViewLeads.length}
                      onClick={() => setControlPage(p => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        )}

        {activeTab === 'analytics' && (
          <motion.div key="analytics" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
            {renderDeferred ? (
              <>
                {/* Daily Inflow — full width */}
                <Card className="glass-card"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><Activity className="h-5 w-5 text-primary" /> Daily Inflow</CardTitle></CardHeader><CardContent className="h-[250px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={analyticsData.inflow}><defs><linearGradient id="colorInflow" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="name" tick={{fontSize: 10}} /><YAxis tick={{fontSize: 10}} /><Tooltip /><Area type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorInflow)" /></AreaChart></ResponsiveContainer></CardContent></Card>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Sales Team Performance Chart */}
                  <Card className="glass-card">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <CardTitle className="text-lg font-display flex items-center gap-2">
                          <BarChart3 className="h-5 w-5 text-blue-500" /> Sales Team Performance
                        </CardTitle>
                        <div className="flex items-center gap-1 bg-accent/40 rounded-lg p-1">
                          {(['calls', 'revenue', 'closures'] as const).map(m => (
                            <button
                              key={m}
                              onClick={() => setSalesMetric(m)}
                              className={`px-3 py-1 rounded-md text-xs font-medium transition-all duration-200 ${
                                salesMetric === m
                                  ? 'bg-blue-500 text-white shadow-sm'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {m.charAt(0).toUpperCase() + m.slice(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        <span className="inline-flex items-center gap-1 mr-3"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> TL</span>
                        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400 inline-block" /> Member</span>
                      </p>
                    </CardHeader>
                    <CardContent className="h-[280px]">
                      {salesChartData.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No sales team data</div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={salesChartData} margin={{ top: 4, right: 8, left: 0, bottom: 40 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <Tooltip
                              formatter={(value: any) => [
                                salesMetric === 'revenue' ? `$${Number(value).toLocaleString()}` : value,
                                salesMetric.charAt(0).toUpperCase() + salesMetric.slice(1)
                              ]}
                              labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
                            />
                            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                              {salesChartData.map((entry, idx) => (
                                <Cell key={idx} fill={entry.role === 'TL' ? '#3b82f6' : '#38bdf8'} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </CardContent>
                  </Card>

                  {/* BD Team Performance Chart */}
                  <Card className="glass-card">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <CardTitle className="text-lg font-display flex items-center gap-2">
                          <BarChart3 className="h-5 w-5 text-emerald-500" /> BD Team Performance
                        </CardTitle>
                        <div className="flex items-center gap-1 bg-accent/40 rounded-lg p-1">
                          {(['calls', 'leads'] as const).map(m => (
                            <button
                              key={m}
                              onClick={() => setBdMetric(m)}
                              className={`px-3 py-1 rounded-md text-xs font-medium transition-all duration-200 ${
                                bdMetric === m
                                  ? 'bg-emerald-500 text-white shadow-sm'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {m.charAt(0).toUpperCase() + m.slice(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        <span className="inline-flex items-center gap-1 mr-3"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> TL</span>
                        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-teal-400 inline-block" /> Member</span>
                      </p>
                    </CardHeader>
                    <CardContent className="h-[280px]">
                      {bdChartData.length === 0 ? (
                        <div className="flex items-center justify-center h-full text-muted-foreground text-sm">No BD team data</div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={bdChartData} margin={{ top: 4, right: 8, left: 0, bottom: 40 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <Tooltip
                              formatter={(value: any) => [value, bdMetric === 'calls' ? 'Calls' : 'Leads Generated']}
                              labelFormatter={(label, payload) => payload?.[0]?.payload?.fullName || label}
                            />
                            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                              {bdChartData.map((entry, idx) => (
                                <Cell key={idx} fill={entry.role === 'TL' ? '#10b981' : '#2dd4bf'} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* Distribution chart row — no inline labels to prevent overlap */}
                <div className="grid grid-cols-1 gap-6">
                  <Card className="glass-card"><CardHeader><CardTitle className="text-lg font-display flex items-center gap-2"><PieChartIcon className="h-5 w-5 text-purple-500" /> Lead Status Distribution</CardTitle></CardHeader><CardContent className="h-[320px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={analyticsData.status} dataKey="value" nameKey="name" cx="50%" cy="45%" outerRadius={100} innerRadius={40}>{analyticsData.status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(value: any, name: any) => [value, name]} /><Legend verticalAlign="bottom" height={36} /></PieChart></ResponsiveContainer></CardContent></Card>
                </div>
              </>
            ) : (
              <ViewSkeleton />
            )}
          </motion.div>
        )}

        {activeTab === 'monitoring' && (
          <motion.div key="monitoring" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, y: -20 }} className="space-y-6">
            {renderDeferred ? (
              <>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <Card className="glass-card border-red-500/20 bg-red-500/5"><CardHeader className="pb-2 text-red-500 flex flex-row items-center justify-between"><CardTitle className="text-lg font-display flex items-center gap-2"><Clock className="h-5 w-5" /> SLA Breaches</CardTitle><Badge variant="destructive" className="animate-pulse">{slaAlerts.length} Alerts</Badge></CardHeader><CardContent className="p-0"><div className="max-h-[350px] overflow-y-auto"><Table><TableHeader className="bg-red-500/10"><TableRow><TableHead className="text-xs">Lead</TableHead><TableHead className="text-xs">Assigned</TableHead><TableHead className="text-xs text-right">Action</TableHead></TableRow></TableHeader><TableBody>{slaAlerts.slice(0, 10).map(l => (<TableRow key={l.unique_id} className="border-red-500/10"><TableCell className="text-xs font-bold">{l.name}</TableCell><TableCell className="text-xs">{allUsers.find(u => u.user_id === l.assigned_to)?.full_name || 'Unassigned'}</TableCell><TableCell className="text-right"><Button variant="ghost" size="sm" className="h-7 text-[10px] text-red-500" onClick={() => setActiveTab('control')}>Reassign</Button></TableCell></TableRow>))}</TableBody></Table></div></CardContent></Card>
                  <Card className="glass-card border-amber-500/20 bg-amber-500/5"><CardHeader className="pb-2 text-amber-500"><CardTitle className="text-lg font-display flex items-center gap-2"><AlertTriangle className="h-5 w-5" /> Concern Center</CardTitle></CardHeader><CardContent className="p-0"><div className="max-h-[350px] overflow-y-auto"><Table><TableHeader className="bg-amber-500/10"><TableRow><TableHead className="text-xs">Lead</TableHead><TableHead className="text-xs">Issue</TableHead><TableHead className="text-xs text-right">Action</TableHead></TableRow></TableHeader><TableBody>{concerns?.slice(0, 10).map(c => (<TableRow key={c.id} className="border-amber-500/10"><TableCell className="text-xs font-bold">{leads?.find(l => l.unique_id === c.lead_id)?.name || 'Unknown'}</TableCell><TableCell className="text-xs italic">"{c.description}"</TableCell><TableCell className="text-right"><Button variant="ghost" size="sm" className="h-7 text-[10px] text-amber-500 hover:bg-amber-500/10" onClick={() => resolveConcernMutation.mutate({ concernId: c.id, leadId: c.lead_id, raisedBy: c.raised_by })} disabled={resolveConcernMutation.isPending}>Resolve</Button></TableCell></TableRow>))}</TableBody></Table></div></CardContent></Card>
                </div>
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg font-display flex items-center gap-2">
                      <Bell className="h-5 w-5 text-primary animate-bell-shake" /> Notification Hub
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
                                {format(parseISO(n.created_at), 'PPPP p')}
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

        {activeTab === 'global' && (
          <motion.div key="global" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-6">
            <Card className="glass-card border-primary/10 overflow-hidden">
              <CardHeader className="flex flex-col gap-3 border-b border-border/50 bg-accent/5">
                <div className="flex flex-row items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <CardTitle className="text-xl font-display">Global Leads</CardTitle>
                    <Badge className="nb-gradient border-none">{globalTotalCount} Records</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 bg-background px-2.5 rounded-md border border-input h-9 shrink-0">
                      <span className="text-xs text-muted-foreground font-medium pr-1 select-none">Date:</span>
                      <Input type="date" value={globalDateFrom} onChange={e => setGlobalDateFrom(e.target.value)} className="w-[120px] h-7 text-xs border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0" />
                      <span className="text-muted-foreground text-xs px-0.5 select-none">—</span>
                      <Input type="date" value={globalDateTo} onChange={e => setGlobalDateTo(e.target.value)} className="w-[120px] h-7 text-xs border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0" />
                    </div>
                    <div className="relative h-9 w-48">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input type="search" autoComplete="off" placeholder="Search name, id, email, phone..." className="pl-9 h-full bg-accent/30 border-border/50 text-xs" value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
                {/* Advanced Filters Row */}
                <div className="flex flex-wrap items-center gap-3">
                  <Select value={globalSalesMemberFilter} onValueChange={setGlobalSalesMemberFilter}>
                    <SelectTrigger className="w-44 h-8 text-xs bg-accent/30 border-border/50">
                      <SelectValue placeholder="All Members" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Members</SelectItem>
                      {globalSalesMembersList.map(u => (
                        <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={selectedGenerator} onValueChange={setSelectedGenerator}>
                    <SelectTrigger className="w-44 h-8 text-xs bg-accent/30 border-border/50">
                      <SelectValue placeholder="All Lead Generators" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Lead Generators</SelectItem>
                      {globalBdUsersList.map(u => (
                        <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(globalSalesMemberFilter !== 'all' || selectedGenerator !== 'all') && (
                    <button onClick={() => { setGlobalSalesMemberFilter('all'); setSelectedGenerator('all'); }} className="text-xs text-muted-foreground hover:text-foreground underline">
                      Clear filters
                    </button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {renderDeferred ? (
                  <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-accent/50 sticky top-0">
                        <TableRow>
                          <TableHead className="text-xs w-10">#</TableHead>
                          <TableHead className="text-xs">ID</TableHead>
                          <TableHead className="text-xs">Date</TableHead>
                          <TableHead className="text-xs">Name</TableHead>
                          <TableHead className="text-xs">Email</TableHead>
                          <TableHead className="text-xs">Phone</TableHead>
                          <TableHead className="text-xs">LinkedIn</TableHead>
                          <TableHead className="text-xs">Tech</TableHead>
                          <TableHead className="text-xs">Status</TableHead>
                          <TableHead className="text-xs">Generated By</TableHead>
                          <TableHead className="text-xs">Assigned To</TableHead>
                          <TableHead className="text-xs">Source</TableHead>
                          <TableHead className="text-xs">Last Activity</TableHead>
                          <TableHead className="text-xs text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {globalPageRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={13} className="text-center py-10 text-muted-foreground text-sm">No leads found</TableCell>
                          </TableRow>
                        ) : (
                          globalPageRows.map((lead, idx) => (
                            <TableRow key={lead.unique_id} className="hover:bg-accent/20 border-border/50">
                              <TableCell className="text-xs text-muted-foreground font-medium w-10">{(globalPage - 1) * PAGE_SIZE + idx + 1}</TableCell>
                              <TableCell className="text-xs font-mono text-primary font-bold">{(lead as any).display_id || '—'}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{formatDate(lead.created_at)}</TableCell>
                              <TableCell className="text-xs font-medium">{lead.name}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{lead.email}</TableCell>
                              <TableCell className="text-xs">{lead.phone || '—'}</TableCell>
                              <TableCell className="text-xs">
                                {lead.linkedin_url ? (
                                  <a 
                                    href={lead.linkedin_url.trim().startsWith('http') || lead.linkedin_url.trim().startsWith('//') ? lead.linkedin_url.trim() : `https://${lead.linkedin_url.trim()}`} 
                                    target="_blank" 
                                    rel="noreferrer" 
                                    className="text-primary underline"
                                  >
                                    View
                                  </a>
                                ) : '—'}
                              </TableCell>
                              <TableCell className="text-xs">{lead.technology || '—'}</TableCell>
                              <TableCell>
                                <Badge className={`text-[10px] ${statusColors[lead.lead_status || ''] || 'bg-secondary/10 text-secondary-foreground'}`}>
                                  {lead.lead_status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">{lead.lead_generated_by ? (allUsers.find(u => u.user_id === lead.lead_generated_by)?.full_name || 'System') : 'System'}</TableCell>
                              <TableCell className="text-xs">{allUsers.find(u => u.user_id === lead.assigned_to)?.full_name || <span className="italic text-muted-foreground">Unassigned</span>}</TableCell>
                              <TableCell className="text-xs">{lead.lead_source || '—'}</TableCell>
                              <TableCell className="text-xs">{new Date(lead.updated_at).toLocaleDateString()}</TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedLead(lead)} title="View Details">
                                    <Eye className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-700 hover:bg-amber-500/10" onClick={() => setEditLead(lead)} title="Edit Lead">
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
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
              {renderDeferred && globalTotalCount > 0 && (
                <div className="flex justify-between items-center p-4 border-t border-border flex-wrap gap-2 bg-accent/5">
                  <span className="text-xs text-muted-foreground">
                    Showing {Math.min(globalTotalCount, (globalPage - 1) * PAGE_SIZE + 1)} to {Math.min(globalTotalCount, globalPage * PAGE_SIZE)} of {globalTotalCount} leads
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={globalPage === 1}
                      onClick={() => setGlobalPage(p => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-xs font-medium">
                      Page {globalPage} of {Math.ceil(globalTotalCount / PAGE_SIZE) || 1}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={globalPage * PAGE_SIZE >= globalTotalCount}
                      onClick={() => setGlobalPage(p => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {selectedLead && (
        <LeadDetailDialog
          open={selectedLead !== null}
          onClose={() => setSelectedLead(null)}
          lead={selectedLead}
        />
      )}

      {editLead && (
        <EditLeadDialog
          open={!!editLead}
          onClose={() => setEditLead(null)}
          lead={editLead}
          queryKeys={[['leads'], ['leads-with-comments']]}
        />
      )}
    </div>
  );
};

export default AdminDashboard;
