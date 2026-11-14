import { useEffect, useState } from 'react'
import { Alert, Button, Card, Field, TextAreaField } from '@/components/ui'
import { normalizeSiret, siretError, type BusinessInfo } from '@/domain/invoice'
import { errorMessage } from '@/lib/errors'
import { useBusinessInfo, useUpdateBusinessInfo } from '@/features/invoices/useInvoices'

const EMPTY: BusinessInfo = { business_name: '', legal_name: '', address: '', siret: '', phone: '', footer: '' }

/** Mon entreprise : mentions imprimées sur les factures (nom, adresse, SIRET obligatoires). */
export function BusinessSettings() {
  const info = useBusinessInfo()
  const save = useUpdateBusinessInfo()
  const [form, setForm] = useState<BusinessInfo>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof BusinessInfo, string>>>({})
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (info.data) setForm(info.data)
  }, [info.data])

  const set = (key: keyof BusinessInfo) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }))
    setSaved(false)
  }

  function submit() {
    const next: typeof errors = {}
    if (!(form.business_name + form.legal_name).trim()) next.business_name = 'Nom commercial ou raison sociale obligatoire.'
    if (!form.address.trim()) next.address = 'Adresse obligatoire sur une facture.'
    const siret = siretError(form.siret)
    if (siret) next.siret = siret
    setErrors(next)
    if (Object.keys(next).length > 0) return
    save.mutate(
      {
        business_name: form.business_name.trim(),
        legal_name: form.legal_name.trim(),
        address: form.address.trim(),
        siret: normalizeSiret(form.siret),
        phone: form.phone.trim(),
        footer: form.footer.trim(),
      },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Mon entreprise</h2>
        <p className="text-sm text-muted">Imprimé en haut de chaque facture. Une facture déjà faite garde les informations du jour où elle a été créée.</p>
      </div>
      {info.isError && <Alert tone="danger">{errorMessage(info.error)}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom commercial" placeholder="O'81" value={form.business_name} error={errors.business_name} onChange={(e) => set('business_name')(e.target.value)} />
        <Field label="Nom ou raison sociale (entrepreneur)" placeholder="Prénom Nom EI" value={form.legal_name} onChange={(e) => set('legal_name')(e.target.value)} />
        <TextAreaField label="Adresse" value={form.address} error={errors.address} onChange={(e) => set('address')(e.target.value)} />
        <div className="space-y-3">
          <Field label="SIRET" inputMode="numeric" value={form.siret} error={errors.siret} onChange={(e) => set('siret')(e.target.value)} />
          <Field label="Téléphone (facultatif)" type="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} />
        </div>
        <Field label="Message en bas du ticket (facultatif)" value={form.footer} onChange={(e) => set('footer')(e.target.value)} />
      </div>
      {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      {saved && <Alert tone="success">Informations enregistrées.</Alert>}
      <Button variant="secondary" disabled={save.isPending || !info.data} onClick={submit}>
        Enregistrer
      </Button>
    </Card>
  )
}
