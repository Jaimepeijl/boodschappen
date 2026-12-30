create table store (
  id uuid primary key,
  household_id uuid not null references household,
  name text not null,
  category_order text[] not null default '{}',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index store_name on store (household_id, lower(name)) where deleted_at is null;

-- Exceptions to household_product_setting, only for grocery lists.
create table store_product_setting (
  store_id uuid not null references store,
  name_key text not null,
  category text,
  icon text,
  primary key (store_id, name_key)
);

-- Exceptions to household_category.
create table store_category (
  store_id uuid not null references store,
  id text not null,
  name text not null,
  icon text,
  primary key (store_id, id)
);

create table shopping_trip (
  id uuid primary key,
  household_id uuid not null references household,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  answered_at timestamptz
);
create index on shopping_trip (household_id, started_at);

-- Only companions someone entered; who checked something off follows from the purchases.
create table trip_participant (
  trip_id uuid not null references shopping_trip on delete cascade,
  user_id uuid not null references app_user,
  primary key (trip_id, user_id)
);

alter table purchase
  add household_id uuid references household,
  add store_id uuid references store,
  add store_name text,
  add trip_id uuid references shopping_trip on delete set null,
  add no_trip boolean not null default false;
update purchase p set household_id = l.household_id from shopping_list l where l.id = p.list_id;
create index on purchase (household_id, bought_at);
create index on purchase (trip_id);
