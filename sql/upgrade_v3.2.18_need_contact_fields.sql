-- v3.2.18: тривалість, виконавець і контактна особа у формі потреби підприємства.
-- Виконайти один раз у Supabase SQL Editor (безпечно повторювати). Права/RLS не змінюються.
alter table public.nl_needs add column if not exists implementation_duration text;
alter table public.nl_needs add column if not exists executor text;
alter table public.nl_needs add column if not exists contact_person text;
