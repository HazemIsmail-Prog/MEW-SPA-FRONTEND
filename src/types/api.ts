export interface User {
  id: number
  name: string
  username: string
  email: string | null
  project_ids: number[]
  party_id: number | null
  party_ids?: number[]
  parties?: { id: number; name: string }[]
  permissions?: string[]
  permission_ids?: number[]
  impersonator?: { id: number; name: string } | null
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface Option {
  id: number
  name: string
  username?: string
}

export interface CorrespondenceOption extends Option {
  title?: string
  type?: 'incoming' | 'outgoing'
  ref_no?: string | null
  party_ref_no?: string | null
  party_ref_date?: string | null
  ref_date?: string | null
  party_name?: string | null
  project_names?: string[]
  children_count?: number
  created_at?: string | null
  breadcrumb?: string | null
  content_snippet?: string | null
  score?: number
  reasons?: string[]
}

export interface Project {
  id: number
  name: string
  created_by: number | null
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface Party {
  id: number
  name: string
  created_by: number | null
  is_active: boolean
  letters?: Record<string, any> | null
  created_at?: string
  updated_at?: string
}

export interface Tag {
  id: number
  name: string
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface StepItem {
  id: number
  document_id: number
  user_id: number
  action: string
  date: string | null
  order: number
  is_completed: boolean
  created_at?: string
  updated_at?: string
}

export interface AttachmentItem {
  id: number
  correspondence_id: number
  user_id: number | null
  description: string
  original_name: string
  extension: string | null
  mime_type: string | null
  size_bytes: number | null
  status: 'uploading' | 'processing' | 'ready' | 'failed'
  upload_progress: number
  failure_reason: string | null
  created_at?: string
  updated_at?: string
}

export interface CorrespondenceSummaryRef {
  id: number
  title: string
  ref_no: string | null
  type: 'incoming' | 'outgoing'
  ref_date: string | null
  parent_ids?: number[]
  projects?: { id: number; name: string }[]
  from_id?: number | null
  to_id?: number | null
  party_ref_no?: string | null
  party_ref_date?: string | null
  followers?: { id: number; name: string }[]
  alertable?: boolean
  incomplete_attachments_count?: number
  completed_steps_count?: number
  pending_steps_count?: number
  steps_progress?: { completed: number; pending: number; total: number }
  uncompleted_steps?: StepItem[]
  sender?: { id: number; name: string } | null
  receiver?: { id: number; name: string } | null
}

export interface CorrespondenceChildRef {
  id: number
  title: string
  ref_no: string | null
  type: 'incoming' | 'outgoing'
  ref_date: string | null
  parent_ids: number[]
  projects: { id: number; name: string }[]
  from_id: number | null
  to_id: number | null
  party_ref_no: string | null
  party_ref_date: string | null
  followers: { id: number; name: string }[]
  alertable?: boolean
  incomplete_attachments_count?: number
  completed_steps_count?: number
  pending_steps_count?: number
  steps_progress?: { completed: number; pending: number; total: number }
  uncompleted_steps?: StepItem[]
  sender?: { id: number; name: string } | null
  receiver?: { id: number; name: string } | null
}

export interface CorrespondenceCardData {
  title: string
  type: 'incoming' | 'outgoing'
  partyName: string | null
  partyId: number | null
  projectNames: string[]
  refNo: string | null
  refDate: string | null
  partyRefNo: string | null
  partyRefDate: string | null
  followerNames: string[]
  alertable: boolean
  incompleteAttachmentsCount?: number
  pendingSteps: { id: number; action: string }[]
  stepsProgress?: { completed: number; pending: number; total: number }
}

export interface CorrespondenceItem {
  id: number
  project_ids: number[]
  from_id: number | null
  to_id: number | null
  creator?: { id: number; name: string } | null
  sender?: { id: number; name: string } | null
  receiver?: { id: number; name: string } | null
  type: 'incoming' | 'outgoing'
  alert_after: number
  alertable: boolean
  subject: string
  title: string
  ref_no: string | null
  party_ref_no: string | null
  content: string | null
  notes: string | null
  ref_date: string | null
  party_ref_date: string | null
  follow_ids: number[]
  tag_ids: number[]
  parent_ids: number[]
  parents?: CorrespondenceSummaryRef[]
  ancestor_ids?: number[]
  children?: CorrespondenceChildRef[]
  children_count?: number
  attachments_count?: number
  incomplete_attachments_count?: number
  completed_steps_count?: number
  pending_steps_count?: number
  steps_total_count?: number
  steps_progress?: { completed: number; pending: number; total: number }
  uncompleted_steps?: StepItem[]
  can_delete: boolean
  can_update: boolean
  created_at?: string
  updated_at?: string
}

export interface Letter {
  id: number
  user_id: number
  subject: string
  sender: string
  prefix: string
  suffix?: string
  receiver: string
  attention_prefix?: string | null
  attention_to?: string
  attention_suffix?: string | null
  creator?: string | null
  body: string
  official: boolean
  internal: boolean
  code: boolean
  has_attachments: boolean
  preferred_pages: number | null
  address: string | null
  copyTo: string
  prev_letter_id?: number | null
  next_letter_id?: number | null
  created_at?: string
  updated_at?: string
}

export interface Meeting {
  id: number
  title: string
  date: string
  formatted_date?: string
  start_time: string | null
  formatted_start_time?: string | null
  end_time: string | null
  formatted_end_time?: string | null
  location: string | null
  attendees: string | null
  notes: string | null
  agenda: string | null
  project_ids: number[]
  created_at?: string
  updated_at?: string
}

export interface Vacation {
  id: number
  user_id: number
  start_date: string
  formatted_start_date?: string
  end_date: string
  formatted_end_date?: string
  reason: string | null
  type: string
  is_current: boolean
  is_future: boolean
  is_past: boolean
  can_delete: boolean
  can_update: boolean
  created_at?: string
  updated_at?: string
}

export interface InfoItem {
  id: number
  project_id: number
  key: string
  value: string
  index: number
  created_at?: string
  updated_at?: string
}

export interface ActionItem {
  id: number
  project_id: number
  created_by: number
  creator?: User
  date: string
  authority: string | null
  description: string | null
  notes: string | null
  is_milestone: boolean
  can_delete: boolean
  can_edit: boolean
  created_at?: string
  updated_at?: string
}

export interface Snippet {
  id: number
  user_id: number
  content: string
  is_global: boolean
  created_at?: string
  updated_at?: string
}


export interface Paginated<T> {
  data: T[]
  links?: Record<string, string | null>
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
    from: number | null
    to: number | null
  }
}

export interface Single<T> {
  data: T
}
