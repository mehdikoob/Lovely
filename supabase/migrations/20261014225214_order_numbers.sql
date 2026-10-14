-- =============================================================================
-- Numéro de commande mensuel : MM + compteur sur 4 chiffres (#100001 = 1re commande d'octobre)
-- =============================================================================
-- Attribué une seule fois par la base à la création de la commande (mois de la journée de
-- service), jamais renuméroté ni réutilisé (une commande supprimée laisse un trou).
-- Le compteur repart à 0001 chaque mois (clé = premier jour du mois, donc aussi par année).
-- Les saisies par lot n'ont pas de numéro. Au-delà de 9 999 commandes, le compteur s'allonge.

create table private.order_counters (
  month      date primary key,
  last_value integer not null check (last_value >= 0)
);

alter table public.orders
  add column number_month date,
  add column number_seq   integer check (number_seq > 0),
  add column order_number text,
  add constraint orders_number_unique unique (number_month, number_seq),
  add constraint orders_number_complete check ((number_month is null) = (number_seq is null) and (number_seq is null) = (order_number is null));

create function private.format_order_number(p_month date, p_seq integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_month, 'MM') || case when p_seq < 10000 then lpad(p_seq::text, 4, '0') else p_seq::text end
$$;

create function private.assign_order_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date;
  v_seq   integer;
begin
  -- Renvoi d'une commande existante (save_order = insert … on conflict) : le numéro reste celui d'origine.
  if new.entry_mode <> 'order' or exists (select 1 from public.orders where id = new.id) then
    return new;
  end if;

  select date_trunc('month', service_date)::date into v_month from public.sales_days where id = new.sales_day_id;
  insert into private.order_counters (month, last_value) values (v_month, 1)
  on conflict (month) do update set last_value = private.order_counters.last_value + 1
  returning last_value into v_seq;

  new.number_month := v_month;
  new.number_seq   := v_seq;
  new.order_number := private.format_order_number(v_month, v_seq);
  return new;
end;
$$;

create trigger orders_assign_number before insert on public.orders
  for each row execute function private.assign_order_number();

-- Numérotation des commandes déjà saisies (aucune n'avait de numéro enregistré) :
-- par mois, dans l'ordre de la journée puis de la saisie.
with numbered as (
  select o.id,
         date_trunc('month', d.service_date)::date as month,
         row_number() over (partition by date_trunc('month', d.service_date) order by d.service_date, o.created_at, o.id) as seq
  from public.orders o
  join public.sales_days d on d.id = o.sales_day_id
  where o.entry_mode = 'order'
)
update public.orders o
set number_month = n.month, number_seq = n.seq, order_number = private.format_order_number(n.month, n.seq::integer)
from numbered n
where o.id = n.id;

insert into private.order_counters (month, last_value)
select number_month, max(number_seq) from public.orders where number_month is not null group by number_month;

-- Le numéro attribué ne change jamais.
create function private.keep_order_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.number_month := old.number_month;
  new.number_seq   := old.number_seq;
  new.order_number := old.order_number;
  return new;
end;
$$;

create trigger orders_keep_number before update on public.orders
  for each row execute function private.keep_order_number();
