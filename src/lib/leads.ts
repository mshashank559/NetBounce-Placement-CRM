import { supabase } from "@/integrations/supabase/client";
import { getISTYearAndMonth, getNextDayString } from "@/lib/dateUtils";

let cachedLeads: any[] | null = null;
let lastFetchTime = 0;
let pendingPromise: Promise<any[]> | null = null;
const CACHE_TTL = 1000 * 60 * 2; // 2 minutes in-memory cache
const SNAPSHOT_PREFIX = 'nb_global_page1_v2_';
const SNAPSHOT_MAX_AGE_MS = 1000 * 60 * 15; // 15 minutes warm cache for instant 0ms hard-refresh paint

export interface GlobalLeadsPageResult {
  leads: any[];
  totalCount: number;
}

export interface GlobalLeadsPageParams {
  page?: number;
  pageSize?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  month?: string;
  useBDBusinessBoundary?: boolean;
  assignedTo?: string;
  teamLeadId?: string;
  generatedBy?: string;
  statusFilter?: string;
  requireAssigned?: boolean;
  cacheScope?: string;
  selectColumns?: string;
}

export function getCachedGlobalLeadsPage(cacheScope = 'all'): GlobalLeadsPageResult | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${cacheScope}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { leads?: any[]; totalCount?: number; savedAt?: number };
    if (!Array.isArray(parsed?.leads) || typeof parsed?.savedAt !== 'number') return undefined;
    if (Date.now() - parsed.savedAt > SNAPSHOT_MAX_AGE_MS) return undefined;
    return {
      leads: parsed.leads,
      totalCount: typeof parsed.totalCount === 'number' ? parsed.totalCount : parsed.leads.length,
    };
  } catch {
    return undefined;
  }
}

export function saveGlobalLeadsSnapshot(cacheScope: string, leads: any[], totalCount: number): void {
  if (typeof window === 'undefined' || !Array.isArray(leads)) return;
  try {
    localStorage.setItem(
      `${SNAPSHOT_PREFIX}${cacheScope}`,
      JSON.stringify({
        leads: leads.slice(0, 50),
        totalCount,
        savedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearGlobalLeadsSnapshots(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SNAPSHOT_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // Non-critical
  }
}

export function invalidateLeadsCache() {
  cachedLeads = null;
  lastFetchTime = 0;
  clearGlobalLeadsSnapshots();
}

export const ESSENTIAL_LEAD_COLUMNS = `
  unique_id,
  display_id,
  name,
  email,
  phone,
  technology,
  lead_status,
  created_at,
  updated_at,
  lead_generated_by,
  generated_by_name,
  assigned_to,
  team_lead_id,
  lead_source,
  lead_category,
  agreement_status,
  university,
  linkedin_url,
  concern,
  assignment_type,
  marketing_start,
  marketing_started_at,
  next_followup_date,
  dnr_followup_done,
  time_for_call,
  timezone,
  lead_type,
  visa_status
`;

/**
 * Fetches a single paginated slice (default 50 rows) for Global View so every
 * dashboard renders immediately even right after a hard refresh.
 */
export async function fetchGlobalLeadsPage(params: GlobalLeadsPageParams = {}): Promise<GlobalLeadsPageResult> {
  const {
    page = 1,
    pageSize = 50,
    search = '',
    dateFrom = '',
    dateTo = '',
    month = 'all',
    useBDBusinessBoundary = false,
    assignedTo = 'all',
    teamLeadId = 'all',
    generatedBy = 'all',
    statusFilter = 'all',
    requireAssigned = false,
    cacheScope,
    selectColumns = ESSENTIAL_LEAD_COLUMNS,
  } = params;

  const trimmedSearch = search.trim();
  const isUnfiltered =
    !trimmedSearch &&
    !dateFrom &&
    !dateTo &&
    month === 'all' &&
    assignedTo === 'all' &&
    teamLeadId === 'all' &&
    generatedBy === 'all' &&
    statusFilter === 'all';

  // Fast RPC path when search query is active
  if (trimmedSearch && isUnfiltered === false) {
    try {
      const { data: rpcData, error: rpcError } = await (supabase.rpc as any)('search_leads', {
        search_term: trimmedSearch,
        role_user_id: null,
        user_role: 'GLOBAL',
      });
      if (!rpcError && Array.isArray(rpcData)) {
        let filtered = rpcData;
        if (requireAssigned) filtered = filtered.filter((l: any) => !!l.assigned_to);
        if (assignedTo !== 'all') filtered = filtered.filter((l: any) => l.assigned_to === assignedTo);
        if (teamLeadId !== 'all') filtered = filtered.filter((l: any) => l.team_lead_id === teamLeadId);
        if (generatedBy !== 'all') filtered = filtered.filter((l: any) => l.lead_generated_by === generatedBy);
        if (statusFilter !== 'all') filtered = filtered.filter((l: any) => l.lead_status === statusFilter);
        const startIdx = (page - 1) * pageSize;
        return {
          leads: filtered.slice(startIdx, startIdx + pageSize),
          totalCount: filtered.length,
        };
      }
    } catch {
      // Fall through to standard indexed ilike query
    }
  }

  let query = supabase
    .from('leads')
    .select(selectColumns, { count: isUnfiltered ? 'estimated' : 'exact' });

  if (requireAssigned) {
    query = query.not('assigned_to', 'is', null);
  }
  if (assignedTo !== 'all') {
    query = query.eq('assigned_to', assignedTo);
  }
  if (teamLeadId !== 'all') {
    query = query.eq('team_lead_id', teamLeadId);
  }
  if (generatedBy !== 'all') {
    query = query.eq('lead_generated_by', generatedBy);
  }
  if (statusFilter !== 'all') {
    query = query.eq('lead_status', statusFilter as any);
  }

  if (month !== 'all') {
    const year = getISTYearAndMonth(new Date()).year;
    const monthNum = parseInt(month, 10);
    if (!isNaN(monthNum)) {
      const startTime = useBDBusinessBoundary ? '04:30:00+05:30' : '00:00:00+05:30';
      const startDate = `${year}-${String(monthNum).padStart(2, '0')}-01T${startTime}`;
      const lastDay = new Date(year, monthNum, 0).getDate();
      const endDate = useBDBusinessBoundary
        ? `${getNextDayString(`${year}-${String(monthNum).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`)}T04:30:00+05:30`
        : `${year}-${String(monthNum).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59+05:30`;
      query = query.gte('created_at', startDate).lte('created_at', endDate);
    }
  }

  if (dateFrom) {
    query = query.gte('created_at', `${dateFrom}T${useBDBusinessBoundary ? '04:30:00+05:30' : '00:00:00+05:30'}`);
  }
  if (dateTo) {
    query = query.lte(
      'created_at',
      useBDBusinessBoundary ? `${getNextDayString(dateTo)}T04:30:00+05:30` : `${dateTo}T23:59:59+05:30`
    );
  }

  if (trimmedSearch) {
    const digitsOnly = trimmedSearch.replace(/\D/g, '');
    const cleanStr = trimmedSearch.replace(/\s+/g, '');
    const orConditions = [
      `email.ilike.%${trimmedSearch}%`,
      `name.ilike.%${trimmedSearch}%`,
      `display_id.ilike.%${cleanStr}%`,
    ];
    if (digitsOnly.length >= 4) {
      orConditions.push(`phone.ilike.%${digitsOnly}%`);
    }
    query = query.or(orConditions.join(','));
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .order('unique_id', { ascending: false })
    .range(from, to);

  if (error) throw error;

  const result: GlobalLeadsPageResult = {
    leads: data || [],
    totalCount: count ?? (data?.length || 0),
  };

  if (isUnfiltered && page === 1 && cacheScope) {
    saveGlobalLeadsSnapshot(cacheScope, result.leads, result.totalCount);
  }

  return result;
}

/**
 * Fetches leads from the database using parallel initial chunking and bounded concurrency
 * (~3-4x faster than sequential chunking while staying gentle on DB connection limits).
 */
export async function fetchAllLeads(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && cachedLeads && (now - lastFetchTime < CACHE_TTL)) {
    return cachedLeads;
  }

  if (pendingPromise) {
    return pendingPromise;
  }

  pendingPromise = (async () => {
    const STEP = 1000;
    const CONCURRENCY = 4;
    try {
      // 1. Fetch estimated count AND the newest 1,000 rows simultaneously
      const [countRes, firstChunkRes] = await Promise.all([
        supabase.from('leads').select('unique_id', { count: 'estimated', head: true }),
        supabase
          .from('leads')
          .select(ESSENTIAL_LEAD_COLUMNS)
          .order('created_at', { ascending: false })
          .order('unique_id', { ascending: false })
          .range(0, STEP - 1),
      ]);

      if (firstChunkRes.error) {
        console.warn('fetchAllLeads chunk [0-999] failed:', firstChunkRes.error);
        return cachedLeads || [];
      }

      const firstChunk = firstChunkRes.data || [];
      const total =
        !countRes.error && typeof countRes.count === 'number' && countRes.count > 0
          ? countRes.count
          : 9000;

      // Seed warm Page 1 snapshot immediately so subsequent reloads are 0ms
      if (firstChunk.length > 0) {
        saveGlobalLeadsSnapshot('all', firstChunk.slice(0, 50), Math.max(total, firstChunk.length));
      }

      if (firstChunk.length < STEP) {
        cachedLeads = firstChunk;
        lastFetchTime = Date.now();
        return firstChunk;
      }

      // 2. Build remaining range offsets and fetch in bounded concurrent batches
      const offsets: number[] = [];
      for (let from = STEP; from < total; from += STEP) {
        offsets.push(from);
      }

      const allLeads: any[] = [...firstChunk];
      const seen = new Set<string>(firstChunk.map((l: any) => l.unique_id));
      let reachedEnd = false;

      for (let i = 0; i < offsets.length && !reachedEnd; i += CONCURRENCY) {
        const batch = offsets.slice(i, i + CONCURRENCY);
        const batchResults = await Promise.all(
          batch.map(from =>
            supabase
              .from('leads')
              .select(ESSENTIAL_LEAD_COLUMNS)
              .order('created_at', { ascending: false })
              .order('unique_id', { ascending: false })
              .range(from, from + STEP - 1)
          )
        );

        for (const res of batchResults) {
          if (res.error) {
            console.warn('fetchAllLeads batch chunk failed:', res.error);
            continue;
          }
          const rows = res.data || [];
          for (const row of rows) {
            if (!seen.has(row.unique_id)) {
              seen.add(row.unique_id);
              allLeads.push(row);
            }
          }
          if (rows.length < STEP) {
            reachedEnd = true;
          }
        }
      }

      // 3. Catch any tail rows if estimated count was slightly below actual count
      if (!reachedEnd) {
        for (let from = Math.max(STEP, offsets.length * STEP + STEP); ; from += STEP) {
          const { data, error } = await supabase
            .from('leads')
            .select(ESSENTIAL_LEAD_COLUMNS)
            .order('created_at', { ascending: false })
            .order('unique_id', { ascending: false })
            .range(from, from + STEP - 1);
          if (error || !data || data.length === 0) break;
          for (const row of data) {
            if (!seen.has(row.unique_id)) {
              seen.add(row.unique_id);
              allLeads.push(row);
            }
          }
          if (data.length < STEP) break;
        }
      }

      if (allLeads.length > 0) {
        cachedLeads = allLeads;
        lastFetchTime = Date.now();
        return allLeads;
      }

      return cachedLeads || [];
    } catch (err) {
      console.error('fetchAllLeads exception:', err);
      return cachedLeads || [];
    } finally {
      pendingPromise = null;
    }
  })();

  return pendingPromise;
}

/**
 * Normalizes a lead source string to standard casing and corrects common typos.
 */
export function normalizeSource(source: string | null | undefined): string {
  if (!source) return 'Not Specified';
  const clean = source.trim().toLowerCase();
  
  // LinkedIn typos & variants
  if (
    clean.includes('link') ||
    clean.includes('linl') ||
    clean.includes('lnk') ||
    clean.startsWith('lik') ||
    clean.startsWith('lki') ||
    clean.startsWith('lin') ||
    clean.includes('linkedin')
  ) {
    return 'LinkedIn';
  }


  // Gmail variants
  if (clean.includes('gmail') || clean.includes('google')) {
    return 'Gmail';
  }

  // WhatsApp variants
  if (clean.includes('whatsapp') || clean.includes('whats app') || clean.includes('whats-app')) {
    return 'WhatsApp';
  }

  // OPT Nation variants
  if (clean.includes('opt') || clean.includes('optnation') || clean.includes('opt nation')) {
    return 'OPT Nation';
  }

  // Default formatting: Capitalize first letter of each word
  return source
    .trim()
    .split(/\s+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

