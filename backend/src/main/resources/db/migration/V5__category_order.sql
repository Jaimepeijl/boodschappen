-- The usual order on the lists of a household. A supermarket with its own order keeps that one.
create table household_category_order (
  household_id uuid not null references household,
  list_type text not null check (list_type in ('BOODSCHAPPEN', 'ALGEMEEN')),
  category_order text[] not null,
  primary key (household_id, list_type)
);
