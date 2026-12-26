import { useQuery } from '@tanstack/vue-query'
import { api } from '@/lib/api'
import type { Option, Single } from '@/types/api'

async function fetchOptions(kind: 'projects' | 'parties' | 'tags' | 'users'): Promise<Option[]> {
  const { data } = await api.get<Single<Option[]>>(`/api/v1/options/${kind}`)
  return data.data
}

export function useProjectOptions() {
  return useQuery({ queryKey: ['options', 'projects'], queryFn: () => fetchOptions('projects') })
}

export function usePartyOptions() {
  return useQuery({ queryKey: ['options', 'parties'], queryFn: () => fetchOptions('parties') })
}

export function useTagOptions() {
  return useQuery({ queryKey: ['options', 'tags'], queryFn: () => fetchOptions('tags') })
}

export function useUserOptions() {
  return useQuery({ queryKey: ['options', 'users'], queryFn: () => fetchOptions('users') })
}

export function useMeetingLocations() {
  return useQuery({
    queryKey: ['options', 'meeting-locations'],
    queryFn: async () => {
      const { data } = await api.get<Single<string[]>>('/api/v1/meetings/locations')
      return data.data
    },
  })
}
