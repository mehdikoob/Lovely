-- =============================================================================
-- Factures (format ticket de restaurant) établies depuis une commande, et avoirs
-- =============================================================================
-- Une facture est un instantané figé : vendeur, client, lignes, paiements et total sont copiés
-- à l'émission. Numérotation continue par année, sans trou (F-2026-0001 ; avoirs A-2026-0001).
-- Une facture ne se modifie ni ne se supprime : on l'annule par un avoir.

-- Identité de l'entreprise (mentions obligatoires sur les factures) -----------------------------
alter table public.settings
  add column business_name    text not null default '',
  add column legal_name       text not null default '',
  add column business_address text not null default '',
  add column siret            text not null default '',
  add column business_phone   text not null default '',
  add column invoice_footer   text not null default 'Merci de votre visite !';

-- Factures --------------------------------------------------------------------------------------
create type public.invoice_kind as enum ('invoice', 'credit_note');

create table public.invoices (
  id               uuid primary key default gen_random_uuid(),
  kind             public.invoice_kind not null default 'invoice',
  number           text not null unique,
  year             integer not null,
  seq              integer not null,
  issued_at        timestamptz not null default now(),
  sale_date        date not null,
  order_id         uuid references public.orders (id) on delete set null,
  order_number     text,
  credit_of        uuid references public.invoices (id),
  customer_name    text not null,
  customer_address text not null default '',
  seller           jsonb not null,
  lines            jsonb not null,
  payments         jsonb not null default '[]'::jsonb,
  total_cents      integer not null,
  vat_mention      text,
  created_by       uuid,
  constraint invoices_seq_unique unique (kind, year, seq),
  constraint invoices_credit_link check ((kind = 'credit_note') = (credit_of is not null))
);
create index invoices_order_idx on public.invoices (order_id);
create unique index invoices_one_credit_note on public.invoices (credit_of) where credit_of is not null;

alter table public.invoices enable row level security;
create policy "invoices_select_admin" on public.invoices
  for select to authenticated using ((select private.is_admin()));
revoke all on public.invoices from anon;
revoke insert, update, delete on public.invoices from authenticated;

-- Immuable : seule la disparition de la commande d'origine (suppression) peut effacer le lien.
create function private.guard_invoices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Une facture ne se supprime pas : faire un avoir';
  end if;
  if (to_jsonb(new) - 'order_id') is distinct from (to_jsonb(old) - 'order_id') or new.order_id is not null then
    raise exception 'Une facture ne se modifie pas : faire un avoir puis une nouvelle facture';
  end if;
  return new;
end;
$$;
create trigger invoices_immutable before update or delete on public.invoices
  for each row execute function private.guard_invoices();

-- Compteurs par type et par année (verrou de ligne : numéros sans trou ni doublon).
create table private.invoice_counters (
  kind       public.invoice_kind not null,
  year       integer not null,
  last_value integer not null default 0,
  primary key (kind, year)
);

create function private.next_invoice_number(p_kind public.invoice_kind, p_year integer, out seq integer, out number text)
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.invoice_counters (kind, year, last_value) values (p_kind, p_year, 1)
  on conflict (kind, year) do update set last_value = private.invoice_counters.last_value + 1
  returning last_value into seq;
  number := (case p_kind when 'invoice' then 'F' else 'A' end) || '-' || p_year || '-' || lpad(seq::text, 4, '0');
end;
$$;

revoke execute on function private.guard_invoices(), private.next_invoice_number(public.invoice_kind, integer)
  from public, anon, authenticated;

-- RPC : facture d'une commande ---------------------------------------------------------------
create function public.create_invoice(p_order_id uuid, p_customer_name text, p_customer_address text default '')
returns public.invoices
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_settings public.settings;
  v_order    public.orders;
  v_date     date;
  v_lines    jsonb;
  v_payments jsonb;
  v_total    integer;
  v_existing text;
  v_year     integer := extract(year from (now() at time zone 'Europe/Paris'))::integer;
  v_num      record;
  v_name     text := btrim(coalesce(p_customer_name, ''));
  v_address  text := btrim(coalesce(p_customer_address, ''));
  v_row      public.invoices;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant';
  end if;
  if v_name = '' then
    raise exception 'Nom du client obligatoire';
  end if;
  if length(v_name) > 120 or length(v_address) > 300 then
    raise exception 'Nom ou adresse du client trop long';
  end if;

  select * into v_settings from public.settings limit 1;
  if btrim(v_settings.legal_name || v_settings.business_name) = '' or btrim(v_settings.business_address) = ''
     or btrim(v_settings.siret) = '' then
    raise exception 'Renseigne ton entreprise (nom, adresse, SIRET) dans Paramètres avant de faire une facture';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'Commande introuvable';
  end if;
  if v_order.entry_mode <> 'order' or v_order.status = 'cancelled' then
    raise exception 'Seule une commande servie peut être facturée';
  end if;

  -- Une seule facture en cours par commande (sauf si elle a été annulée par un avoir).
  perform pg_advisory_xact_lock(hashtext('o81.invoice.' || p_order_id::text));
  select i.number into v_existing from public.invoices i
  where i.order_id = p_order_id and i.kind = 'invoice'
    and not exists (select 1 from public.invoices c where c.credit_of = i.id);
  if found then
    raise exception 'Commande déjà facturée (%)', v_existing;
  end if;

  select service_date into v_date from public.sales_days where id = v_order.sales_day_id;

  -- Lignes : chaque ligne principale suivie de ses suppléments, dans l'ordre de saisie.
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', l.product_name || coalesce(' – ' || l.variant_name, ''),
           'menu', l.is_menu,
           'quantity', l.quantity,
           'type', l.line_type,
           'child', l.parent_line_id is not null,
           'total_cents', l.total_ttc_cents)
         order by coalesce(p.created_at, l.created_at), coalesce(p.id, l.id), l.parent_line_id nulls first, l.created_at), '[]'::jsonb),
         coalesce(sum(l.total_ttc_cents), 0)
    into v_lines, v_total
  from public.order_lines l
  left join public.order_lines p on p.id = l.parent_line_id
  where l.order_id = p_order_id;

  if v_total <= 0 then
    raise exception 'Commande vide : rien à facturer';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('method', m.name, 'amount_cents', pay.amount_cents) order by pay.created_at), '[]'::jsonb)
    into v_payments
  from public.payments pay
  join public.payment_methods m on m.id = pay.payment_method_id
  where pay.order_id = p_order_id;

  select * into v_num from private.next_invoice_number('invoice', v_year);

  insert into public.invoices (kind, number, year, seq, sale_date, order_id, order_number, customer_name, customer_address,
                               seller, lines, payments, total_cents, vat_mention, created_by)
  values ('invoice', v_num.number, v_year, v_num.seq, v_date, p_order_id, v_order.order_number, v_name, v_address,
          jsonb_build_object('business_name', v_settings.business_name, 'legal_name', v_settings.legal_name,
                             'address', v_settings.business_address, 'siret', v_settings.siret,
                             'phone', v_settings.business_phone, 'footer', v_settings.invoice_footer),
          v_lines, v_payments, v_total,
          case when v_settings.vat_regime = 'franchise' then 'TVA non applicable, art. 293 B du CGI' end,
          auth.uid())
  returning * into v_row;
  return v_row;
end;
$$;

-- RPC : avoir (annulation totale d'une facture) ------------------------------------------------
create function public.create_credit_note(p_invoice_id uuid)
returns public.invoices
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_inv  public.invoices;
  v_year integer := extract(year from (now() at time zone 'Europe/Paris'))::integer;
  v_num  record;
  v_row  public.invoices;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant';
  end if;
  perform pg_advisory_xact_lock(hashtext('o81.credit.' || p_invoice_id::text));
  select * into v_inv from public.invoices where id = p_invoice_id;
  if not found or v_inv.kind <> 'invoice' then
    raise exception 'Facture introuvable';
  end if;
  if exists (select 1 from public.invoices where credit_of = p_invoice_id) then
    raise exception 'Facture % déjà annulée par un avoir', v_inv.number;
  end if;

  select * into v_num from private.next_invoice_number('credit_note', v_year);

  insert into public.invoices (kind, number, year, seq, sale_date, order_id, order_number, credit_of, customer_name,
                               customer_address, seller, lines, payments, total_cents, vat_mention, created_by)
  values ('credit_note', v_num.number, v_year, v_num.seq, v_inv.sale_date, v_inv.order_id, v_inv.order_number, v_inv.id,
          v_inv.customer_name, v_inv.customer_address, v_inv.seller,
          (select coalesce(jsonb_agg(e.l || jsonb_build_object('total_cents', -(e.l ->> 'total_cents')::integer) order by e.n), '[]'::jsonb)
             from jsonb_array_elements(v_inv.lines) with ordinality as e(l, n)),
          '[]'::jsonb, -v_inv.total_cents, v_inv.vat_mention, auth.uid())
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.create_invoice(uuid, text, text), public.create_credit_note(uuid) from public, anon;
grant execute on function public.create_invoice(uuid, text, text), public.create_credit_note(uuid) to authenticated;
