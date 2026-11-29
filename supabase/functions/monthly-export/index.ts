// Sauvegarde mensuelle des commandes : fichier Excel du mois précédent envoyé par e-mail (Brevo ou Resend).
// Appelée le 5 de chaque mois par pg_cron (en-tête x-export-secret, vérifié par la base), ou à la
// demande depuis Paramètres par un administrateur (session + double authentification).
// Secrets de la fonction : BREVO_API_KEY + BACKUP_FROM (adresse d'expéditeur validée dans Brevo),
// ou à défaut RESEND_API_KEY (+ BACKUP_FROM facultatif).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import * as XLSX from 'npm:xlsx@0.18.5'
import { buildMonthlyExport, monthLabel, monthRange, parisToday, previousMonth } from '../_shared/monthlyExport.ts'

const ALLOWED_ORIGINS = ['https://o81.vercel.app', 'http://localhost:5173']
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const formatEuros = (cents: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100).replace(/[  ]/g, ' ')

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin')
  const headers = { ...cors(origin), 'Content-Type': 'application/json' }
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  const fail = (message: string, status = 400) => reply({ error: message }, status)

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return fail('Méthode non autorisée', 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Appelant : tâche planifiée (secret) ou administrateur connecté avec double authentification.
  const cronSecret = req.headers.get('x-export-secret')
  let manual = false
  if (cronSecret) {
    const { data: ok } = await admin.rpc('export_secret_ok', { p_secret: cronSecret })
    if (ok !== true) return fail('Accès refusé', 401)
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: caller, error } = await admin.auth.getUser(token)
    if (error || !caller.user) return fail('Session invalide', 401)
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', caller.user.id).maybeSingle()
    if (!profile || profile.role !== 'admin' || !profile.active) return fail('Action réservée aux administrateurs', 403)
    const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: mfaOk } = await asCaller.rpc('mfa_satisfied')
    if (mfaOk !== true) return fail('Double authentification requise', 403)
    manual = true
  }

  let body: { month?: unknown } = {}
  try {
    body = await req.json()
  } catch {
    body = {}
  }
  const month = manual && typeof body.month === 'string' && MONTH.test(body.month) ? body.month : previousMonth(parisToday())

  try {
    const { data: settings, error: sError } = await admin.from('settings').select('backup_email, business_name').single()
    if (sError) throw sError
    const to = String(settings.backup_email ?? '').trim()
    if (!to) return fail("Aucune adresse de sauvegarde : renseigne-la dans Paramètres → Sauvegarde mensuelle")
    const brevoKey = Deno.env.get('BREVO_API_KEY')
    const resendKey = Deno.env.get('RESEND_API_KEY')
    const from = (Deno.env.get('BACKUP_FROM') ?? '').trim()
    if (!brevoKey && !resendKey) return fail("Service d'e-mail non configuré (clé Brevo manquante)", 500)
    if (brevoKey && !from) return fail("Adresse d'expéditeur manquante (secret BACKUP_FROM)", 500)

    // 2. Données du mois (montants stockés uniquement).
    const { first, last } = monthRange(month)
    const { data: days, error: dError } = await admin
      .from('sales_days')
      .select('id, service_date, status')
      .gte('service_date', first)
      .lte('service_date', last)
    if (dError) throw dError
    const dayIds = days.map((d) => d.id)

    type Row = Record<string, unknown>
    const all = async (build: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) => {
      const out: Row[] = []
      for (let start = 0; ; start += 1000) {
        const { data, error } = await build(start, start + 999)
        if (error) throw error
        out.push(...(data ?? []))
        if ((data ?? []).length < 1000) return out
      }
    }
    const orders = dayIds.length
      ? await all((a, b) =>
          admin
            .from('orders')
            .select('id, sales_day_id, entry_mode, service_mode, status, order_number, created_at, note')
            .in('sales_day_id', dayIds)
            .order('created_at')
            .range(a, b),
        )
      : []
    const lines = dayIds.length
      ? await all((a, b) =>
          admin
            .from('order_lines')
            .select('order_id, parent_line_id, line_type, product_name, variant_name, is_menu, quantity, total_ttc_cents, created_at, orders!inner(sales_day_id)')
            .in('orders.sales_day_id', dayIds)
            .order('created_at')
            .range(a, b),
        )
      : []
    const payments = dayIds.length
      ? await all((a, b) =>
          admin
            .from('payments')
            .select('sales_day_id, order_id, amount_cents, payment_methods(name)')
            .in('sales_day_id', dayIds)
            .order('created_at')
            .range(a, b),
        )
      : []

    const report = buildMonthlyExport(month, {
      days: days as never,
      orders: orders as never,
      lines: lines.map(({ orders: _o, ...l }) => l) as never,
      payments: payments.map((p) => ({
        sales_day_id: p.sales_day_id as string,
        order_id: (p.order_id as string | null) ?? null,
        amount_cents: p.amount_cents as number,
        method: ((p.payment_methods as { name?: string } | null)?.name ?? 'Autre') as string,
      })),
    })

    // 3. Classeur Excel : montants en nombres, format monétaire.
    const book = XLSX.utils.book_new()
    for (const sheet of report.sheets) {
      const ws = XLSX.utils.aoa_to_sheet(sheet.rows)
      for (let r = 1; r < sheet.rows.length; r++) {
        for (const c of sheet.moneyColumns) {
          const cell = ws[XLSX.utils.encode_cell({ r, c })]
          if (cell && cell.t === 'n') cell.z = '#,##0.00 "€"'
        }
      }
      ws['!cols'] = sheet.rows[0]!.map((h) => ({ wch: Math.max(10, String(h ?? '').length + 2) }))
      XLSX.utils.book_append_sheet(book, ws, sheet.name)
    }
    const content = XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string
    const filename = `o81-commandes-${month}.xlsx`

    // 4. Envoi.
    const label = monthLabel(month)
    const name = String(settings.business_name || "O'81")
    const html = `<p>Bonjour,</p>
<p>Voici la sauvegarde des commandes de <strong>${escapeHtml(label)}</strong> pour ${escapeHtml(name)} :</p>
<ul><li>${report.orderCount} commande(s)</li><li>Total des ventes : <strong>${escapeHtml(formatEuros(report.totalCents))}</strong></li></ul>
<p>Le fichier Excel joint contient le détail : commandes, produits vendus et journées.</p>
<p style="color:#656969;font-size:12px">Envoi automatique le 5 de chaque mois. Garde cet e-mail : il sert de copie de secours de tes données.</p>`
    const subject = `${name} — sauvegarde des commandes de ${label}`
    const res = brevoKey
      ? await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            sender: { name, email: from },
            to: [{ email: to }],
            subject,
            htmlContent: html,
            attachment: [{ name: filename, content }],
          }),
        })
      : await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: from || "O'81 <onboarding@resend.dev>",
            to: [to],
            subject,
            html,
            attachments: [{ filename, content }],
          }),
        })
    if (!res.ok) {
      const detail = await res.text()
      const service = brevoKey ? 'Brevo' : 'Resend'
      console.error(service, res.status, detail)
      return fail(`Envoi de l'e-mail refusé par ${service} (${res.status}) : vérifie la clé et l'adresse d'expéditeur`, 502)
    }
    return reply({ ok: true, month, orders: report.orderCount, total_cents: report.totalCents, sent_to: to })
  } catch (e) {
    console.error(String((e as { message?: unknown })?.message ?? e))
    return fail('Erreur serveur pendant la sauvegarde, réessaie dans un instant', 500)
  }
})
