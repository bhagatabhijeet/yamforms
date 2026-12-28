import type { Annotation, Confirmation, Docs, Field, FieldType, Form, Predicate, ThemeSettings, Usage, Value } from '@yamforms/core';
import { RE2JS } from 're2js';
import { isMap, isScalar, parseDocument, visit } from 'yaml';

export interface CompileResult {
  form: Form;
  /** A form with errors must not be dispatched. */
  errors: string[];
  warnings: string[];
}

const MAX_INPUTS = 25;
const TYPES: FieldType[] = ['string', 'choice', 'boolean', 'number', 'environment'];
const ANNOTATION = /^\s*#\s*@([\w-]+)\s*(.*)$/;
const PLANNED = ['access', 'run', 'preset', 'secret', 'audit', 'deprecated'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown) => typeof v === 'number';
const isTexts = (v: unknown) => Array.isArray(v) && v.every(isText);
const isValue = (v: unknown): v is Value => ['string', 'number', 'boolean'].includes(typeof v);
const oneOf = (...allowed: string[]) => (v: unknown) => isText(v) && allowed.includes(v);

const isPredicate = (v: unknown): v is Predicate => {
  if (!isObject(v) || !isText(v.field)) return false;
  const ops = Object.keys(v).filter((k) => k !== 'field');
  if (ops.length !== 1) return false;
  if (ops[0] === 'in') return Array.isArray(v.in) && v.in.every(isValue);
  return (ops[0] === 'equals' || ops[0] === 'notEquals') && isValue(v[ops[0]]);
};

// Only web links, so a workflow cannot smuggle in a `javascript:` URL.
const isLinks = (v: unknown) =>
  Array.isArray(v) &&
  v.every((l) => isObject(l) && isText(l.label) && isText(l.url) && /^https?:\/\//i.test(l.url));

/** White button text needs a 4.5:1 contrast ratio against the accent. */
const isAccent = (v: unknown) => {
  if (!isText(v) || !/^#[0-9a-f]{6}$/i.test(v)) return false;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5;
};

/** A key: how to check its value, and which input types accept it. */
type Rule = [(v: unknown) => boolean, FieldType[]?];
type Keys = Record<string, Rule>;

const DOCS: Keys = { summary: [isText], help: [isText], example: [isText], links: [isLinks] };

const FIELD: Record<string, Keys> = {
  form: {
    label: [isText],
    placeholder: [isText],
    widget: [oneOf('input', 'textarea'), ['string']],
    group: [isText],
    showIf: [isPredicate],
  },
  validate: {
    required: [(v) => typeof v === 'boolean'],
    requiredIf: [isPredicate],
    forbiddenIf: [isPredicate],
    pattern: [isText, ['string']],
    patternError: [isText, ['string']],
    minLength: [isNumber, ['string']],
    maxLength: [isNumber, ['string']],
    min: [isNumber, ['number']],
    max: [isNumber, ['number']],
  },
  options: {
    dependsOn: [isText, ['choice']],
    map: [(v) => isObject(v) && Object.values(v).every(isTexts), ['choice']],
  },
  docs: DOCS,
};

const WORKFLOW: Record<string, Keys> = {
  usage: { when: [isTexts], prerequisites: [isTexts], notFor: [isTexts], outcome: [isText] },
  theme: {
    preset: [oneOf('indigo', 'emerald', 'sunset')],
    mode: [oneOf('dark', 'light')],
    density: [oneOf('comfortable', 'compact')],
    accent: [isAccent],
  },
  confirm: { message: [isText], acknowledge: [isText], when: [isPredicate] },
  docs: DOCS,
};

function references(field: Field): string[] {
  const { showIf, requiredIf, forbiddenIf, optionsWhen } = field.form;
  return [showIf, requiredIf, forbiddenIf, optionsWhen].flatMap((r) => (r ? [r.field] : []));
}

export function compileWorkflow(source: string): CompileResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fields: Field[] = [];
  const compiled: Form = { fields, submitLabel: 'Run workflow' };
  const result = { form: compiled, errors, warnings };

  const doc = parseDocument(source);
  if (doc.errors.length > 0) {
    errors.push(...doc.errors.map((e) => e.message));
    return result;
  }

  const lines = source.split(/\r?\n/);
  const lineAt = (offset: number) => source.slice(0, offset).split('\n').length - 1;

  // Line numbers of every annotation comment. Text inside block scalars is not a comment.
  // Other `@word` comments are left alone unless they carry JSON, which suggests a typo.
  const known = [...Object.keys(FIELD), ...Object.keys(WORKFLOW), ...PLANNED];
  const unused = new Set(
    lines.flatMap((line, i) => {
      const match = line.match(ANNOTATION);
      return match && (known.includes(match[1]!) || match[2]!.startsWith('{')) ? [i] : [];
    }),
  );
  visit(doc, {
    Scalar(_, node) {
      if (node.type !== 'BLOCK_LITERAL' && node.type !== 'BLOCK_FOLDED') return;
      const [start, , end] = node.range!;
      for (let i = lineAt(start) + 1; i < lineAt(end); i++) unused.delete(i);
    },
  });

  /** Parses the annotations in the comment block directly above a key. */
  function annotations(offset: number, owner: string, allowed: Record<string, Keys>, type?: FieldType) {
    const found: Record<string, Record<string, unknown>> = {};
    for (let i = lineAt(offset) - 1; i >= 0 && /^\s*(#.*)?$/.test(lines[i]!); i--) {
      if (!unused.delete(i)) continue;
      const [, kind, json] = lines[i]!.match(ANNOTATION)!;
      const at = `${owner}: @${kind}`;
      const keys = Object.hasOwn(allowed, kind!) ? allowed[kind!]! : undefined;
      if (!keys) {
        if (PLANNED.includes(kind!)) errors.push(`${at} is planned but not supported yet`);
        else errors.push(`${at} is not allowed here`);
        continue;
      }
      if (found[kind!]) errors.push(`${at} appears more than once`);
      let parsed: unknown;
      try {
        parsed = JSON.parse(json!);
      } catch {
        errors.push(`${at} is not valid JSON`);
        continue;
      }
      if (!isObject(parsed)) {
        errors.push(`${at} must be an object`);
        continue;
      }
      const clean: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(parsed)) {
        const rule = Object.hasOwn(keys, key) ? keys[key] : undefined;
        if (!rule) errors.push(`${at}: unknown key "${key}"`);
        else if (!rule[0](value)) errors.push(`${at}: invalid value for "${key}"`);
        else if (type && rule[1] && !rule[1].includes(type)) errors.push(`${at}: "${key}" does not apply to ${type}`);
        else clean[key] = value;
      }
      found[kind!] = clean;
    }
    return found;
  }

  const on = doc.get('on', true);
  const dispatch = isMap(on)
    ? on.items.find((p) => isScalar(p.key) && p.key.value === 'workflow_dispatch')
    : undefined;
  if (dispatch && isScalar(dispatch.key)) {
    const found = annotations(dispatch.key.range![0], 'workflow', WORKFLOW);
    compiled.usage = found.usage as Usage | undefined;
    compiled.docs = found.docs as Docs | undefined;
    compiled.theme = found.theme as ThemeSettings | undefined;
    if (found.confirm && !found.confirm.message) errors.push('workflow: @confirm needs a message');
    else compiled.confirm = found.confirm as Confirmation | undefined;
  }

  const inputs = doc.getIn(['on', 'workflow_dispatch', 'inputs'], true);
  for (const pair of isMap(inputs) ? inputs.items : []) {
    if (!isScalar(pair.key)) continue;
    const name = String(pair.key.value);
    const spec: unknown = isMap(pair.value) ? pair.value.toJS(doc) : {};
    const native = isObject(spec) ? spec : {};

    const type = (native.type ?? 'string') as FieldType;
    if (!TYPES.includes(type)) errors.push(`${name}: unsupported type "${String(type)}"`);

    const found = annotations(pair.key.range![0], name, FIELD, type);
    const form: Record<string, unknown> = { ...found.form, ...found.validate };
    if (found.options) {
      const { dependsOn, map } = found.options;
      if (dependsOn && map) form.optionsWhen = { field: dependsOn, map };
      else errors.push(`${name}: @options needs both "dependsOn" and "map"`);
    }

    fields.push({
      name,
      type,
      description: isValue(native.description) ? String(native.description) : undefined,
      required: native.required === true,
      default: isValue(native.default) ? native.default : undefined,
      options: Array.isArray(native.options) ? native.options.map(String) : [],
      form: form as Annotation,
      docs: found.docs as Docs | undefined,
    });
  }

  for (const i of unused) {
    errors.push(`line ${i + 1}: @${lines[i]!.match(ANNOTATION)![1]} is not attached to anything`);
  }
  if (fields.length > MAX_INPUTS) errors.push(`GitHub allows at most ${MAX_INPUTS} inputs`);

  const byName = new Map(fields.map((f) => [f.name, f]));
  for (const field of fields) {
    const { name, form } = field;
    for (const ref of references(field)) {
      if (!byName.has(ref)) errors.push(`${name}: refers to unknown input "${ref}"`);
    }
    if (form.showIf && field.required && field.default === undefined) {
      errors.push(`${name}: has showIf, so it must not be required without a default`);
    }
    if (form.pattern !== undefined) {
      try {
        RE2JS.compile(form.pattern);
      } catch {
        errors.push(`${name}: invalid or unsupported pattern`);
      }
    }
    for (const [key, list] of Object.entries(form.optionsWhen?.map ?? {})) {
      const stale = list.filter((option) => !field.options.includes(option));
      if (stale.length > 0) warnings.push(`${name}: optionsWhen "${key}" lists missing options: ${stale.join(', ')}`);
    }
  }

  const confirmField = compiled.confirm?.when?.field;
  if (confirmField && !byName.has(confirmField)) errors.push(`@confirm refers to unknown input "${confirmField}"`);
  const done = new Set<string>();
  const walk = (name: string, path: string[]) => {
    const field = byName.get(name);
    if (!field || done.has(name)) return;
    if (path.includes(name)) {
      errors.push(`circular reference: ${[...path, name].join(' -> ')}`);
      return;
    }
    for (const ref of references(field)) walk(ref, [...path, name]);
    done.add(name);
  };
  for (const field of fields) walk(field.name, []);

  // Rule evaluation would not terminate on a cycle, so return no fields.
  if (errors.some((e) => e.startsWith('circular'))) fields.length = 0;

  return result;
}
