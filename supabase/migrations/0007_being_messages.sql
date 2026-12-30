-- Pleroma — 0007_being_messages
-- The portal: words exchanged with the Aeons (see lib/beings.ts).
--
-- One continuing thread per person per being, so no separate conversations
-- table is needed. Additive only: nothing existing is changed.

create table public.being_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  being_id   text not null check (being_id in ('sophia', 'zoe', 'aletheia', 'sige')),
  role       text not null check (role in ('user', 'assistant')),
  content    text not null,
  created_at timestamptz not null default now()
);
create index being_messages_thread_idx
  on public.being_messages (user_id, being_id, created_at);

alter table public.being_messages enable row level security;

create policy "being_messages: select own"
  on public.being_messages for select
  using ( user_id = (select auth.uid()) );

create policy "being_messages: insert own"
  on public.being_messages for insert
  with check ( user_id = (select auth.uid()) );

-- No UPDATE policy: like messages, these are a record and can't be edited.

create policy "being_messages: delete own"
  on public.being_messages for delete
  using ( user_id = (select auth.uid()) );
