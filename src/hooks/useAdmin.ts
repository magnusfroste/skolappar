import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi, ApiError, getAdminKey } from '@/lib/api';
import type { App, Category, CurriculumPoint } from './useApps';
import type { Idea } from './useIdeas';
import type { Resource } from './useResources';

export type AppStatus = 'approved' | 'rejected' | 'featured' | 'pending' | 'delisted' | 'needs_work';

export type MailKind = 'confirm' | 'published';

/** Outcome of the last confirmation / published mail to the submitter. */
export interface MailState {
  status: 'sent' | 'failed' | 'not_configured';
  reason: string | null;
  at: string;
}

export interface AdminApp extends App {
  long_description?: string | null;
  source_url?: string | null;
  delist_reason: string | null;
  updated_at: string;
  submitter_email: string | null;
  submitter_note: string | null;
  email_confirmed: boolean;
  published_notified_at: string | null;
  /** The last time the app became listed, and who did it (null: before this was kept, or not known). */
  approved_at?: string | null;
  approved_by?: string | null;
  /** The terms version the submitter accepted (null: submitted before acceptance was asked for). */
  terms_version?: string | null;
  terms_accepted_at?: string | null;
  source?: string | null;
  /** The address the app was submitted with (its own address, before a skolappar.org name). */
  origin_url?: string | null;
  /** The points of Lgr22 the catalogue links the app to. */
  curriculum?: CurriculumPoint[];
  mail?: { confirm: MailState | null; published: MailState | null };
}

export interface AdminIdea extends Idea {
  submitter_email: string | null;
  claimer_name: string | null;
  profile: { display_name: string | null; avatar_url: string | null } | null;
  claimer_profile: { display_name: string | null; avatar_url: string | null } | null;
}

/** Checks the admin key kept in sessionStorage. `error.status` 503 means ADMIN_KEY is not set on the server. */
export function useIsAdmin(keyVersion = 0) {
  // The key itself is part of the query key (memory only), so every page under
  // /admin shares the result and a new key is checked again.
  return useQuery({
    queryKey: ['is-admin', getAdminKey() ?? '', keyVersion],
    queryFn: async () => {
      if (!getAdminKey()) return false;
      try {
        await adminApi.get('/api/admin/check');
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return false;
        throw err;
      }
    },
    retry: false,
    staleTime: Infinity,
  });
}

const invalidateApps = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of ['pending-apps', 'all-apps-admin', 'apps', 'app', 'admin-app', 'top-apps-week', 'recent-apps']) {
    qc.invalidateQueries({ queryKey: [key] });
  }
};

export function usePendingApps(enabled = true) {
  return useQuery({
    queryKey: ['pending-apps'],
    queryFn: async () => {
      const apps = await adminApi.get<AdminApp[]>('/api/admin/apps?status=pending');
      return apps.sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    enabled,
  });
}

export function useAllApps(enabled = true) {
  return useQuery({
    queryKey: ['all-apps-admin'],
    queryFn: () => adminApi.get<AdminApp[]>('/api/admin/apps'),
    enabled,
  });
}

export function useAdminApp(appId: string | undefined) {
  return useQuery({
    queryKey: ['admin-app', appId],
    queryFn: () => adminApi.get<AdminApp>(`/api/admin/apps/${appId}`),
    enabled: !!appId,
  });
}

export interface AppPatch {
  title?: string;
  description?: string;
  long_description?: string | null;
  url?: string;
  image_url?: string | null;
  /** A link to the app's source code (https); null removes it. */
  source_url?: string | null;
  creator_name?: string | null;
  /** Set by an admin it counts as confirmed; null removes the address. */
  submitter_email?: string | null;
  status?: AppStatus;
  is_featured?: boolean;
  delist_reason?: string | null;
  category_ids?: string[];
}

export function useUpdateAppAdmin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ appId, patch }: { appId: string; patch: AppPatch }) =>
      adminApi.patch<{ app: AdminApp }>(`/api/admin/apps/${appId}`, { ...patch }),
    onSuccess: () => invalidateApps(queryClient),
  });
}

export function useSetAppImageFromUrl() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ appId, url }: { appId: string; url: string }) =>
      adminApi.post<{ app: AdminApp }>(`/api/admin/apps/${appId}/image`, { url }),
    onSuccess: () => invalidateApps(queryClient),
  });
}

export function useResendMail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ appId, kind }: { appId: string; kind: MailKind }) =>
      adminApi.post<{ result: { sent: boolean; reason?: string }; app: AdminApp }>(`/api/admin/apps/${appId}/resend-mail`, { kind }),
    onSuccess: () => invalidateApps(queryClient),
  });
}

export function useUpdateAppStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ appId, status, delistReason }: { appId: string; status: AppStatus; delistReason?: string }) => {
      const patch: AppPatch = { status };
      // delisted and needs_work carry a reason (the creator's agent reads the latter in /mcp)
      if ((status === 'delisted' || status === 'needs_work') && delistReason) patch.delist_reason = delistReason;
      else if (status !== 'delisted' && status !== 'needs_work') patch.delist_reason = null;
      return adminApi.patch(`/api/admin/apps/${appId}`, { ...patch });
    },
    onSuccess: () => invalidateApps(queryClient),
  });
}

export function useDeleteAppAdmin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (appId: string) => adminApi.delete(`/api/admin/apps/${appId}`),
    onSuccess: () => invalidateApps(queryClient),
  });
}

// Category management
export function useAdminCategories(enabled = true) {
  return useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => adminApi.get<Category[]>('/api/admin/categories'),
    enabled,
  });
}

type CategoryInput = {
  name?: string;
  slug?: string;
  type?: string;
  icon?: string | null;
  color?: string | null;
  description?: string | null;
  sort_order?: number;
};

const pickCategory = (c: CategoryInput) => ({
  name: c.name, slug: c.slug, type: c.type, icon: c.icon, color: c.color, description: c.description, sort_order: c.sort_order,
});

export function useCreateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (category: CategoryInput & { name: string; slug: string; type: string }) =>
      adminApi.post<Category>('/api/admin/categories', pickCategory(category)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...updates }: CategoryInput & { id: string }) =>
      adminApi.patch(`/api/admin/categories/${id}`, pickCategory(updates)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['apps'] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => adminApi.delete(`/api/admin/categories/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['apps'] });
    },
  });
}

// Resource management
type ResourceInput = {
  title?: string;
  slug?: string;
  excerpt?: string | null;
  content?: string;
  category?: string;
  icon?: string | null;
  sort_order?: number;
  is_published?: boolean;
};

const pickResource = (r: ResourceInput) => ({
  title: r.title, slug: r.slug, excerpt: r.excerpt, content: r.content, category: r.category,
  icon: r.icon, sort_order: r.sort_order, is_published: r.is_published,
});

export function useAdminResources(enabled = true) {
  return useQuery({
    queryKey: ['admin-resources'],
    queryFn: () => adminApi.get<Resource[]>('/api/admin/resources'),
    enabled,
  });
}

export function useCreateResource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (resource: ResourceInput & { title: string; slug: string; content: string; category: string }) =>
      adminApi.post<Resource>('/api/admin/resources', pickResource(resource)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
      queryClient.invalidateQueries({ queryKey: ['resources'] });
    },
  });
}

export function useUpdateResource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...updates }: ResourceInput & { id: string }) =>
      adminApi.patch(`/api/admin/resources/${id}`, pickResource(updates)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
      queryClient.invalidateQueries({ queryKey: ['resources'] });
      queryClient.invalidateQueries({ queryKey: ['resource'] });
    },
  });
}

export function useDeleteResource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => adminApi.delete(`/api/admin/resources/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-resources'] });
      queryClient.invalidateQueries({ queryKey: ['resources'] });
    },
  });
}

// Idea management for admin
export function useAdminIdeas(enabled = true) {
  return useQuery({
    queryKey: ['admin-ideas'],
    queryFn: () => adminApi.get<AdminIdea[]>('/api/admin/ideas'),
    enabled,
  });
}

export function useAdminIdeasStats(enabled = true) {
  return useQuery({
    queryKey: ['admin-ideas-stats'],
    queryFn: () => adminApi.get<{
      total: number; open: number; claimed: number; built: number;
      totalUpvotes: number; totalComments: number; conversionRate: number;
    }>('/api/admin/ideas/stats'),
    enabled,
  });
}

export function useUpdateIdeaStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ ideaId, status }: { ideaId: string; status: 'open' | 'claimed' | 'built' }) =>
      adminApi.patch(`/api/admin/ideas/${ideaId}`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-ideas'] });
      queryClient.invalidateQueries({ queryKey: ['admin-ideas-stats'] });
      queryClient.invalidateQueries({ queryKey: ['ideas'] });
      queryClient.invalidateQueries({ queryKey: ['idea'] });
    },
  });
}

export function useDeleteIdeaAdmin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ideaId: string) => adminApi.delete(`/api/admin/ideas/${ideaId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-ideas'] });
      queryClient.invalidateQueries({ queryKey: ['admin-ideas-stats'] });
      queryClient.invalidateQueries({ queryKey: ['ideas'] });
    },
  });
}

// Opening statistics
export type AnalyticsPeriod = 7 | 30 | 90;

export interface AppAnalytics {
  period_days: number;
  period_start: string;
  period_end: string;
  timezone: string;
  tracking_since: string;
  total_opens: number;
  period_opens: number;
  apps_opened: number;
  apps: { id: string; title: string; status: string; total_opens: number; period_opens: number; upvotes: number; comments: number }[];
  daily: { date: string; opens: number }[];
}

export function useAppAnalytics(days: AnalyticsPeriod) {
  return useQuery({
    queryKey: ['admin-app-analytics', days],
    queryFn: () => adminApi.get<AppAnalytics>(`/api/admin/analytics?days=${days}`),
    refetchInterval: 60_000,
  });
}

/** A change a maker proposed to a listed app, next to what is listed now (list_changes over MCP). */
export interface AppChange {
  id: string;
  title: string;
  url: string;
  status: string;
  page: string;
  listed: Record<string, string | null>;
  proposed: {
    at?: string;
    fields: Record<string, string | null>;
    category_ids?: string[];
    curriculum_ids?: string[];
    note?: string;
  };
}

export function useAdminChanges(enabled = true) {
  return useQuery({ queryKey: ['admin-changes'], queryFn: () => adminApi.get<AppChange[]>('/api/admin/changes'), enabled });
}

export function useReviewChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ appId, approve, reason }: { appId: string; approve: boolean; reason?: string }) =>
      adminApi.post(`/api/admin/apps/${appId}/change`, { approve, ...(reason ? { reason } : {}) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-changes'] });
      invalidateApps(queryClient);
    },
  });
}

// ---------- mails to makers (Utskick) ----------

export type MailingKind = 'godkand' | 'en-vecka' | 'en-manad' | 'villkor' | 'nyheter';

export interface MailingTemplate {
  id: MailingKind;
  auto: boolean;
  stoppable: boolean;
  schedule: string;
  subject: string;
  when: string;
  body: string;
  sent: number;
  last_sent_at: string | null;
}

export interface MailingsOverview {
  terms_version: string;
  followups_since: string | null;
  makers: number;
  makers_reachable: number;
  templates: MailingTemplate[];
  placeholders: Record<string, string>;
  log: { kind: MailingKind; ref: string; address: string; subject: string | null; result: string; sent_at: string; app_title: string | null }[];
}

export interface MailingInput {
  kind: MailingKind;
  ref?: string;
  app_id?: string;
  subject?: string;
  body?: string;
  andringar?: string;
  galler_fran?: string;
  dry_run?: boolean;
}

export interface MailingResult {
  kind: MailingKind;
  ref: string;
  recipients: number;
  already_sent: number;
  would_send?: number;
  sent?: number;
  of?: number;
  example?: { subject: string; text: string } | null;
}

export function useMailings(enabled = true) {
  return useQuery({ queryKey: ['admin-mailings'], queryFn: () => adminApi.get<MailingsOverview>('/api/admin/mailings'), enabled });
}

export function usePreviewMailing() {
  return useMutation({ mutationFn: (input: MailingInput) => adminApi.post<{ subject: string; text: string }>('/api/admin/mailings/preview', { ...input }) });
}

export function useSendMailing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MailingInput) => adminApi.post<MailingResult>('/api/admin/mailings/send', { ...input }),
    onSuccess: (_r, input) => { if (input.dry_run === false) queryClient.invalidateQueries({ queryKey: ['admin-mailings'] }); },
  });
}

export function useConfirmEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => adminApi.post<{ email: string; confirmed_apps: number }>('/api/admin/confirm-email', { email }),
    onSuccess: () => { invalidateApps(queryClient); queryClient.invalidateQueries({ queryKey: ['admin-mailings'] }); },
  });
}

// ---------- reports from visitors ----------

export interface AppReport {
  id: string;
  status: 'open' | 'resolved' | 'dismissed' | 'delisted';
  reason: 'inappropriate' | 'mistagged' | 'broken' | 'other';
  reason_name: string;
  message: string | null;
  email: string | null;
  created_at: string;
  handled_at: string | null;
  handled_note: string | null;
  app: { id: string; title: string; url: string; image_url: string | null; status: AppStatus };
  open_reports_for_app: number;
}

export function useReports(status: 'open' | 'handled' = 'open', enabled = true) {
  return useQuery({
    queryKey: ['admin-reports', status],
    queryFn: () => adminApi.get<{ open: number; reports: AppReport[] }>(`/api/admin/reports?status=${status}`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useHandleReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: 'delist' | 'resolved' | 'dismissed'; note?: string }) =>
      adminApi.post(`/api/admin/reports/${id}`, { action, ...(note ? { note } : {}) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-reports'] }); invalidateApps(queryClient); },
  });
}

// ---------- how agents use /mcp ----------

export interface AgentUsage {
  days: number;
  from: string;
  connections: number;
  clients: { client: string; connections: number }[];
  calls: number;
  tools: { tool: string; calls: number; errors: number; invalid: number; error_share: number; top_messages: { message: string; n: number }[] }[];
  unknown_tools: { tool: string; n: number }[];
  path: { tool: string; ok: number }[];
  note: string;
}

export function useAgentUsage(days: 7 | 30 | 90) {
  return useQuery({ queryKey: ['admin-agents', days], queryFn: () => adminApi.get<AgentUsage>(`/api/admin/agents?days=${days}`) });
}
