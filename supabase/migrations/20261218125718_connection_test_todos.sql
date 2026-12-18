-- Step 8 connection verification table (can be kept or dropped after verifying)
create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  created_at timestamptz not null default now()
);

alter table public.todos enable row level security;

drop policy if exists "todos_read_all" on public.todos;
create policy "todos_read_all" on public.todos
  for select using (true);

insert into public.todos (title)
select 'Udhaar Khata connected to Supabase!'
where not exists (select 1 from public.todos);
