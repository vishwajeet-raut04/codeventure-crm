
-- =========================================================
-- CODEVENTURE CRM - DATABASE SCHEMA
-- Backend: Supabase PostgreSQL
-- Roles: admin, intern
-- =========================================================

create extension if not exists pgcrypto;

-- 1. PROFILES
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null default '',
    login_id text unique,
    role text not null default 'intern'
        check (role in ('admin', 'intern')),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 2. INTERN DETAILS
create table if not exists public.intern_details (
    id uuid primary key references public.profiles(id) on delete cascade,
    phone text,
    address text,
    course text,
    joining_date date,
    duration_months integer not null default 3
        check (duration_months between 1 and 36),
    status text not null default 'active'
        check (status in ('active', 'inactive', 'completed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 3. TASKS
create table if not exists public.tasks (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text,
    category text,
    difficulty text not null default 'medium'
        check (difficulty in ('easy', 'medium', 'hard')),
    deadline timestamptz,
    total_marks integer not null default 10
        check (total_marks > 0),
    created_by uuid references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 4. TASK ASSIGNMENTS
create table if not exists public.task_assignments (
    id uuid primary key default gen_random_uuid(),
    task_id uuid not null references public.tasks(id) on delete cascade,
    intern_id uuid not null references public.profiles(id) on delete cascade,
    status text not null default 'assigned'
        check (status in ('assigned', 'submitted', 'approved', 'rejected')),
    assigned_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (task_id, intern_id)
);

-- 5. TASK SUBMISSIONS
create table if not exists public.task_submissions (
    id uuid primary key default gen_random_uuid(),
    assignment_id uuid not null unique
        references public.task_assignments(id) on delete cascade,
    intern_id uuid not null references public.profiles(id) on delete cascade,
    file_path text,
    github_url text,
    submission_text text,
    status text not null default 'submitted'
        check (status in ('submitted', 'approved', 'rejected')),
    marks integer,
    feedback text,
    reviewed_by uuid references public.profiles(id),
    submitted_at timestamptz not null default now(),
    reviewed_at timestamptz,
    constraint valid_submission_content check (
        nullif(trim(coalesce(file_path, '')), '') is not null
        or nullif(trim(coalesce(github_url, '')), '') is not null
        or nullif(trim(coalesce(submission_text, '')), '') is not null
    ),
    constraint valid_github_url check (
        github_url is null or github_url ~* '^https?://'
    ),
    constraint valid_marks check (marks is null or marks >= 0)
);

-- 6. ATTENDANCE
create table if not exists public.attendance (
    id uuid primary key default gen_random_uuid(),
    intern_id uuid not null references public.profiles(id) on delete cascade,
    attendance_date date not null default current_date,
    status text not null
        check (status in ('present', 'absent', 'leave')),
    remarks text,
    marked_by uuid references public.profiles(id),
    created_at timestamptz not null default now(),
    unique (intern_id, attendance_date)
);

-- 7. PAYMENTS
create table if not exists public.payments (
    id uuid primary key default gen_random_uuid(),
    intern_id uuid not null references public.profiles(id) on delete cascade,
    fee_type text not null default 'internship_fee'
        check (fee_type in ('internship_fee', 'registration_fee', 'other')),
    amount numeric(10,2) not null check (amount >= 0),
    payment_date date,
    transaction_reference text,
    screenshot_path text,
    status text not null default 'pending'
        check (status in ('pending', 'verified', 'rejected')),
    remarks text,
    verified_by uuid references public.profiles(id),
    verified_at timestamptz,
    created_at timestamptz not null default now()
);

-- 8. CERTIFICATES
create table if not exists public.certificates (
    id uuid primary key default gen_random_uuid(),
    intern_id uuid not null references public.profiles(id) on delete cascade,
    certificate_number text not null unique,
    program text not null,
    issue_date date not null default current_date,
    file_path text,
    status text not null default 'issued'
        check (status in ('issued', 'revoked')),
    remarks text,
    issued_by uuid references public.profiles(id),
    created_at timestamptz not null default now()
);

-- 9. NOTIFICATIONS
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    recipient_id uuid references public.profiles(id) on delete cascade,
    title text not null,
    message text not null,
    notification_type text not null default 'general'
        check (notification_type in ('announcement', 'task', 'payment', 'general')),
    is_read boolean not null default false,
    created_by uuid references public.profiles(id),
    created_at timestamptz not null default now()
);
-- recipient_id NULL can represent an announcement for all users.
-- Admin should create individual recipient rows when targeting users.

-- 10. ACTIVITY LOGS
create table if not exists public.activity_logs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references public.profiles(id) on delete set null,
    action text not null,
    module text,
    description text,
    created_at timestamptz not null default now()
);

-- 11. COMPANY SETTINGS
create table if not exists public.company_settings (
    id integer primary key default 1 check (id = 1),
    company_name text not null default 'CodeVenture',
    contact_email text,
    contact_phone text,
    address text,
    updated_by uuid references public.profiles(id),
    updated_at timestamptz not null default now()
);

insert into public.company_settings (id, company_name)
values (1, 'CodeVenture')
on conflict (id) do nothing;

-- =========================================================
-- INDEXES
-- =========================================================

create index if not exists idx_profiles_role
    on public.profiles(role);

create index if not exists idx_profiles_login_id
    on public.profiles(login_id);

create index if not exists idx_intern_details_status
    on public.intern_details(status);

create index if not exists idx_tasks_deadline
    on public.tasks(deadline);

create index if not exists idx_task_assignments_intern
    on public.task_assignments(intern_id);

create index if not exists idx_task_assignments_task
    on public.task_assignments(task_id);

create index if not exists idx_submissions_intern
    on public.task_submissions(intern_id);

create index if not exists idx_attendance_intern_date
    on public.attendance(intern_id, attendance_date);

create index if not exists idx_payments_intern
    on public.payments(intern_id);

create index if not exists idx_certificates_intern
    on public.certificates(intern_id);

create index if not exists idx_notifications_recipient
    on public.notifications(recipient_id, created_at desc);

create index if not exists idx_activity_logs_user
    on public.activity_logs(user_id, created_at desc);

-- =========================================================
-- HELPER FUNCTION: CHECK ADMIN
-- =========================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'admin'
          and p.is_active = true
    );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- =========================================================
-- AUTO CREATE PROFILE WHEN AUTH USER IS CREATED
-- New accounts default to intern. Never trust browser role.
-- =========================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, full_name, login_id, role)
    values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        nullif(lower(trim(new.raw_user_meta_data ->> 'login_id')), ''),
        'intern'
    )
    on conflict (id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- =========================================================
-- UPDATED_AT TRIGGER
-- =========================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute procedure public.set_updated_at();

drop trigger if exists intern_details_updated_at on public.intern_details;
create trigger intern_details_updated_at before update on public.intern_details
for each row execute procedure public.set_updated_at();

drop trigger if exists tasks_updated_at on public.tasks;
create trigger tasks_updated_at before update on public.tasks
for each row execute procedure public.set_updated_at();

drop trigger if exists task_assignments_updated_at on public.task_assignments;
create trigger task_assignments_updated_at before update on public.task_assignments
for each row execute procedure public.set_updated_at();

-- =========================================================
-- ENABLE ROW LEVEL SECURITY
-- =========================================================

alter table public.profiles enable row level security;
alter table public.intern_details enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.task_submissions enable row level security;
alter table public.attendance enable row level security;
alter table public.payments enable row level security;
alter table public.certificates enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.company_settings enable row level security;

-- =========================================================
-- PROFILES POLICIES
-- Admin can read/manage profiles, but cannot change roles
-- through ordinary browser table updates.
-- =========================================================

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "profiles_admin_insert" on public.profiles;
create policy "profiles_admin_insert"
on public.profiles for insert to authenticated
with check ((select public.is_admin()) and role = 'intern');

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update"
on public.profiles for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()) and role = 'intern');

drop policy if exists "profiles_admin_delete" on public.profiles;
create policy "profiles_admin_delete"
on public.profiles for delete to authenticated
using ((select public.is_admin()));

-- Interns must not update their own profile through direct table access.
-- Admin role changes must be done only through trusted SQL/backend.

-- =========================================================
-- INTERN DETAILS POLICIES
-- =========================================================

drop policy if exists "intern_details_select_own_or_admin" on public.intern_details;
create policy "intern_details_select_own_or_admin"
on public.intern_details for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "intern_details_admin_all" on public.intern_details;
create policy "intern_details_admin_all"
on public.intern_details for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- =========================================================
-- TASKS POLICIES
-- =========================================================

drop policy if exists "tasks_read_authenticated" on public.tasks;
create policy "tasks_read_authenticated"
on public.tasks for select to authenticated
using (
    (select public.is_admin())
    or exists (
        select 1
        from public.task_assignments ta
        where ta.task_id = tasks.id
          and ta.intern_id = (select auth.uid())
    )
);

drop policy if exists "tasks_admin_insert" on public.tasks;
create policy "tasks_admin_insert"
on public.tasks for insert to authenticated
with check ((select public.is_admin()));

drop policy if exists "tasks_admin_update" on public.tasks;
create policy "tasks_admin_update"
on public.tasks for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "tasks_admin_delete" on public.tasks;
create policy "tasks_admin_delete"
on public.tasks for delete to authenticated
using ((select public.is_admin()));

-- =========================================================
-- TASK ASSIGNMENTS POLICIES
-- =========================================================

drop policy if exists "assignments_select_own_or_admin" on public.task_assignments;
create policy "assignments_select_own_or_admin"
on public.task_assignments for select to authenticated
using (intern_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "assignments_admin_all" on public.task_assignments;
create policy "assignments_admin_all"
on public.task_assignments for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- =========================================================
-- TASK SUBMISSIONS POLICIES
-- Intern can read own submissions and submit their own work.
-- Intern cannot change marks, feedback, reviewer or review status.
-- Admin can review and manage submissions.
-- =========================================================

drop policy if exists "submissions_select_own_or_admin" on public.task_submissions;
create policy "submissions_select_own_or_admin"
on public.task_submissions for select to authenticated
using (intern_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "submissions_intern_insert" on public.task_submissions;
create policy "submissions_intern_insert"
on public.task_submissions for insert to authenticated
with check (
    intern_id = (select auth.uid())
    and status = 'submitted'
    and marks is null
    and feedback is null
    and reviewed_by is null
    and reviewed_at is null
    and exists (
        select 1 from public.task_assignments ta
        where ta.id = assignment_id
          and ta.intern_id = (select auth.uid())
    )
);

drop policy if exists "submissions_admin_update" on public.task_submissions;
create policy "submissions_admin_update"
on public.task_submissions for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "submissions_admin_delete" on public.task_submissions;
create policy "submissions_admin_delete"
on public.task_submissions for delete to authenticated
using ((select public.is_admin()));

-- =========================================================
-- ATTENDANCE POLICIES
-- =========================================================

drop policy if exists "attendance_select_own_or_admin" on public.attendance;
create policy "attendance_select_own_or_admin"
on public.attendance for select to authenticated
using (intern_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "attendance_admin_all" on public.attendance;
create policy "attendance_admin_all"
on public.attendance for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- =========================================================
-- PAYMENTS POLICIES
-- =========================================================

drop policy if exists "payments_select_own_or_admin" on public.payments;
create policy "payments_select_own_or_admin"
on public.payments for select to authenticated
using (intern_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "payments_intern_insert_pending" on public.payments;
create policy "payments_intern_insert_pending"
on public.payments for insert to authenticated
with check (
    intern_id = (select auth.uid())
    and status = 'pending'
    and verified_by is null
    and verified_at is null
);

drop policy if exists "payments_admin_update" on public.payments;
create policy "payments_admin_update"
on public.payments for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "payments_admin_delete" on public.payments;
create policy "payments_admin_delete"
on public.payments for delete to authenticated
using ((select public.is_admin()));

-- =========================================================
-- CERTIFICATES POLICIES
-- =========================================================

drop policy if exists "certificates_select_own_or_admin" on public.certificates;
create policy "certificates_select_own_or_admin"
on public.certificates for select to authenticated
using (intern_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "certificates_admin_all" on public.certificates;
create policy "certificates_admin_all"
on public.certificates for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- =========================================================
-- NOTIFICATIONS POLICIES
-- =========================================================

drop policy if exists "notifications_select_recipient_or_admin" on public.notifications;
create policy "notifications_select_recipient_or_admin"
on public.notifications for select to authenticated
using (
    recipient_id = (select auth.uid())
    or recipient_id is null
    or (select public.is_admin())
);

drop policy if exists "notifications_update_own_read" on public.notifications;
create policy "notifications_update_own_read"
on public.notifications for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

drop policy if exists "notifications_admin_insert" on public.notifications;
create policy "notifications_admin_insert"
on public.notifications for insert to authenticated
with check ((select public.is_admin()));

drop policy if exists "notifications_admin_delete" on public.notifications;
create policy "notifications_admin_delete"
on public.notifications for delete to authenticated
using ((select public.is_admin()));

-- =========================================================
-- ACTIVITY LOG POLICIES
-- =========================================================

drop policy if exists "activity_logs_select_own_or_admin" on public.activity_logs;
create policy "activity_logs_select_own_or_admin"
on public.activity_logs for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "activity_logs_insert_own_or_admin" on public.activity_logs;
create policy "activity_logs_insert_own_or_admin"
on public.activity_logs for insert to authenticated
with check (user_id = (select auth.uid()) or (select public.is_admin()));

-- No direct update/delete access to activity logs.

-- =========================================================
-- COMPANY SETTINGS POLICIES
-- =========================================================

drop policy if exists "company_settings_read_authenticated" on public.company_settings;
create policy "company_settings_read_authenticated"
on public.company_settings for select to authenticated
using (true);

drop policy if exists "company_settings_admin_update" on public.company_settings;
create policy "company_settings_admin_update"
on public.company_settings for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- =========================================================
-- STORAGE BUCKETS - PRIVATE
-- =========================================================

insert into storage.buckets (id, name, public, file_size_limit)
values
    ('payment-screenshots', 'payment-screenshots', false, 5242880),
    ('task-submissions', 'task-submissions', false, 10485760),
    ('certificates', 'certificates', false, 10485760)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit;

-- PAYMENT SCREENSHOTS: intern uploads inside their own UID folder.
drop policy if exists "payment_files_read_own_or_admin" on storage.objects;
create policy "payment_files_read_own_or_admin"
on storage.objects for select to authenticated
using (
    bucket_id = 'payment-screenshots'
    and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select public.is_admin())
    )
);

drop policy if exists "payment_files_insert_own" on storage.objects;
create policy "payment_files_insert_own"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'payment-screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "payment_files_admin_update" on storage.objects;
create policy "payment_files_admin_update"
on storage.objects for update to authenticated
using (bucket_id = 'payment-screenshots' and (select public.is_admin()))
with check (bucket_id = 'payment-screenshots' and (select public.is_admin()));

drop policy if exists "payment_files_admin_delete" on storage.objects;
create policy "payment_files_admin_delete"
on storage.objects for delete to authenticated
using (bucket_id = 'payment-screenshots' and (select public.is_admin()));

-- TASK SUBMISSIONS: intern uploads inside their own UID folder.
drop policy if exists "task_files_read_own_or_admin" on storage.objects;
create policy "task_files_read_own_or_admin"
on storage.objects for select to authenticated
using (
    bucket_id = 'task-submissions'
    and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select public.is_admin())
    )
);

drop policy if exists "task_files_insert_own" on storage.objects;
create policy "task_files_insert_own"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'task-submissions'
    and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "task_files_admin_update" on storage.objects;
create policy "task_files_admin_update"
on storage.objects for update to authenticated
using (bucket_id = 'task-submissions' and (select public.is_admin()))
with check (bucket_id = 'task-submissions' and (select public.is_admin()));

drop policy if exists "task_files_admin_delete" on storage.objects;
create policy "task_files_admin_delete"
on storage.objects for delete to authenticated
using (bucket_id = 'task-submissions' and (select public.is_admin()));

-- CERTIFICATES: only Admin uploads; owner/Admin can read.
drop policy if exists "certificate_files_read_own_or_admin" on storage.objects;
create policy "certificate_files_read_own_or_admin"
on storage.objects for select to authenticated
using (
    bucket_id = 'certificates'
    and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select public.is_admin())
    )
);

drop policy if exists "certificate_files_admin_insert" on storage.objects;
create policy "certificate_files_admin_insert"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'certificates'
    and (select public.is_admin())
);

drop policy if exists "certificate_files_admin_update" on storage.objects;
create policy "certificate_files_admin_update"
on storage.objects for update to authenticated
using (bucket_id = 'certificates' and (select public.is_admin()))
with check (bucket_id = 'certificates' and (select public.is_admin()));

drop policy if exists "certificate_files_admin_delete" on storage.objects;
create policy "certificate_files_admin_delete"
on storage.objects for delete to authenticated
using (bucket_id = 'certificates' and (select public.is_admin()));

-- =========================================================
-- END OF CODEVENTURE CRM SCHEMA
-- =========================================================
