-- Expose only the non-sensitive free-service flag to signed-in owners.
-- RLS remains enabled and owner-scoped; quote/payment fields keep their existing grants.
grant select(is_free) on public.field_service_orders to authenticated;
grant select(is_free) on public.research_orders to authenticated;