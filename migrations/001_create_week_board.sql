create table household (
  id smallint primary key default 1 check (id = 1),
  person_a_name text not null default 'Dave',
  person_b_name text not null default '',
  updated_at timestamptz not null default now(),
  constraint household_person_a_name_not_blank check (length(trim(person_a_name)) > 0)
);

insert into household (id, person_a_name, person_b_name)
values (1, 'Dave', '');

create table week_items (
  id bigint generated always as identity primary key,
  week_start date not null,
  title text not null,
  owner text not null check (owner in ('a', 'b')),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint week_items_title_not_blank check (length(trim(title)) > 0)
);

create index week_items_week_start_idx on week_items (week_start);
