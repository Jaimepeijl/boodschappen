select format('%s accounts, %s lijsten, %s producten, %s aankopen, laatste aankoop %s',
  (select count(*) from app_user),
  (select count(*) from shopping_list where deleted_at is null),
  (select count(*) from list_item),
  (select count(*) from purchase where voided_at is null),
  coalesce((select to_char(max(bought_at) at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI')
    from purchase where voided_at is null), 'geen'));
