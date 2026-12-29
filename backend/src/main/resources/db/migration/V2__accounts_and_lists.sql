create table household (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table app_user (
  id uuid primary key,
  username text not null unique check (username = lower(username)),
  display_name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- The primary key allows one household per user.
create table household_member (
  user_id uuid primary key references app_user,
  household_id uuid not null references household,
  role text not null check (role in ('BEHEERDER', 'LID'))
);
create index on household_member (household_id);

create table shopping_list (
  id uuid primary key,
  household_id uuid not null references household,
  owner_id uuid not null references app_user,
  name text not null,
  type text not null check (type in ('BOODSCHAPPEN', 'ALGEMEEN')),
  shared_with_household boolean not null,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on shopping_list (household_id);
create index on shopping_list (owner_id);

create table list_member (
  list_id uuid not null references shopping_list,
  user_id uuid not null references app_user,
  role text not null check (role in ('BEWERKEN', 'BEKIJKEN')),
  primary key (list_id, user_id)
);
create index on list_member (user_id);

-- Only the hash is stored, so the database never holds a usable link.
create table link_token (
  id uuid primary key,
  token_hash text not null unique,
  purpose text not null check (purpose in ('EERSTE_ACCOUNT', 'HUISHOUDEN', 'LIJST', 'WACHTWOORD')),
  household_id uuid references household,
  list_id uuid references shopping_list,
  list_role text check (list_role in ('BEWERKEN', 'BEKIJKEN')),
  user_id uuid references app_user,
  created_by uuid references app_user,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);

-- round_id changes each time an item is put on the list again.
create table list_item (
  id uuid primary key,
  list_id uuid not null references shopping_list,
  name text not null,
  name_key text not null,
  quantity text,
  note text,
  status text not null check (status in ('OPEN', 'GEKOCHT')),
  round_id uuid not null,
  added_by uuid not null references app_user,
  added_at timestamptz not null,
  bought_at timestamptz,
  deleted_at timestamptz,
  revision bigint not null
);
create unique index list_item_name on list_item (list_id, name_key) where deleted_at is null;

-- Permanent record for the statistics: names are kept as they were at the time.
create table purchase (
  id uuid primary key,
  round_id uuid not null unique,
  item_id uuid not null references list_item,
  list_id uuid not null references shopping_list,
  list_name text not null,
  list_type text not null,
  product_name text not null,
  added_by uuid not null references app_user,
  bought_by uuid not null references app_user,
  bought_at timestamptz not null,
  voided_at timestamptz
);
create index on purchase (list_id, bought_at);

create table processed_operation (
  id uuid primary key,
  list_id uuid not null references shopping_list,
  user_id uuid not null references app_user,
  item_id uuid not null references list_item,
  revision bigint not null,
  created_at timestamptz not null default now()
);

-- Standard Spring Session tables.
CREATE TABLE SPRING_SESSION (
	PRIMARY_ID CHAR(36) NOT NULL,
	SESSION_ID CHAR(36) NOT NULL,
	CREATION_TIME BIGINT NOT NULL,
	LAST_ACCESS_TIME BIGINT NOT NULL,
	MAX_INACTIVE_INTERVAL INT NOT NULL,
	EXPIRY_TIME BIGINT NOT NULL,
	PRINCIPAL_NAME VARCHAR(100),
	CONSTRAINT SPRING_SESSION_PK PRIMARY KEY (PRIMARY_ID)
);

CREATE UNIQUE INDEX SPRING_SESSION_IX1 ON SPRING_SESSION (SESSION_ID);
CREATE INDEX SPRING_SESSION_IX2 ON SPRING_SESSION (EXPIRY_TIME);
CREATE INDEX SPRING_SESSION_IX3 ON SPRING_SESSION (PRINCIPAL_NAME);

CREATE TABLE SPRING_SESSION_ATTRIBUTES (
	SESSION_PRIMARY_ID CHAR(36) NOT NULL,
	ATTRIBUTE_NAME VARCHAR(200) NOT NULL,
	ATTRIBUTE_BYTES BYTEA NOT NULL,
	CONSTRAINT SPRING_SESSION_ATTRIBUTES_PK PRIMARY KEY (SESSION_PRIMARY_ID, ATTRIBUTE_NAME),
	CONSTRAINT SPRING_SESSION_ATTRIBUTES_FK FOREIGN KEY (SESSION_PRIMARY_ID) REFERENCES SPRING_SESSION(PRIMARY_ID) ON DELETE CASCADE
);
