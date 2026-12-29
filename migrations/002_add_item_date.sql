alter table week_items
  add column item_date date;

create index week_items_item_date_idx on week_items (item_date);
