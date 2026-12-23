// FR-17..19: services and their price per kg.
// - A price change only affects NEW orders (orders keep a copy of the price they were booked at).
// - Services are never deleted, because past orders refer to them; switch them off instead.
// - FR-11: customers see an approved shop only when it has at least one active service.

import { useState, type FormEvent } from 'react'
import { errorMessage, serverFieldErrors, type FieldErrors } from '../../../api/formErrors'
import { useSaveService, useServices, useSetServiceActive } from '../../../api/queries'
import type { Service } from '../../../api/types'
import { cx } from '../../../components/cx'
import { Alert, Badge, Button, Card, PageHeader, Spinner, Switch, TextArea, TextField } from '../../../components/ui'
import { formatMoney, trimDecimal } from '../../../lib/format'
import { decimalProblem } from '../../../lib/validation'

/** null = closed, 'new' = adding, a Service = editing it */
type Editing = null | 'new' | Service

export function ServicesPage() {
  const { data: services, isPending, error } = useServices()
  const [editing, setEditing] = useState<Editing>(null)
  const toggle = useSetServiceActive()

  const header = (
    <PageHeader
      title="Services & prices"
      description="What you offer and the price per kilogram. Each order uses one service."
      // Only once the list is loaded: the form opens below it, so a click while loading would seem to do nothing.
      actions={!isPending && editing === null && <Button onClick={() => setEditing('new')}>Add service</Button>}
    />
  )
  if (isPending) return <>{header}<Spinner /></>
  if (error) return <>{header}<Alert tone="danger">{errorMessage(error)}</Alert></>

  const activeCount = services.filter((s) => s.is_active).length

  return (
    <>
      {header}
      <div className="space-y-6">
        {activeCount === 0 && (
          <Alert tone="warning" title="No active service">
            Customers can’t see or book your shop until at least one service is active.
          </Alert>
        )}
        {toggle.isError && <Alert tone="danger">{errorMessage(toggle.error)}</Alert>}

        {editing !== null && (
          <ServiceForm
            key={editing === 'new' ? 'new' : editing.id}
            service={editing === 'new' ? null : editing}
            onDone={() => setEditing(null)}
          />
        )}

        {services.length > 0 ? (
          <Card scroll>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
                  <th className="pb-2 font-medium">Service</th>
                  <th className="pb-2 font-medium">Price per kg</th>
                  <th className="pb-2 font-medium">Active</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {services.map((service) => (
                  <tr key={service.id} className={cx('border-t border-slate-100', !service.is_active && 'text-slate-400')}>
                    <td className="py-3 pr-4">
                      <p className={cx('font-medium', service.is_active ? 'text-slate-900' : 'text-slate-500')}>
                        {service.name} {!service.is_active && <Badge>Off</Badge>}
                      </p>
                      {service.description && <p className="mt-0.5 text-xs text-slate-500">{service.description}</p>}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">{formatMoney(service.price_per_kg)}</td>
                    <td className="py-3 pr-4">
                      <Switch
                        label={`${service.name} active`}
                        checked={service.is_active}
                        disabled={toggle.isPending}
                        onChange={(isActive) => toggle.mutate({ id: service.id, isActive })}
                      />
                    </td>
                    <td className="py-3 text-right">
                      <Button variant="ghost" onClick={() => setEditing(service)} aria-label={`Edit ${service.name}`}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : (
          editing === null && (
            <Card>
              <p className="text-sm text-slate-600">
                No services yet. Add your first one, e.g. “Normal washing” at $1.00 per kg.
              </p>
            </Card>
          )
        )}
        <p className="text-xs text-slate-500">
          Price changes apply to new orders only. Services can’t be deleted because past orders use them; switch a
          service off to stop offering it.
        </p>
      </div>
    </>
  )
}

function ServiceForm({ service, onDone }: { service: Service | null; onDone: () => void }) {
  const [name, setName] = useState(service?.name ?? '')
  const [description, setDescription] = useState(service?.description ?? '')
  const [price, setPrice] = useState(service ? trimDecimal(service.price_per_kg) : '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const save = useSaveService()

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found: FieldErrors = {}
    if (name.trim().length < 2) found.name = 'Enter a name of at least 2 characters.'
    const priceProblem = decimalProblem(price, { min: 0, max: 100, minExclusive: true, unit: 'USD' })
    if (priceProblem) found.price_per_kg = priceProblem
    setErrors(found)
    if (Object.keys(found).length > 0) return

    save.mutate(
      { id: service?.id ?? null, data: { name: name.trim(), description: description.trim() || null, price_per_kg: price.trim() } },
      {
        onSuccess: onDone,
        onError: (err) => setErrors(serverFieldErrors(err, { SERVICE_NAME_TAKEN: 'name' })),
      },
    )
  }

  const showGeneralError = save.isError && Object.keys(errors).length === 0

  return (
    <Card title={service ? `Edit “${service.name}”` : 'New service'}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {showGeneralError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField id="service-name" label="Name" className="sm:col-span-2" placeholder="Washing + ironing"
            value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
          <TextField id="service-price" label="Price per kg (USD)" inputMode="decimal" placeholder="1.50"
            value={price} onChange={(e) => setPrice(e.target.value)} error={errors.price_per_kg} />
        </div>
        <TextArea id="service-description" label="Description (optional)" maxLength={1000}
          value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} />
        {service && <p className="text-xs text-slate-500">A new price applies to orders booked from now on.</p>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onDone} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : service ? 'Save service' : 'Add service'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
