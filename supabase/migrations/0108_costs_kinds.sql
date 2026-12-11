-- Costs page (docs/plans/pricing/00-plan.md): notification kinds for spending warnings.
-- Added on their own, because a new enum value can't be used in the transaction that adds it.

alter type public.notification_kind add value if not exists 'cost_spike';
alter type public.notification_kind add value if not exists 'cost_x_spend';
alter type public.notification_kind add value if not exists 'cost_over_budget';
