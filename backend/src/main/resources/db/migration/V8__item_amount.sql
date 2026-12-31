-- How many of an item, beside the free text: two packs of "500 kg". A purchase keeps the number of that moment.
alter table list_item add amount int not null default 1 check (amount between 1 and 999);
alter table purchase add amount int not null default 1 check (amount between 1 and 999);
