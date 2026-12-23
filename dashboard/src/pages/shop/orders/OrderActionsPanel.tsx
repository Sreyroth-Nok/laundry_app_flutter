// "What to do now" for one order: only the actions its status allows (orderStatus.ts).
// Each action is its own small form; each answers with the updated order, which replaces the cached
// one, so the panel moves on to the next step by itself.

import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { ordersApi } from '../../../api/endpoints'
import { errorMessage } from '../../../api/formErrors'
import { isConflict, useOrderAction, useOrderConflict } from '../../../api/orderQueries'
import type { Order, OrderStatus } from '../../../api/types'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Alert, Button, Card, TextArea, TextField } from '../../../components/ui'
import { formatMoney } from '../../../lib/format'
import { addDays, cambodiaIso, cambodiaToday, minutesBetween, splitIso } from '../../../lib/time'
import { decimalProblem } from '../../../lib/validation'
import { nextStepText, shopActionsFor } from './orderStatus'

export function OrderActionsPanel({ order }: { order: Order }) {
  const actions = shopActionsFor(order)
  // A 409 means the order changed under us (usually the customer acted first). The order reloads and
  // the section that failed may disappear, so the message is shown here, above every section.
  const conflict = useOrderConflict(order.id)
  return (
    <Card title="What to do now">
      {conflict && <div className="mb-3"><Alert tone="warning">{conflict}</Alert></div>}
      <p className="text-sm text-slate-600">{nextStepText(order)}</p>
      {actions.length > 0 && (
        <div className="mt-4 space-y-5">
          {actions.includes('confirm') && <ConfirmOrReject order={order} />}
          {actions.includes('decideCancellation') && <CancellationDecision order={order} />}
          {actions.includes('pickUp') && <StatusButton order={order} to="PICKED_UP" label="Mark as picked up" />}
          {actions.includes('recordPriceDecision') && <PriceDecision order={order} />}
          {actions.includes('recordWeight') && <WeightForm order={order} />}
          {actions.includes('setDeliverySlot') && <DeliverySlotForm order={order} />}
          {actions.includes('ready') && (
            <StatusButton order={order} to="READY_FOR_DELIVERY" label="Mark ready for delivery"
              disabledReason={order.delivery_slot_start ? undefined : 'Set the delivery time first.'} />
          )}
          {actions.includes('outForDelivery') && <StatusButton order={order} to="OUT_FOR_DELIVERY" label="Mark out for delivery" />}
          {actions.includes('delivered') && <StatusButton order={order} to="DELIVERED" label="Mark as delivered" />}
          {actions.includes('markPaid') && <MarkPaid order={order} />}
        </div>
      )}
    </Card>
  )
}

function ActionError({ error }: { error: unknown }) {
  return error && !isConflict(error) ? <div className="mt-2"><Alert tone="danger">{errorMessage(error)}</Alert></div> : null
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-100 pt-4 first:border-0 first:pt-0">
      {title && <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>}
      {children}
    </section>
  )
}

/** One-click status changes (picked up, ready, out for delivery, delivered). */
function StatusButton({ order, to, label, disabledReason }: { order: Order; to: OrderStatus; label: string; disabledReason?: string }) {
  const action = useOrderAction(order.id, () => ordersApi.setStatus(order.id, to))
  return (
    <Section>
      <Button onClick={() => action.mutate(undefined)} disabled={action.isPending || !!disabledReason}>
        {action.isPending ? 'Saving…' : label}
      </Button>
      {disabledReason && <p className="mt-1 text-xs text-slate-500">{disabledReason}</p>}
      <ActionError error={action.error} />
    </Section>
  )
}

// ---------- PENDING ----------

function ConfirmOrReject({ order }: { order: Order }) {
  const confirm = useOrderAction(order.id, () => ordersApi.setStatus(order.id, 'CONFIRMED'))
  const reject = useOrderAction(order.id, (reason: string) => ordersApi.setStatus(order.id, 'REJECTED', { reason }))
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string>()
  const busy = confirm.isPending || reject.isPending

  function submitReject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (reason.trim().length < 3) {
      setReasonError('Tell the customer why (at least 3 characters).')
      return
    }
    reject.mutate(reason.trim())
  }

  return (
    <Section>
      {!rejecting ? (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => confirm.mutate(undefined)} disabled={busy}>{confirm.isPending ? 'Confirming…' : 'Confirm order'}</Button>
          <Button variant="secondary" onClick={() => setRejecting(true)} disabled={busy}>Reject…</Button>
        </div>
      ) : (
        <form onSubmit={submitReject} noValidate className="space-y-3">
          <TextArea id="reject-reason" label="Reason for rejecting (the customer sees it)" maxLength={500} value={reason}
            onChange={(e) => { setReason(e.target.value); setReasonError(undefined) }} error={reasonError}
            placeholder="e.g. We are fully booked at that time." />
          <div className="flex gap-3">
            <Button type="submit" variant="danger" disabled={busy}>{reject.isPending ? 'Rejecting…' : 'Reject order'}</Button>
            <Button variant="secondary" onClick={() => setRejecting(false)} disabled={busy}>Back</Button>
          </div>
        </form>
      )}
      <ActionError error={confirm.error ?? reject.error} />
    </Section>
  )
}

// ---------- CANCELLATION_REQUESTED ----------

function CancellationDecision({ order }: { order: Order }) {
  const [note, setNote] = useState('')
  const decide = useOrderAction(order.id, (approve: boolean) => ordersApi.decideCancellation(order.id, approve, note.trim()))
  return (
    <Section>
      {order.cancel_reason && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <span className="font-medium">Customer’s reason:</span> {order.cancel_reason}
        </p>
      )}
      <TextField id="cancel-note" label="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button variant="danger" onClick={() => decide.mutate(true)} disabled={decide.isPending}>Approve cancellation</Button>
        <Button variant="secondary" onClick={() => decide.mutate(false)} disabled={decide.isPending}>Decline, keep the order</Button>
      </div>
      <ActionError error={decide.error} />
    </Section>
  )
}

// ---------- PICKED_UP / PRICE_APPROVAL_PENDING ----------

function WeightForm({ order }: { order: Order }) {
  const correcting = order.status === 'PRICE_APPROVAL_PENDING'
  const [weight, setWeight] = useState(order.actual_weight ?? '')
  const [problem, setProblem] = useState<string>()
  const save = useOrderAction(order.id, (kg: string) => ordersApi.recordWeight(order.id, kg))

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = decimalProblem(weight, { min: 0, max: 100, minExclusive: true, unit: 'kg' })
    setProblem(found ?? undefined)
    if (!found) save.mutate(weight.trim())
  }

  return (
    <Section title={correcting ? 'Correct the weight' : 'Record the weight'}>
      <form onSubmit={submit} noValidate className="flex flex-wrap items-start gap-3">
        <TextField id="actual-weight" label="Actual weight (kg)" inputMode="decimal" className="w-48" value={weight}
          onChange={(e) => { setWeight(e.target.value); setProblem(undefined) }} error={problem}
          hint={`Estimate was ${order.estimated_weight} kg. Rounded to 0.1 kg.`} />
        <Button type="submit" className="mt-6" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save weight'}</Button>
      </form>
      <p className="mt-2 text-xs text-slate-500">
        If the final total is much higher than the estimate, the customer has to approve it before washing starts.
      </p>
      <ActionError error={save.error} />
    </Section>
  )
}

function PriceDecision({ order }: { order: Order }) {
  const [note, setNote] = useState('')
  const decide = useOrderAction(order.id, (approve: boolean) => ordersApi.decidePrice(order.id, approve, note.trim()))
  return (
    <Section title="The customer’s answer">
      <p className="mb-3 text-sm text-slate-700">
        Final price <span className="font-semibold">{order.final && formatMoney(order.final.total)}</span> instead of the
        estimated {formatMoney(order.estimate.total)}. If the customer declines, the laundry is returned unwashed and only the
        delivery fee ({formatMoney(order.estimate.delivery_fee)}) is charged.
      </p>
      <TextField id="price-note" label="How did they tell you? (optional)" placeholder="e.g. Approved by phone" maxLength={500}
        value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button onClick={() => decide.mutate(true)} disabled={decide.isPending}>Customer approved</Button>
        <Button variant="danger" onClick={() => decide.mutate(false)} disabled={decide.isPending}>Customer declined</Button>
      </div>
      <ActionError error={decide.error} />
    </Section>
  )
}

// ---------- PROCESSING / READY_FOR_DELIVERY ----------

/** FR-35: date + window in Cambodia time, at most 4 hours, in the future, within 14 days. */
function DeliverySlotForm({ order }: { order: Order }) {
  const current = order.delivery_slot_start && order.delivery_slot_end
    ? { date: splitIso(order.delivery_slot_start).date, from: splitIso(order.delivery_slot_start).time, to: splitIso(order.delivery_slot_end).time }
    : { date: cambodiaToday(), from: '14:00', to: '16:00' }
  const [date, setDate] = useState(current.date)
  const [from, setFrom] = useState(current.from)
  const [to, setTo] = useState(current.to)
  const [problem, setProblem] = useState<string>()
  const save = useOrderAction(order.id, (slot: { start: string; end: string }) => ordersApi.setDeliverySlot(order.id, slot.start, slot.end))
  const today = cambodiaToday()

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const minutes = minutesBetween(from, to)
    const found = !date || !from || !to
      ? 'Choose a date and both times.'
      : minutes <= 0
        ? 'The end time must be after the start time.'
        : minutes > 240
          ? 'A delivery window can be at most 4 hours.'
          : undefined
    setProblem(found)
    if (!found) save.mutate({ start: cambodiaIso(date, from), end: cambodiaIso(date, to) })
  }

  return (
    <Section title={order.delivery_slot_start ? 'Change the delivery time' : 'Set the delivery time'}>
      <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
        <TextField id="delivery-date" label="Date" type="date" min={today} max={addDays(today, 14)} value={date}
          onChange={(e) => setDate(e.target.value)} className="w-44" />
        <TextField id="delivery-from" label="From" type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="w-32" />
        <TextField id="delivery-to" label="To" type="time" value={to} onChange={(e) => setTo(e.target.value)} className="w-32" />
        <Button type="submit" variant="secondary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save delivery time'}</Button>
      </form>
      <p className="mt-1 text-xs text-slate-500">
        Cambodia time. {order.status === 'READY_FOR_DELIVERY' && 'The customer is told about the change.'}
      </p>
      {problem && <p className="mt-1 text-xs font-medium text-red-600">{problem}</p>}
      <ActionError error={save.error} />
    </Section>
  )
}

// ---------- Payment ----------

/** FR-43: cash collected. It can't be undone, so it asks first. */
function MarkPaid({ order }: { order: Order }) {
  const [asking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])
  const pay = useOrderAction(order.id, () => ordersApi.markPaid(order.payment!.id))
  const amount = formatMoney(order.payment!.amount)
  const label = order.status === 'CANCELLED' ? `Delivery fee collected (${amount})` : `Cash collected (${amount})`

  return (
    <Section title="Payment">
      <Button variant="secondary" onClick={() => setAsking(true)}>{label}</Button>
      <ConfirmDialog
        open={asking}
        title={`Record ${amount} as paid?`}
        confirmLabel="Yes, paid"
        busy={pay.isPending}
        error={pay.isError ? errorMessage(pay.error) : null}
        onConfirm={() => pay.mutate(undefined, { onSuccess: () => setAsking(false) })}
        onCancel={close}
      >
        Only confirm when you have the cash. This can’t be undone.
        {order.status === 'DELIVERED' && ' The order will be completed.'}
      </ConfirmDialog>
    </Section>
  )
}
