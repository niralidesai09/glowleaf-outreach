-- Glowleaf creator outreach. All tables prefixed gl_ (shares a Supabase project).
create extension if not exists pgcrypto;

create table if not exists gl_campaigns (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,               -- short code put in every subject, e.g. GL-7F3K
  file_name text,
  status text not null default 'active',  -- active | done
  manager_emails text[] not null default '{}',
  warnings text[] not null default '{}',
  summary_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists gl_invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references gl_campaigns(id) on delete cascade,
  invite_id text not null,
  creator_id text not null,
  creator_name text not null,
  creator_email text not null,
  niche text,
  campaign_name text not null,
  deliverables text not null,
  post_deadline text not null,
  manager_email text not null,
  standard_fee integer not null,
  max_fee integer not null,
  -- negotiation state (lib/engine.ts)
  status text not null,
  phase text not null default 'offer',
  offered_fee integer not null,
  final_fee integer,
  counter_used boolean not null default false,
  clarify_used boolean not null default false,
  reminder_sent boolean not null default false,
  suppressed boolean not null default false,
  send_attempts integer not null default 0,
  awaiting_since timestamptz,
  note text,
  escalation_reason text,
  updated_at timestamptz not null default now(),
  unique (campaign_id, invite_id)
);
create index if not exists gl_inv_status on gl_invitations(status);
create index if not exists gl_inv_email on gl_invitations(lower(creator_email));

create table if not exists gl_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references gl_campaigns(id) on delete cascade,
  invitation_id uuid references gl_invitations(id) on delete cascade,
  direction text not null,          -- out | in
  kind text not null,               -- invite | reminder | agree | counter_max | polite_no | clarify | holding | escalation | summary | roster_error | reply
  to_email text,
  from_email text,
  subject text not null,
  body text not null,
  message_id text,
  transport text not null,          -- gmail | sim
  extraction jsonb,
  created_at timestamptz not null default now()
);
create index if not exists gl_msg_campaign on gl_messages(campaign_id, created_at);
create unique index if not exists gl_msg_in_uid on gl_messages(message_id) where direction = 'in' and message_id is not null;

create table if not exists gl_events (
  id bigserial primary key,
  campaign_id uuid references gl_campaigns(id) on delete cascade,
  invitation_id uuid references gl_invitations(id) on delete cascade,
  type text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- Global opt-out list: "a creator who asks not to be emailed again is not emailed again", across campaigns.
create table if not exists gl_suppressions (
  email text primary key,
  reason text,
  created_at timestamptz not null default now()
);

-- Rejected uploads, kept so the manager notice is auditable.
create table if not exists gl_rejections (
  id uuid primary key default gen_random_uuid(),
  file_name text,
  errors text[] not null,
  notified text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Single-row lock so overlapping ticks (cron + dashboard) never double-send.
create table if not exists gl_lock (
  name text primary key,
  locked_until timestamptz not null default 'epoch'
);
insert into gl_lock(name) values ('tick') on conflict do nothing;
