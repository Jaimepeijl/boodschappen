create table installation (
  id smallint primary key default 1 check (id = 1),
  installed_at timestamptz not null default now()
);
insert into installation default values;
