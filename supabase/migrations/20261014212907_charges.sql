-- =============================================================================
-- Charges générales (hors achats de marchandises) : ponctuelles, mensuelles ou annuelles
-- =============================================================================
-- Une charge récurrente compte à chaque échéance (même jour du mois ou de l'année que
-- start_date), jusqu'à end_date si renseignée. Les montants vides (lignes à renseigner)
-- ne comptent pas. Calculs : src/domain/charges.ts.

create type public.charge_periodicity as enum ('once', 'monthly', 'yearly');

create table public.charges (
  id            uuid primary key default gen_random_uuid(),
  label         text not null check (length(trim(label)) between 1 and 80),
  category      text not null check (length(trim(category)) between 1 and 40),
  amount_cents  integer check (amount_cents is null or amount_cents > 0),
  periodicity   public.charge_periodicity not null default 'once',
  start_date    date not null,
  end_date      date,
  note          text check (note is null or length(note) <= 300),
  sort_order    integer not null default 0,
  created_by    uuid default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

create index charges_dates_idx on public.charges (start_date, end_date);

create trigger charges_updated_at before update on public.charges
  for each row execute function private.set_updated_at();
create trigger charges_audit after insert or update or delete on public.charges
  for each row execute function private.audit_row();

alter table public.charges enable row level security;
revoke all on public.charges from anon;

-- Le gérant peut créer, modifier et supprimer ses charges (suppression demandée explicitement ; tracée par l'audit).
create policy "admin_all" on public.charges for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Lignes de départ à renseigner (gérant, 14/10/2026) : montant vide, mensuelles par défaut.
insert into public.charges (label, category, periodicity, start_date, sort_order) values
  ('Frais bancaires 1',               'Frais bancaires', 'monthly', '2026-10-01', 10),
  ('Frais bancaires 2',               'Frais bancaires', 'monthly', '2026-10-01', 11),
  ('Frais bancaires 3',               'Frais bancaires', 'monthly', '2026-10-01', 12),
  ('Frais bancaires 4',               'Frais bancaires', 'monthly', '2026-10-01', 13),
  ('Électricité / Énergie',           'Énergie',         'monthly', '2026-10-01', 20),
  ('Loyer',                           'Local',           'monthly', '2026-10-01', 30),
  ('Téléphone',                       'Téléphone',       'monthly', '2026-10-01', 40),
  ('Assurance responsabilité civile', 'Assurances',      'monthly', '2026-10-01', 50),
  ('Assurance local',                 'Assurances',      'monthly', '2026-10-01', 51),
  ('Assurance voiture',               'Assurances',      'monthly', '2026-10-01', 52),
  ('Autre assurance',                 'Assurances',      'monthly', '2026-10-01', 53),
  ('Communication / Com',             'Communication',   'monthly', '2026-10-01', 60);
