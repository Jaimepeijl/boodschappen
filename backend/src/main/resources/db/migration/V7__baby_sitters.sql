-- People outside the household who may use the baby and nothing else.
-- The primary key allows one baby per babysitter.
create table baby_sitter (
  user_id uuid primary key references app_user,
  baby_id uuid not null references baby
);
create index on baby_sitter (baby_id);

alter table link_token add baby_id uuid references baby;
alter table link_token drop constraint link_token_purpose_check;
alter table link_token add constraint link_token_purpose_check
  check (purpose in ('EERSTE_ACCOUNT', 'HUISHOUDEN', 'LIJST', 'WACHTWOORD', 'BABY'));
