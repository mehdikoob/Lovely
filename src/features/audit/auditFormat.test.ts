import { describe, expect, it } from 'vitest'
import { describeAuditEntry } from './auditFormat'

describe('describeAuditEntry', () => {
  it('décrit une modification de prix', () => {
    const d = describeAuditEntry({
      action: 'update',
      table_name: 'products',
      row_id: 'p1',
      before: { id: 'p1', name: 'Crispy', price_cents: 650, updated_at: 'a' },
      after: { id: 'p1', name: 'Crispy', price_cents: 700, updated_at: 'b' },
      reason: null,
    })
    expect(d).toEqual({ action: 'Modification', subject: 'Produit · Crispy', changes: ['Prix : 6,50 € → 7,00 €'] })
  })

  it('décrit la validation d\'une journée et ignore les champs techniques', () => {
    const d = describeAuditEntry({
      action: 'update',
      table_name: 'sales_days',
      row_id: 'd1',
      before: { service_date: '2026-10-13', status: 'draft', cash_counted_cents: null, validated_at: null },
      after: { service_date: '2026-10-13', status: 'validated', cash_counted_cents: 12000, validated_at: 'x' },
      reason: null,
    })
    expect(d.subject).toBe('Journée · 13/10/2026')
    expect(d.changes).toEqual(['Statut : brouillon → validée', 'Espèces comptées : — → 120,00 €'])
  })

  it('décrit une réouverture avec son motif et un verrouillage de mois', () => {
    expect(
      describeAuditEntry({ action: 'reopen_day', table_name: 'sales_days', row_id: 'd1', before: null, after: null, reason: 'Oubli' }),
    ).toEqual({ action: 'Réouverture de journée', subject: 'Journée', changes: ['Motif : Oubli'] })
    expect(
      describeAuditEntry({ action: 'lock_month', table_name: 'sales_days', row_id: '2026-09', before: null, after: null, reason: '12 journée(s) verrouillée(s)' })
        .subject,
    ).toBe('Journée · 2026-09')
  })

  it('décrit la création d\'un ajustement', () => {
    const d = describeAuditEntry({
      action: 'insert',
      table_name: 'adjustments',
      row_id: 'a1',
      before: null,
      after: { amount_cents: -250, reason: 'Erreur de saisie' },
      reason: null,
    })
    expect(d).toEqual({ action: 'Création', subject: 'Ajustement · « Erreur de saisie »', changes: ['Montant : -2,50 €'] })
  })

  it('formate les commissions en pourcentage et les booléens', () => {
    const d = describeAuditEntry({
      action: 'update',
      table_name: 'platforms',
      row_id: 'x',
      before: { name: 'Uber Eats', commission_bp: 0, active: true },
      after: { name: 'Uber Eats', commission_bp: 3000, active: false },
      reason: null,
    })
    expect(d.changes).toEqual(['Commission : 0 % → 30 %', 'Actif : oui → non'])
  })
})
