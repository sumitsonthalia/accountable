/**
 * The organization, contact, deal and activity forms (R-FORM), each in the side panel, the
 * delete confirmation for a record (R-DEL), and a record's timeline with "Log activity" (R-REC-4, 5). Fields are validated in the browser with the
 * Zod schemas in lib.ts, and again by the backend, whose 422 messages show under their fields.
 */

import { zodResolver } from '@hookform/resolvers/zod'
import { Plus } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import {
  Controller,
  useForm,
  useWatch,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form'
import {
  ApiError,
  useContacts,
  useDelete,
  useDeleteImpact,
  useMeta,
  useOrganizations,
  useSave,
  useSetDone,
  useTimeline,
  type Activity,
  type Contact,
  type Deal,
  type Organization,
  type StageKey,
} from './api'
import {
  USUAL_PROBABILITY,
  activityBody,
  activitySchema,
  contactBody,
  contactSchema,
  dealBody,
  dealSchema,
  formatMoney,
  nowOn,
  organizationBody,
  organizationSchema,
  type ActivityValues,
  type ContactValues,
  type DealValues,
  type OrganizationValues,
} from './lib'
import { Checkbox, Field, type SearchOption, SearchSelect, Select, fieldAria } from './fields'
import {
  ConfirmDelete,
  SidePanel,
  Skeleton,
  Timeline,
  errorMessage,
  impactSentences,
  useToast,
} from './ui'

// ---------------------------------------------------------------- shared

/** Saves, then closes; a 422 puts each message under its field, anything else is a toast. */
function useSubmit<V extends FieldValues, T>(
  form: UseFormReturn<V>,
  save: (values: V) => Promise<T>,
  done: (saved: T) => void,
) {
  const toast = useToast()
  return form.handleSubmit(async (values) => {
    try {
      done(await save(values))
    } catch (error) {
      const fields = Object.keys(form.getValues())
      if (
        error instanceof ApiError &&
        error.status === 422 &&
        Object.keys(error.errors).some((f) => fields.includes(f))
      ) {
        let first = true
        for (const [field, message] of Object.entries(error.errors)) {
          if (!fields.includes(field)) continue
          form.setError(field as Path<V>, { type: 'server', message }, { shouldFocus: first })
          first = false
        }
      } else {
        toast(`Not saved. ${errorMessage(error)}`, { tone: 'error' })
      }
    }
  })
}

function FormPanel({
  title,
  dirty,
  onClose,
  formId,
  saving,
  children,
}: {
  title: string
  dirty: boolean
  onClose: () => void
  formId: string
  saving: boolean
  children: ReactNode
}) {
  return (
    <SidePanel
      open
      title={title}
      dirty={dirty}
      onClose={onClose}
      footer={
        <button type="submit" form={formId} className="button button-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      }
    >
      {children}
    </SidePanel>
  )
}

function TextInput<V extends FieldValues>({
  form,
  name,
  label,
  required,
  type = 'text',
  hint,
  ...rest
}: {
  form: UseFormReturn<V>
  name: Path<V>
  label: string
  required?: boolean
  type?: string
  hint?: string
  placeholder?: string
  inputMode?: 'numeric' | 'email' | 'tel' | 'url'
  list?: string
  autoComplete?: string
}) {
  const id = useId()
  const error = form.formState.errors[name]?.message as string | undefined
  return (
    <Field id={id} label={label} required={required} error={error} hint={hint}>
      <input
        className="input"
        type={type}
        {...fieldAria(id, error, required)}
        {...form.register(name)}
        {...rest}
      />
    </Field>
  )
}

function TextArea<V extends FieldValues>({
  form,
  name,
  label,
  required,
  rows = 4,
}: {
  form: UseFormReturn<V>
  name: Path<V>
  label: string
  required?: boolean
  rows?: number
}) {
  const id = useId()
  const error = form.formState.errors[name]?.message as string | undefined
  return (
    <Field id={id} label={label} required={required} error={error}>
      <textarea
        className="input textarea"
        rows={rows}
        {...fieldAria(id, error, required)}
        {...form.register(name)}
      />
    </Field>
  )
}

function SelectField<V extends FieldValues>({
  form,
  name,
  label,
  required,
  options,
  onPicked,
}: {
  form: UseFormReturn<V>
  name: Path<V>
  label: string
  required?: boolean
  options: { value: string; label: string }[]
  onPicked?: (value: string) => void
}) {
  const id = useId()
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field id={id} label={label} required={required} error={fieldState.error?.message}>
          <Select
            id={id}
            value={field.value}
            onChange={(value) => {
              field.onChange(value)
              onPicked?.(value)
            }}
            options={options}
            error={fieldState.error?.message}
            required={required}
            triggerRef={field.ref}
          />
        </Field>
      )}
    />
  )
}

function SearchField<V extends FieldValues>({
  form,
  name,
  label,
  options,
  placeholder,
  none,
  onPicked,
}: {
  form: UseFormReturn<V>
  name: Path<V>
  label: string
  options: SearchOption[]
  placeholder: string
  none: string
  onPicked?: (value: string) => void
}) {
  const id = useId()
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field id={id} label={label} error={fieldState.error?.message}>
          <SearchSelect
            id={id}
            label={label}
            value={field.value}
            onChange={(value) => {
              field.onChange(value)
              onPicked?.(value)
            }}
            options={options}
            placeholder={placeholder}
            none={none}
            error={fieldState.error?.message}
            buttonRef={field.ref}
          />
        </Field>
      )}
    />
  )
}

const dirty = (form: UseFormReturn<FieldValues>) =>
  Object.keys(form.formState.dirtyFields).length > 0

// ---------------------------------------------------------------- organization

export function OrganizationFormPanel({
  open,
  organization,
  onClose,
  onSaved,
}: {
  open: boolean
  organization?: Organization
  onClose: () => void
  onSaved?: (saved: Organization) => void
}) {
  return open ? (
    <OrganizationForm organization={organization} onClose={onClose} onSaved={onSaved} />
  ) : null
}

function OrganizationForm({
  organization,
  onClose,
  onSaved,
}: {
  organization?: Organization
  onClose: () => void
  onSaved?: (saved: Organization) => void
}) {
  const formId = useId()
  const toast = useToast()
  const save = useSave<Organization>('organizations')
  const industries = [
    ...new Set((useOrganizations().data ?? []).map((o) => o.industry).filter(Boolean) as string[]),
  ].sort()
  const form = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: {
      name: organization?.name ?? '',
      website: organization?.website ?? '',
      industry: organization?.industry ?? '',
      notes: organization?.notes ?? '',
    },
  })
  const submit = useSubmit(
    form,
    (values) => save.mutateAsync({ id: organization?.id, body: organizationBody(values) }),
    (saved) => {
      toast('Organization saved')
      onSaved?.(saved)
      onClose()
    },
  )
  const listId = `${formId}-industries`
  return (
    <FormPanel
      title={organization ? 'Edit organization' : 'New organization'}
      dirty={dirty(form as never)}
      onClose={onClose}
      formId={formId}
      saving={save.isPending}
    >
      <form id={formId} onSubmit={submit} noValidate className="form">
        <TextInput form={form} name="name" label="Name" required autoComplete="off" />
        <TextInput
          form={form}
          name="website"
          label="Website"
          placeholder="acme.com"
          inputMode="url"
        />
        <TextInput
          form={form}
          name="industry"
          label="Industry"
          list={listId}
          hint="Choose one or type a new one"
          autoComplete="off"
        />
        <datalist id={listId}>
          {industries.map((industry) => (
            <option key={industry} value={industry} />
          ))}
        </datalist>
        <TextArea form={form} name="notes" label="Notes" />
      </form>
    </FormPanel>
  )
}

// ---------------------------------------------------------------- contact

export function ContactFormPanel({
  open,
  contact,
  defaults,
  onClose,
  onSaved,
}: {
  open: boolean
  contact?: Contact
  defaults?: { organization_id?: number }
  onClose: () => void
  onSaved?: (saved: Contact) => void
}) {
  return open ? (
    <ContactForm contact={contact} defaults={defaults} onClose={onClose} onSaved={onSaved} />
  ) : null
}

function contactDefaults(
  contact?: Contact,
  defaults?: { organization_id?: number },
): ContactValues {
  return {
    name: contact?.name ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    job_title: contact?.job_title ?? '',
    organization_id: String(contact?.organization_id ?? defaults?.organization_id ?? ''),
    status: contact?.status ?? 'lead',
  }
}

function ContactForm({
  contact,
  defaults,
  onClose,
  onSaved,
}: {
  contact?: Contact
  defaults?: { organization_id?: number }
  onClose: () => void
  onSaved?: (saved: Contact) => void
}) {
  const formId = useId()
  const toast = useToast()
  const meta = useMeta().data!
  const save = useSave<Contact>('contacts')
  const organizations = useOrganizations().data ?? []
  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: contactDefaults(contact, defaults),
  })
  const submit = useSubmit(
    form,
    (values) => save.mutateAsync({ id: contact?.id, body: contactBody(values) }),
    (saved) => {
      toast('Contact saved')
      onSaved?.(saved)
      onClose()
    },
  )
  return (
    <FormPanel
      title={contact ? 'Edit contact' : 'New contact'}
      dirty={dirty(form as never)}
      onClose={onClose}
      formId={formId}
      saving={save.isPending}
    >
      <form id={formId} onSubmit={submit} noValidate className="form">
        <TextInput form={form} name="name" label="Name" required autoComplete="off" />
        <TextInput
          form={form}
          name="email"
          label="Email"
          type="email"
          inputMode="email"
          placeholder="name@company.com"
          autoComplete="off"
        />
        <TextInput
          form={form}
          name="phone"
          label="Phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
        />
        <TextInput form={form} name="job_title" label="Job title" autoComplete="off" />
        <SearchField
          form={form}
          name="organization_id"
          label="Organization"
          placeholder="No organization"
          none="No organization"
          options={organizations.map((o) => ({
            value: String(o.id),
            label: o.name,
            hint: o.industry,
          }))}
        />
        <SelectField
          form={form}
          name="status"
          label="Status"
          required
          options={meta.statuses.map((s) => ({ value: s.key, label: s.name }))}
        />
      </form>
    </FormPanel>
  )
}

// ---------------------------------------------------------------- deal

export interface DealDefaults {
  stage?: StageKey
  organization_id?: number
  contact_id?: number
}

export function DealFormPanel({
  open,
  deal,
  defaults,
  onClose,
  onSaved,
}: {
  open: boolean
  deal?: Deal
  defaults?: DealDefaults
  onClose: () => void
  onSaved?: (saved: Deal) => void
}) {
  return open ? (
    <DealForm deal={deal} defaults={defaults} onClose={onClose} onSaved={onSaved} />
  ) : null
}

/** The main contact list, with the chosen organization's contacts first (R-FORM-2). */
export function contactOptions(
  contacts: Contact[],
  organizationId: string,
  organizationName?: string,
): SearchOption[] {
  const options = contacts.map((c) => ({
    value: String(c.id),
    label: c.name,
    hint: c.organization_name ?? null,
    group:
      organizationId && String(c.organization_id) === organizationId
        ? `At ${organizationName ?? 'this organization'}`
        : organizationId
          ? 'Everyone else'
          : undefined,
  }))
  if (!organizationId) return options
  return [
    ...options.filter((o) => o.group !== 'Everyone else'),
    ...options.filter((o) => o.group === 'Everyone else'),
  ]
}

/** The deal's organization and main contact, else the ones it's being created from. */
function dealLinks(deal?: Deal, defaults?: DealDefaults) {
  return {
    organization_id: String(deal?.organization_id ?? defaults?.organization_id ?? ''),
    contact_id: String(deal?.contact_id ?? defaults?.contact_id ?? ''),
  }
}

function dealDefaults(deal?: Deal, defaults?: DealDefaults): DealValues {
  const stage = deal?.stage ?? defaults?.stage ?? 'new'
  return {
    name: deal?.name ?? '',
    ...dealLinks(deal, defaults),
    stage,
    value: deal ? String(deal.value) : '',
    probability: String(deal?.probability ?? USUAL_PROBABILITY[stage]),
    close_date: deal?.close_date ?? '',
  }
}

function DealForm({
  deal,
  defaults,
  onClose,
  onSaved,
}: {
  deal?: Deal
  defaults?: DealDefaults
  onClose: () => void
  onSaved?: (saved: Deal) => void
}) {
  const formId = useId()
  const toast = useToast()
  const meta = useMeta().data!
  const save = useSave<Deal>('deals')
  const organizations = useOrganizations().data ?? []
  const contacts = useContacts().data ?? []
  const form = useForm<DealValues>({
    resolver: zodResolver(dealSchema),
    defaultValues: dealDefaults(deal, defaults),
  })
  const organizationId = useWatch({ control: form.control, name: 'organization_id' })
  const organizationName = organizations.find((o) => String(o.id) === organizationId)?.name
  const submit = useSubmit(
    form,
    (values) => save.mutateAsync({ id: deal?.id, body: dealBody(values) }),
    (saved) => {
      toast('Deal saved')
      onSaved?.(saved)
      onClose()
    },
  )
  return (
    <FormPanel
      title={deal ? 'Edit deal' : 'New deal'}
      dirty={dirty(form as never)}
      onClose={onClose}
      formId={formId}
      saving={save.isPending}
    >
      <form id={formId} onSubmit={submit} noValidate className="form">
        <TextInput form={form} name="name" label="Name" required autoComplete="off" />
        <SearchField
          form={form}
          name="organization_id"
          label="Organization"
          placeholder="No organization"
          none="No organization"
          options={organizations.map((o) => ({
            value: String(o.id),
            label: o.name,
            hint: o.industry,
          }))}
        />
        <SearchField
          form={form}
          name="contact_id"
          label="Main contact"
          placeholder="No main contact"
          none="No main contact"
          options={contactOptions(contacts, organizationId, organizationName)}
          onPicked={(value) => {
            // Choosing a contact first fills in their organization.
            const picked = contacts.find((c) => String(c.id) === value)
            if (picked?.organization_id && !form.getValues('organization_id')) {
              form.setValue('organization_id', String(picked.organization_id), {
                shouldDirty: true,
              })
            }
          }}
        />
        <SelectField
          form={form}
          name="stage"
          label="Stage"
          required
          options={meta.stages.map((s) => ({ value: s.key, label: s.name }))}
          onPicked={(value) =>
            // R-FORM-3: the stage's usual probability fills in, and can be changed before saving.
            form.setValue('probability', String(USUAL_PROBABILITY[value as StageKey]), {
              shouldDirty: true,
            })
          }
        />
        <div className="form-row">
          <TextInput
            form={form}
            name="value"
            label="Value ($)"
            required
            inputMode="numeric"
            placeholder={formatMoney(0)}
            autoComplete="off"
          />
          <TextInput
            form={form}
            name="probability"
            label="Probability (%)"
            inputMode="numeric"
            autoComplete="off"
          />
        </div>
        <TextInput form={form} name="close_date" label="Close date" type="date" />
      </form>
    </FormPanel>
  )
}

// ---------------------------------------------------------------- activity

export function ActivityFormPanel({
  open,
  activity,
  link,
  deals,
  onClose,
}: {
  open: boolean
  activity?: Activity
  /** What it's logged on: a contact (with an optional deal from `deals`) or a deal. */
  link: { contact_id: number | null; deal_id: number | null }
  deals?: Deal[]
  onClose: () => void
}) {
  return open ? (
    <ActivityForm activity={activity} link={link} deals={deals} onClose={onClose} />
  ) : null
}

/**
 * The contact's deals, plus the activity's own deal if it isn't one of them: the deal's main
 * contact may have changed since it was logged (spec concern 7).
 */
function dealOptions(deals: Deal[], activity?: Activity): SearchOption[] {
  const options: SearchOption[] = deals.map((d) => ({
    value: String(d.id),
    label: d.name,
    hint: formatMoney(d.value),
  }))
  if (activity?.deal_id != null && !deals.some((d) => d.id === activity.deal_id)) {
    options.unshift({ value: String(activity.deal_id), label: activity.deal_name ?? 'Deal' })
  }
  return options
}

function activityDefaults(today: string, activity?: Activity, deals?: Deal[]): ActivityValues {
  return {
    kind: activity && activity.kind !== 'stage_change' ? activity.kind : 'note',
    description: activity?.description ?? '',
    occurred_at: activity ? activity.occurred_at.slice(0, 16) : nowOn(today),
    follow_up_date: activity?.follow_up_date ?? '',
    done: activity?.done ?? false,
    deal_id: deals ? String(activity?.deal_id ?? '') : '',
  }
}

/** The "Done" checkbox, shown once the activity has a follow-up date. */
function DoneField({ form }: { form: UseFormReturn<ActivityValues> }) {
  const followUp = useWatch({ control: form.control, name: 'follow_up_date' })
  const doneId = useId()
  if (!followUp) return null
  return (
    <Controller
      control={form.control}
      name="done"
      render={({ field }) => (
        <div className="field field-inline">
          <Checkbox id={doneId} checked={field.value} onChange={field.onChange} label="Done" />
          <label htmlFor={doneId} className="field-label">
            Done
          </label>
        </div>
      )}
    />
  )
}

function ActivityForm({
  activity,
  link,
  deals,
  onClose,
}: {
  activity?: Activity
  link: { contact_id: number | null; deal_id: number | null }
  deals?: Deal[]
  onClose: () => void
}) {
  const formId = useId()
  const toast = useToast()
  const meta = useMeta().data!
  const save = useSave<Activity>('activities')
  const form = useForm<ActivityValues>({
    resolver: zodResolver(activitySchema),
    defaultValues: activityDefaults(meta.today, activity, deals),
  })
  const submit = useSubmit(
    form,
    (values) =>
      save.mutateAsync({ id: activity?.id, body: activityBody(values, link, deals != null) }),
    () => {
      toast('Activity saved')
      onClose()
    },
  )
  return (
    <FormPanel
      title={activity ? 'Edit activity' : 'Log activity'}
      dirty={dirty(form as never)}
      onClose={onClose}
      formId={formId}
      saving={save.isPending}
    >
      <form id={formId} onSubmit={submit} noValidate className="form">
        <SelectField
          form={form}
          name="kind"
          label="Type"
          required
          options={meta.kinds.map((k) => ({ value: k.key, label: k.name }))}
        />
        <TextArea form={form} name="description" label="Description" required rows={3} />
        <TextInput form={form} name="occurred_at" label="When" required type="datetime-local" />
        {deals && (
          <SearchField
            form={form}
            name="deal_id"
            label="Deal"
            placeholder="No deal"
            none="No deal"
            options={dealOptions(deals, activity)}
          />
        )}
        <TextInput form={form} name="follow_up_date" label="Follow-up date" type="date" />
        <DoneField form={form} />
      </form>
    </FormPanel>
  )
}

// ---------------------------------------------------------------- deleting a record

export interface DeleteTarget {
  id: number
  name: string
}

const RECORD_NOUNS = { organizations: 'Organization', contacts: 'Contact', deals: 'Deal' }

/**
 * "Delete Acme Corp?" with what will happen to its linked records (R-DEL-1 to 4). The counts
 * come from the backend's delete-impact, which uses the same queries as the delete.
 */
export function DeleteRecordDialog({
  kind,
  target,
  onClose,
  onDeleted,
}: {
  kind: 'organizations' | 'contacts' | 'deals'
  target: DeleteTarget | null
  onClose: () => void
  onDeleted?: () => void
}) {
  const toast = useToast()
  const impact = useDeleteImpact(kind, target?.id ?? null)
  const remove = useDelete(kind)
  // Keep the name while the dialog closes.
  const [last, setLast] = useState(target)
  if (target && target !== last) setLast(target)
  const shown = target ?? last
  return (
    <ConfirmDelete
      open={target != null}
      title={`Delete ${shown?.name ?? ''}?`}
      sentences={impact.isError ? [errorMessage(impact.error)] : impactSentences(kind, impact.data)}
      loading={impact.isPending && target != null}
      busy={remove.isPending}
      onCancel={onClose}
      onConfirm={() => {
        if (!target) return
        remove.mutate(target.id, {
          onSuccess: () => {
            toast(`${RECORD_NOUNS[kind]} deleted`)
            // From a record's page, only leave it (R-DEL-6). React Router navigates in a
            // transition, so closing the dialog as well would draw the page once more, and it
            // would ask for the record that's gone.
            if (onDeleted) onDeleted()
            else onClose()
          },
          onError: (error) => toast(`Not deleted. ${errorMessage(error)}`, { tone: 'error' }),
        })
      }}
    />
  )
}

// ---------------------------------------------------------------- a record's timeline

/**
 * The timeline panel on a contact's or deal's page: "Log activity", then the entries newest
 * first, 20 at a time, each with Edit, Delete and Done (R-REC-4, 5).
 */
export function TimelinePanel({
  on,
  id,
  link,
  deals,
}: {
  on: 'contact' | 'deal'
  id: number
  /** What a new activity is linked to. */
  link: { contact_id: number | null; deal_id: number | null }
  /** On a contact's page, their deals, to link an activity to one. */
  deals?: Deal[]
}) {
  const today = useMeta().data!.today
  const toast = useToast()
  const timeline = useTimeline(on, id)
  const setDone = useSetDone()
  const remove = useDelete('activities')
  const [logging, setLogging] = useState(false)
  const [editing, setEditing] = useState<Activity | null>(null)
  const [deleting, setDeleting] = useState<Activity | null>(null)
  const items = timeline.data?.pages.flatMap((page) => page.items) ?? []
  const total = timeline.data?.pages.at(-1)?.total ?? 0

  return (
    <section className="panel" aria-labelledby={`timeline-${on}-${id}`}>
      <div className="panel-head">
        <h2 id={`timeline-${on}-${id}`}>Timeline</h2>
        <button
          type="button"
          className="button button-primary button-small"
          onClick={() => setLogging(true)}
        >
          <Plus aria-hidden="true" />
          Log activity
        </button>
      </div>
      {timeline.data ? (
        <Timeline
          items={items}
          total={total}
          today={today}
          on={on}
          hasMore={timeline.hasNextPage}
          loadingMore={timeline.isFetchingNextPage}
          onShowMore={() => void timeline.fetchNextPage()}
          onEdit={setEditing}
          onDelete={setDeleting}
          onToggleDone={(activity, done) =>
            setDone.mutate(
              { id: activity.id, done },
              {
                onSuccess: () => toast(done ? 'Follow-up done' : 'Follow-up not done'),
                onError: (error) => toast(`Not saved. ${errorMessage(error)}`, { tone: 'error' }),
              },
            )
          }
        />
      ) : timeline.error ? (
        <p className="text-alert">{errorMessage(timeline.error)}</p>
      ) : (
        <Skeleton rows={4} height={36} />
      )}
      <ActivityFormPanel
        open={logging}
        link={link}
        deals={deals}
        onClose={() => setLogging(false)}
      />
      <ActivityFormPanel
        open={editing != null}
        activity={editing ?? undefined}
        link={{ contact_id: editing?.contact_id ?? null, deal_id: editing?.deal_id ?? null }}
        deals={deals}
        onClose={() => setEditing(null)}
      />
      <ConfirmDelete
        open={deleting != null}
        title="Delete this activity?"
        sentences={[]}
        busy={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast('Activity deleted')
              setDeleting(null)
            },
            onError: (error) => toast(`Not deleted. ${errorMessage(error)}`, { tone: 'error' }),
          })
        }}
      />
    </section>
  )
}
