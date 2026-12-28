import type { Annotation, Field, FieldType, Form, Predicate, Value } from '@yamforms/core';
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
const ANNOTATION = /^\s*#\s*@form\s+(.*)$/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown) => typeof v === 'string';
const isNumber = (v: unknown) => typeof v === 'number';
const isValue = (v: unknown): v is Value => ['string', 'number', 'boolean'].includes(typeof v);

const isPredicate = (v: unknown): v is Predicate => {
  if (!isObject(v) || typeof v.field !== 'string') return false;
  const ops = Object.keys(v).filter((k) => k !== 'field');
  if (ops.length !== 1) return false;
  if (ops[0] === 'in') return Array.isArray(v.in) && v.in.every(isValue);
  return (ops[0] === 'equals' || ops[0] === 'notEquals') && isValue(v[ops[0]]);
};

/** Each annotation key: how to check its value, and which input types accept it. */
const KEYS: Record<keyof Annotation, [(v: unknown) => boolean, FieldType[]?]> = {
  label: [isText],
  placeholder: [isText],
  widget: [(v) => v === 'input' || v === 'textarea', ['string']],
  pattern: [isText, ['string']],
  patternError: [isText, ['string']],
  minLength: [isNumber, ['string']],
  maxLength: [isNumber, ['string']],
  min: [isNumber, ['number']],
  max: [isNumber, ['number']],
  showIf: [isPredicate],
  requiredIf: [isPredicate],
  forbiddenIf: [isPredicate],
  optionsWhen: [
    (v) =>
      isObject(v) &&
      typeof v.field === 'string' &&
      isObject(v.map) &&
      Object.values(v.map).every((list) => Array.isArray(list) && list.every(isText)),
    ['choice'],
  ],
};

function references(field: Field): string[] {
  const { showIf, requiredIf, forbiddenIf, optionsWhen } = field.form;
  return [showIf, requiredIf, forbiddenIf, optionsWhen].flatMap((r) => (r ? [r.field] : []));
}

export function compileWorkflow(source: string): CompileResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fields: Field[] = [];
  const result = { form: { fields }, errors, warnings };

  const doc = parseDocument(source);
  if (doc.errors.length > 0) {
    errors.push(...doc.errors.map((e) => e.message));
    return result;
  }

  const lines = source.split(/\r?\n/);
  const lineAt = (offset: number) => source.slice(0, offset).split('\n').length - 1;

  // Line numbers of every annotation comment. Text inside block scalars is not a comment.
  const unused = new Set(lines.flatMap((line, i) => (ANNOTATION.test(line) ? [i] : [])));
  visit(doc, {
    Scalar(_, node) {
      if (node.type !== 'BLOCK_LITERAL' && node.type !== 'BLOCK_FOLDED') return;
      const [start, , end] = node.range!;
      for (let i = lineAt(start) + 1; i < lineAt(end); i++) unused.delete(i);
    },
  });

  const inputs = doc.getIn(['on', 'workflow_dispatch', 'inputs'], true);
  for (const pair of isMap(inputs) ? inputs.items : []) {
    if (!isScalar(pair.key)) continue;
    const name = String(pair.key.value);
    const spec: unknown = isMap(pair.value) ? pair.value.toJS(doc) : {};
    const native = isObject(spec) ? spec : {};

    const type = (native.type ?? 'string') as FieldType;
    if (!TYPES.includes(type)) errors.push(`${name}: unsupported type "${String(type)}"`);

    // Read the comment block directly above the input name.
    const found: string[] = [];
    for (let i = lineAt(pair.key.range![0]) - 1; i >= 0 && /^\s*(#.*)?$/.test(lines[i]!); i--) {
      const match = lines[i]!.match(ANNOTATION);
      if (!match) continue;
      found.push(match[1]!);
      unused.delete(i);
    }
    if (found.length > 1) errors.push(`${name}: more than one @form annotation`);

    const form: Record<string, unknown> = {};
    if (found[0] !== undefined) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(found[0]);
      } catch {
        errors.push(`${name}: @form is not valid JSON`);
      }
      if (parsed !== undefined && !isObject(parsed)) errors.push(`${name}: @form must be an object`);
      for (const [key, value] of Object.entries(isObject(parsed) ? parsed : {})) {
        const rule = Object.hasOwn(KEYS, key) ? KEYS[key as keyof Annotation] : undefined;
        if (!rule) errors.push(`${name}: unknown key "${key}"`);
        else if (!rule[0](value)) errors.push(`${name}: invalid value for "${key}"`);
        else if (rule[1] && !rule[1].includes(type)) errors.push(`${name}: "${key}" does not apply to ${type}`);
        else form[key] = value;
      }
    }

    fields.push({
      name,
      type,
      description: isValue(native.description) ? String(native.description) : undefined,
      required: native.required === true,
      default: isValue(native.default) ? native.default : undefined,
      options: Array.isArray(native.options) ? native.options.map(String) : [],
      form: form as Annotation,
    });
  }

  for (const i of unused) errors.push(`line ${i + 1}: @form is not attached to an input`);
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
