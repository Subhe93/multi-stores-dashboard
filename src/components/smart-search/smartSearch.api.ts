import { api } from '@/lib/api';

// Client of the smart_search app owner routes (index status and rebuild).
// Both answer the same shape; read it with normalizeIndexStatus.
export const smartSearchApi = {
  status: (token: string) => api<unknown>('/smart-search/my/status', { token }),
  rebuild: (token: string) => api<unknown>('/smart-search/my/rebuild', { method: 'POST', token }),
};
