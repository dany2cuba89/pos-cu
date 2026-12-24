-- Add super_admin role for the S360T internal team.
-- Keep enum creation isolated: PostgreSQL cannot use a new enum value
-- in the same transaction that adds it.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
