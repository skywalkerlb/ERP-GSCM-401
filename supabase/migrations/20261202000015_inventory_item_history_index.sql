-- Tenant RLS and item selection narrow the ledger before forward or backward ID scans.
create index inventory_transactions_business_item_id_idx
  on public.inventory_transactions (business_id, item_id, id);
