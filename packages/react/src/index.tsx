import { confirmationFor, isRequired, isVisible, optionsFor, validate, type Docs, type Field, type Form, type ThemeSettings, type Value, type Values } from '@yamforms/core';
import { useId, useState, type CSSProperties, type FormEvent } from 'react';

export type Theme = NonNullable<ThemeSettings['preset']>;

export interface YamFormProps {
  form: Form;
  /** Runs when the button is clicked and the values are valid. Values are strings. */
  onSubmit: (inputs: Record<string, string>) => void | Promise<void>;
  /** Overrides the preset from the form. */
  theme?: Theme;
  /** Overrides the light or dark mode from the form. */
  mode?: ThemeSettings['mode'];
  submitLabel?: string;
}

/** Clears selections that the current values no longer allow. */
function prune(form: Form, values: Values): { values: Values; cleared: string[] } {
  const next = { ...values };
  const cleared: string[] = [];
  // Clearing one field can narrow another, so repeat until nothing changes.
  for (let changed = true; changed; ) {
    changed = false;
    for (const field of form.fields) {
      if (field.type !== 'choice' || !isVisible(form, field, next)) continue;
      const current = String(next[field.name] ?? field.default ?? '');
      if (current !== '' && !optionsFor(form, field, next).includes(current)) {
        next[field.name] = '';
        cleared.push(`${field.form.label ?? field.name}: "${current}" is no longer available`);
        changed = true;
      }
    }
  }
  return { values: next, cleared };
}

function Help({ docs }: { docs?: Docs }) {
  if (!docs) return null;
  return (
    <>
      {[docs.summary, docs.help].map((text) => text && <p key={text} className="yf-hint">{text}</p>)}
      {docs.example && <p className="yf-hint">Example: {docs.example}</p>}
      {docs.links?.map((link) => (
        <a key={link.url} className="yf-hint" href={link.url} target="_blank" rel="noreferrer">
          {link.label}
        </a>
      ))}
    </>
  );
}

const USAGE = [
  ['when', 'Use it when'],
  ['prerequisites', 'Before you start'],
  ['notFor', 'Do not use it for'],
] as const;

export function YamForm({ form, onSubmit, theme, mode, submitLabel }: YamFormProps) {
  const id = useId();
  const [values, setValues] = useState<Values>({});
  const [cleared, setCleared] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  // The form can change under us, so ignore values for inputs that are gone.
  const current: Values = Object.fromEntries(
    Object.entries(values).filter(([name]) => form.fields.some((f) => f.name === name)),
  );
  const result = validate(form, current);
  const errors = submitted && !result.ok ? result.errors : {};
  const confirmation = confirmationFor(form, current);
  const unconfirmed = !!confirmation?.acknowledge && !acknowledged;

  function change(name: string, value: Value) {
    const next = prune(form, { ...current, [name]: value });
    setValues(next.values);
    setCleared(next.cleared);
    // An acknowledgment covers only the values it was given for.
    setAcknowledged(false);
    setFailure('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setFailure('');
    if (!result.ok || unconfirmed) return;
    setPending(true);
    try {
      await onSubmit(result.inputs);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  function control(field: Field) {
    const { name, type, form: rules } = field;
    const value = String(current[name] ?? field.default ?? '');
    const shared = {
      id: `${id}-${name}`,
      name,
      'aria-invalid': errors[name] ? true : undefined,
      'aria-required': isRequired(form, field, current) || undefined,
      'aria-describedby': `${id}-${name}-help`,
    };

    if (type === 'boolean') {
      return <input {...shared} type="checkbox" checked={value === 'true'} onChange={(e) => change(name, e.target.checked)} />;
    }
    if (type === 'choice') {
      const options = optionsFor(form, field, current);
      return (
        <select {...shared} value={options.includes(value) ? value : ''} onChange={(e) => change(name, e.target.value)}>
          <option value="">Select…</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      );
    }
    const text = {
      ...shared,
      value,
      placeholder: rules.placeholder,
      onChange: (e: { target: { value: string } }) => change(name, e.target.value),
    };
    if (rules.widget === 'textarea') return <textarea {...text} rows={4} />;
    return <input {...text} type="text" inputMode={type === 'number' ? 'decimal' : undefined} />;
  }

  const visible = form.fields.filter((field) => isVisible(form, field, current));
  // Neighbouring fields with the same group share a heading.
  const groups: { name?: string; fields: Field[] }[] = [];
  for (const field of visible) {
    const last = groups.at(-1);
    if (last && last.name === field.form.group) last.fields.push(field);
    else groups.push({ name: field.form.group, fields: [field] });
  }

  function row(field: Field) {
    const { name } = field;
    const source = field.form.optionsWhen?.field;
    const sourceLabel = form.fields.find((f) => f.name === source)?.form.label ?? source;
    return (
      <div key={name} className={`yf-field yf-${field.type}`}>
        <label htmlFor={`${id}-${name}`}>
          {field.form.label ?? name}
          {isRequired(form, field, current) && <span aria-hidden="true"> *</span>}
        </label>
        {control(field)}
        <div id={`${id}-${name}-help`}>
          {field.description && <p className="yf-hint">{field.description}</p>}
          <Help docs={field.docs} />
          {source && (
            <p className="yf-hint">
              {optionsFor(form, field, current).length} of {field.options.length} options, filtered by {sourceLabel}
            </p>
          )}
          {errors[name] && <p className="yf-error">{errors[name]}</p>}
        </div>
      </div>
    );
  }

  const { usage, theme: settings } = form;

  return (
    <form
      className="yf"
      data-theme={theme ?? settings?.preset ?? 'indigo'}
      data-mode={mode ?? settings?.mode ?? 'dark'}
      data-density={settings?.density ?? 'comfortable'}
      style={settings?.accent ? ({ '--yf-accent': settings.accent } as CSSProperties) : undefined}
      onSubmit={submit}
      noValidate
    >
      <Help docs={form.docs} />
      {usage && (
        <details className="yf-usage">
          <summary>When to use this</summary>
          {USAGE.map(
            ([key, title]) =>
              usage[key] && (
                <div key={key}>
                  <strong>{title}</strong>
                  <ul>
                    {usage[key].map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          {usage.outcome && <p>Outcome: {usage.outcome}</p>}
        </details>
      )}
      {groups.map((group) =>
        group.name ? (
          <fieldset key={group.fields[0]!.name}>
            <legend>{group.name}</legend>
            {group.fields.map(row)}
          </fieldset>
        ) : (
          group.fields.map(row)
        ),
      )}
      <div role="status" className="yf-notice">
        {cleared.join('. ')}
      </div>
      {confirmation && (
        <div className="yf-confirm">
          <p>{confirmation.message}</p>
          {confirmation.acknowledge && (
            <label>
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />{' '}
              {confirmation.acknowledge}
            </label>
          )}
          {submitted && unconfirmed && <p className="yf-error">Tick the box to continue</p>}
        </div>
      )}
      {failure && (
        <p role="alert" className="yf-error">
          {failure}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {pending ? 'Submitting…' : (submitLabel ?? form.submitLabel ?? 'Submit')}
      </button>
    </form>
  );
}
