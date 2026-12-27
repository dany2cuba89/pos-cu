-- Keep date-only expense defaults aligned with Cuba's business calendar.
-- PostgreSQL's session timezone remains UTC; do not change the database-wide timezone.
ALTER TABLE public.expenses
  ALTER COLUMN expense_date
  SET DEFAULT ((now() AT TIME ZONE 'America/Havana')::date);
