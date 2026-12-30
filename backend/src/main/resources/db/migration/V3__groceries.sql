alter table list_item
  add section text not null default 'NU' check (section in ('NU', 'OOIT')),
  add category text,
  add icon text;
alter table purchase add category_name text;

-- What the household chose for a product, on all its lists of one kind.
create table household_product_setting (
  household_id uuid not null references household,
  list_type text not null check (list_type in ('BOODSCHAPPEN', 'ALGEMEEN')),
  name_key text not null,
  category text,
  icon text,
  primary key (household_id, list_type, name_key)
);

-- A changed built-in category (id such as 'zuivel-eieren') or one of their own (id is a UUID).
create table household_category (
  household_id uuid not null references household,
  id text not null,
  list_type text not null check (list_type in ('BOODSCHAPPEN', 'ALGEMEEN')),
  name text not null,
  icon text,
  created_at timestamptz not null default now(),
  primary key (household_id, id)
);
