create table baby (
  id uuid primary key,
  household_id uuid not null unique references household,
  name text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Made on the phone, which also chooses the ID.
create table baby_entry (
  id uuid primary key,
  baby_id uuid not null references baby,
  type text not null check (type in ('VOEDING', 'LUIER', 'SLAAP', 'NOTITIE')),
  detail text,
  amount_ml integer check (amount_ml between 1 and 500),
  note text,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_by uuid not null references app_user,
  deleted_at timestamptz,
  check (case type
    when 'VOEDING' then detail is not null and detail in ('LINKS', 'RECHTS', 'FLES')
    when 'LUIER' then detail is not null and detail in ('NAT', 'VIES', 'ALLEBEI')
    else detail is null end),
  check (type <> 'NOTITIE' or note is not null),
  check (amount_ml is null or (type = 'VOEDING' and detail = 'FLES')),
  check (ended_at is null or (type = 'SLAAP' and ended_at >= started_at))
);
create index on baby_entry (baby_id, started_at);
