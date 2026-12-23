// Owner only: staff accounts (PRD 3.3). The owner creates the account and gives the staff member
// their phone number and password. Removing staff unlinks them from the shop and logs them out
// everywhere at once; their name stays on the order history they touched.

import { useCallback, useState, type FormEvent } from 'react'
import { errorMessage, serverFieldErrors, type FieldErrors } from '../../../api/formErrors'
import { useAddStaff, useRemoveStaff, useStaff } from '../../../api/queries'
import type { StaffMember } from '../../../api/types'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Alert, Badge, Button, Card, PageHeader, Spinner, TextField } from '../../../components/ui'
import { formatDate } from '../../../lib/format'
import { isEmail, looksLikePhone, validatePassword } from '../../../lib/validation'

export function StaffPage() {
  const { data: staff, isPending, error } = useStaff()
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const [removing, setRemoving] = useState<StaffMember | null>(null)
  const remove = useRemoveStaff()
  // Stable function: the dialog re-registers its Esc handler (and refocuses) only when it opens.
  const closeDialog = useCallback(() => setRemoving(null), [])

  function confirmRemove() {
    if (!removing) return
    remove.mutate(removing.user_id, { onSuccess: () => setRemoving(null) })
  }

  return (
    <>
      <PageHeader
        title="Staff"
        description="Staff handle orders: confirm, weigh, update status and payment. They can’t change prices, the shop profile or staff."
        actions={!adding && <Button onClick={() => { setAdded(null); setAdding(true) }}>Add staff member</Button>}
      />
      <div className="space-y-6">
        {added && <Alert tone="success">{added}</Alert>}
        {adding && (
          <AddStaffForm
            onCancel={() => setAdding(false)}
            onAdded={(member) => {
              setAdding(false)
              setAdded(`${member.name} can now log in with ${member.phone}.`)
            }}
          />
        )}

        {isPending ? (
          <Spinner />
        ) : error ? (
          <Alert tone="danger">{errorMessage(error)}</Alert>
        ) : staff.length === 0 ? (
          !adding && <Card><p className="text-sm text-slate-600">No staff yet. You can run the shop alone, or add people to help with orders.</p></Card>
        ) : (
          <Card scroll>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Phone</th>
                  <th className="hidden pb-2 font-medium sm:table-cell">Email</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="hidden pb-2 font-medium sm:table-cell">Added</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.user_id} className="border-t border-slate-100">
                    <td className="py-3 pr-4 font-medium text-slate-900">{member.name}</td>
                    <td className="py-3 pr-4 tabular-nums">{member.phone}</td>
                    <td className="hidden py-3 pr-4 sm:table-cell">{member.email ?? '—'}</td>
                    <td className="py-3 pr-4">
                      {member.status === 'ACTIVE' ? <Badge tone="green">Active</Badge> : <Badge tone="red">Suspended</Badge>}
                    </td>
                    <td className="hidden py-3 pr-4 sm:table-cell">{formatDate(member.added_at)}</td>
                    <td className="py-3 text-right">
                      <Button variant="ghost" aria-label={`Remove ${member.name}`}
                        onClick={() => { remove.reset(); setRemoving(member) }}>
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? ''}?`}
        confirmLabel="Remove"
        busy={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : null}
        onConfirm={confirmRemove}
        onCancel={closeDialog}
      >
        They are logged out immediately and can no longer see your shop’s orders. Orders they handled keep their name in
        the history.
      </ConfirmDialog>
    </>
  )
}

function AddStaffForm({ onCancel, onAdded }: { onCancel: () => void; onAdded: (member: StaffMember) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const add = useAddStaff()

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found: FieldErrors = { ...validatePassword(password, confirm, 'password') }
    if (name.trim().length < 2) found.name = 'Enter their full name.'
    if (!looksLikePhone(phone)) found.phone = 'Enter a phone number, e.g. 012 345 678.'
    if (email.trim() && !isEmail(email)) found.email = 'Enter a valid email.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    add.mutate(
      { name: name.trim(), phone: phone.trim(), email: email.trim().toLowerCase() || null, password },
      {
        onSuccess: onAdded,
        onError: (err) => setErrors(serverFieldErrors(err, { PHONE_TAKEN: 'phone', EMAIL_TAKEN: 'email' })),
      },
    )
  }

  const showGeneralError = add.isError && Object.keys(errors).length === 0

  return (
    <Card title="New staff member">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {showGeneralError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="staff-name" label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
          <TextField id="staff-phone" label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
            error={errors.phone} hint="They log in with this number." />
          <TextField id="staff-email" label="Email (optional)" type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} error={errors.email} hint="Lets them reset a forgotten password." />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="staff-password" label="Password" type="password" autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 8 characters. Give it to them in person." />
          <TextField id="staff-confirm" label="Repeat password" type="password" autoComplete="new-password" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} error={errors.confirmPassword} />
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onCancel} disabled={add.isPending}>Cancel</Button>
          <Button type="submit" disabled={add.isPending}>{add.isPending ? 'Adding…' : 'Add staff member'}</Button>
        </div>
      </form>
    </Card>
  )
}
