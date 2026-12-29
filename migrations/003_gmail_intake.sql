-- Allow held work to sit unassigned until a person takes it.
alter table week_items
  alter column owner drop not null;

do $$
declare
  conname text;
begin
  for conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    where t.relname = 'week_items'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%owner%'
  loop
    execute format('alter table week_items drop constraint %I', conname);
  end loop;
end $$;

alter table week_items
  add constraint week_items_owner_allowed
  check (owner is null or owner in ('a', 'b'));

create table mail_messages (
  id bigint generated always as identity primary key,
  gmail_message_id text not null unique,
  gmail_thread_id text,
  received_at timestamptz,
  subject text not null default '',
  from_header text not null default '',
  original_from text not null default '',
  body_text text not null default '',
  created_at timestamptz not null default now()
);

create table quote_jobs (
  id bigint generated always as identity primary key,
  job_key text not null unique,
  title text not null,
  comparison_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quote_jobs_title_not_blank check (length(trim(title)) > 0)
);

create table quotes (
  id bigint generated always as identity primary key,
  quote_job_id bigint not null references quote_jobs (id),
  mail_message_id bigint not null unique references mail_messages (id),
  vendor text not null default '',
  quote_number text,
  quoted_on date,
  valid_until date,
  total_cents integer,
  gst_inclusive boolean,
  timing text,
  options_json jsonb not null default '[]'::jsonb,
  gaps text not null default '',
  created_at timestamptz not null default now()
);

create index quotes_quote_job_id_idx on quotes (quote_job_id);

create table intake_proposals (
  id bigint generated always as identity primary key,
  mail_message_id bigint not null unique references mail_messages (id),
  quote_job_id bigint references quote_jobs (id),
  title text not null,
  category text not null,
  relevant_date date,
  proposed_owner text,
  status text not null default 'pending',
  week_item_id bigint references week_items (id),
  gmail_link text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint intake_proposals_title_not_blank check (length(trim(title)) > 0),
  constraint intake_proposals_category_allowed check (
    category in (
      'School',
      'Family',
      'Parties',
      'Presents',
      'Renewals',
      'Research',
      'Quotes',
      'Flights',
      'Needs review'
    )
  ),
  constraint intake_proposals_owner_allowed check (
    proposed_owner is null or proposed_owner in ('a', 'b')
  ),
  constraint intake_proposals_status_allowed check (
    status in ('pending', 'confirmed', 'dismissed')
  )
);

create index intake_proposals_status_idx on intake_proposals (status);

create table intake_sync (
  id smallint primary key default 1 check (id = 1),
  last_synced_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

insert into intake_sync (id) values (1);
