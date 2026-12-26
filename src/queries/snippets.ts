import { useQuery } from '@tanstack/vue-query'
import { api } from '@/lib/api'
import type { Snippet } from '@/types/api'

/** All of the current user's snippets (for the double-Shift picker). */
export function useAllSnippets() {
  return useQuery({
    queryKey: ['snippets', 'all'],
    queryFn: async () => {
      const { data } = await api.get<{ data: Snippet[] }>('/api/v1/snippets', {
        params: { per_page: 100 },
      })
      return data.data
    },
  })
}
