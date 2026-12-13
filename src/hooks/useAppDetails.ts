import { useQuery } from '@tanstack/react-query';
import { adminApi, api, ApiError } from '@/lib/api';

interface Profile {
  display_name: string | null;
  avatar_url: string | null;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  color: string | null;
  type: string;
}

export interface AppDetails {
  id: string;
  /** the readable address: /app/<slug> */
  slug?: string | null;
  title: string;
  description: string;
  long_description: string | null;
  url: string;
  image_url: string | null;
  /** A link to the app's source code (https), when its creator gave one. */
  source_url?: string | null;
  needs_internet?: string[];
  /** The corner the app asked for Kotten, Skolappar's home button (read from its HTML by the check). */
  kotten?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | null;
  upvotes_count: number;
  comments_count: number;
  clicks_count: number;
  status: string;
  created_at: string;
  user_id: string | null;
  creator_name: string | null;
  profile: Profile | null;
  categories: Category[];
  /** The last automatic check of the address found nothing that breaks the build guide. */
  guide_ok?: boolean;
  /** The points of Lgr22 the app trains. */
  curriculum?: import('./useApps').CurriculumPoint[];
}

/**
 * An app's details for its page. `preview` reads it with the admin key (/api/admin/apps/:id), so an app that is
 * not listed yet can be shown as its page will look (the admin route /admin/app/:id/sida).
 */
export function useAppDetails(appId: string | undefined, { preview = false }: { preview?: boolean } = {}) {
  return useQuery({
    queryKey: ['app', appId, preview],
    queryFn: async (): Promise<AppDetails | null> => {
      if (!appId) return null;
      const path = `${preview ? '/api/admin/apps' : '/api/apps'}/${encodeURIComponent(appId)}`;
      try {
        return preview ? await adminApi.get<AppDetails>(path) : await api.get<AppDetails>(path);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || (preview && err.status === 401))) return null;
        throw err;
      }
    },
    enabled: !!appId,
  });
}
