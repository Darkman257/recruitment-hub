-- LOCAL TEST ONLY. Reproduce the pre-existing RLS-enabled state of the Recruitment HUB base tables.
-- The connected Omega Supabase database already has RLS enabled on these base tables.
alter table public.recruitment_job_positions enable row level security;
alter table public.recruitment_candidates enable row level security;
alter table public.recruitment_profiles enable row level security;
alter table public.recruitment_documents enable row level security;
alter table public.recruitment_onboarding_queue enable row level security;
alter table public.recruitment_call_logs enable row level security;
alter table public.recruitment_interviews enable row level security;
alter table public.recruitment_status_history enable row level security;
alter table public.recruitment_agent_settings enable row level security;
alter table public.recruitment_agent_logs enable row level security;
