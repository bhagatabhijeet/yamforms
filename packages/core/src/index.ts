import { RE2JS } from 're2js';

export type Value = string | boolean | number;
export type Values = Record<string, Value | undefined>;

export interface Predicate {
  field: string;
  equals?: Value;
  notEquals?: Value;
  in?: Value[];
}

export interface Docs {
  summary?: string;
  help?: string;
  example?: string;
  links?: { label: string; url: string }[];
}

export interface Usage {
  when?: string[];
  prerequisites?: string[];
  notFor?: string[];
  outcome?: string;
}

export interface ThemeSettings {
  preset?: 'indigo' | 'emerald' | 'sunset';
  mode?: 'dark' | 'light';
  density?: 'comfortable' | 'compact';
  /** A #rrggbb colour. */
  accent?: string;
}

export interface Confirmation {
  message: string;
  /** Text of a checkbox the user must tick. */
  acknowledge?: string;
  when?: Predicate;
}

/** The rules for one field, merged from its annotations. */
export interface Annotation {
  label?: string;
  placeholder?: string;
  widget?: 'input' | 'textarea';
  group?: string;
  /** Required by the form, whatever the native YAML says. */
  required?: boolean;
  pattern?: string;
  patternError?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  showIf?: Predicate;
  requiredIf?: Predicate;
  forbiddenIf?: Predicate;
  optionsWhen?: { field: string; map: Record<string, string[]> };
}

export type FieldType = 'string' | 'choice' | 'boolean' | 'number' | 'environment';

export interface Field {
  name: string;
  type: FieldType;
  description?: string;
  required: boolean;
  default?: Value;
  options: string[];
  form: Annotation;
  docs?: Docs;
}

/** A compiled form. Compilers must reject circular field references. */
export interface Form {
  fields: Field[];
  /** Button text. The source of the form sets it. */
  submitLabel?: string;
  docs?: Docs;
  usage?: Usage;
  theme?: ThemeSettings;
  confirm?: Confirmation;
}

export type ValidationResult =
  | { ok: true; inputs: Record<string, string> }
  | { ok: false; errors: Record<string, string> };

const valueOf = (field: Field, values: Values): Value | undefined =>
  values[field.name] ?? field.default;

function matches(form: Form, values: Values, rule: Predicate): boolean {
  const target = form.fields.find((f) => f.name === rule.field);
  if (!target || !isVisible(form, target, values)) return false;
  const current = String(valueOf(target, values) ?? '');
  if (rule.in) return rule.in.some((v) => String(v) === current);
  if (rule.notEquals !== undefined) return String(rule.notEquals) !== current;
  return String(rule.equals) === current;
}

export function isVisible(form: Form, field: Field, values: Values): boolean {
  return !field.form.showIf || matches(form, values, field.form.showIf);
}

export function isRequired(form: Form, field: Field, values: Values): boolean {
  const { requiredIf, forbiddenIf } = field.form;
  if (forbiddenIf && matches(form, values, forbiddenIf)) return false;
  return field.required || field.form.required === true || (!!requiredIf && matches(form, values, requiredIf));
}

/** The confirmation that applies to the current values, if any. */
export function confirmationFor(form: Form, values: Values): Confirmation | undefined {
  const { confirm } = form;
  return confirm && (!confirm.when || matches(form, values, confirm.when)) ? confirm : undefined;
}

/** The options a choice field offers for the current values. */
export function optionsFor(form: Form, field: Field, values: Values): string[] {
  const rule = field.form.optionsWhen;
  if (!rule) return field.options;
  const source = form.fields.find((f) => f.name === rule.field);
  if (!source || !isVisible(form, source, values)) return field.options;
  const key = String(valueOf(source, values) ?? '');
  if (!Object.hasOwn(rule.map, key)) return field.options;
  return field.options.filter((option) => rule.map[key]!.includes(option));
}

function check(form: Form, field: Field, values: Values): string | undefined {
  const { form: rules, type } = field;
  const label = rules.label ?? field.name;
  const value = valueOf(field, values);
  const empty = value === undefined || String(value).trim() === '';

  if (rules.forbiddenIf && matches(form, values, rules.forbiddenIf)) {
    const set = type === 'boolean' ? String(value) === 'true' : !empty;
    return set ? `${label} is not allowed with the current selection` : undefined;
  }
  if (empty) return isRequired(form, field, values) ? `${label} is required` : undefined;

  const text = String(value);
  if (type === 'boolean' && text !== 'true' && text !== 'false') {
    return `${label} must be true or false`;
  }
  if (type === 'number') {
    const n = Number(text);
    if (!Number.isFinite(n)) return `${label} must be a number`;
    if (rules.min !== undefined && n < rules.min) return `${label} must be at least ${rules.min}`;
    if (rules.max !== undefined && n > rules.max) return `${label} must be at most ${rules.max}`;
  }
  if (type === 'choice' && !optionsFor(form, field, values).includes(text)) {
    return `${label} must be one of: ${optionsFor(form, field, values).join(', ')}`;
  }
  if (rules.minLength !== undefined && text.length < rules.minLength) {
    return `${label} must be at least ${rules.minLength} characters`;
  }
  if (rules.maxLength !== undefined && text.length > rules.maxLength) {
    return `${label} must be at most ${rules.maxLength} characters`;
  }
  if (rules.pattern && !RE2JS.compile(rules.pattern).matcher(text).find()) {
    return rules.patternError ?? `${label} has the wrong format`;
  }
  return undefined;
}

/** Validates values and returns the string map to dispatch. Run it on the client and the server. */
export function validate(form: Form, values: Values): ValidationResult {
  const errors = new Map<string, string>();
  const inputs = new Map<string, string>();

  for (const name of Object.keys(values)) {
    if (!form.fields.some((f) => f.name === name)) errors.set(name, `Unknown input "${name}"`);
  }
  for (const field of form.fields) {
    if (!isVisible(form, field, values)) continue;
    const error = check(form, field, values);
    const value = valueOf(field, values);
    if (error) errors.set(field.name, error);
    else if (value !== undefined) {
      // An empty string is only meaningful for text inputs.
      if (value !== '' || field.type === 'string') inputs.set(field.name, String(value));
    }
  }

  return errors.size > 0
    ? { ok: false, errors: Object.fromEntries(errors) }
    : { ok: true, inputs: Object.fromEntries(inputs) };
}
