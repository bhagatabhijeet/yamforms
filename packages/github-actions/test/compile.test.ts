import { readFileSync } from 'node:fs';
import { optionsFor, validate } from '@yamforms/core';
import { describe, expect, it } from 'vitest';
import { compileWorkflow } from '../src/index.js';

const spec = readFileSync(new URL('../../../SPEC.md', import.meta.url), 'utf8');
const example = spec.split('```yaml')[1]!.split('```')[0]!;

const workflow = (inputs: string) => `on:\n  workflow_dispatch:\n    inputs:\n${inputs}`;
const errorsFor = (inputs: string) => compileWorkflow(workflow(inputs)).errors.join('\n');

describe('the example in SPEC.md', () => {
  const { form, errors, warnings } = compileWorkflow(example);
  const region = form.fields[1]!;

  it('compiles with every annotation, including the first', () => {
    expect([errors, warnings]).toEqual([[], []]);
    expect(form.fields.map((f) => f.form.label)).toEqual(['Environment', 'Region', 'Change ticket']);
  });

  it('works with CRLF line endings', () => {
    expect(compileWorkflow(example.replace(/\r?\n/g, '\r\n')).form).toEqual(form);
  });

  it('narrows options by another field', () => {
    expect(optionsFor(form, region, { env: 'dev' })).toEqual(['us-east-1']);
    expect(optionsFor(form, region, { env: 'prod' })).toEqual(['us-east-1', 'eu-west-1']);
  });

  it('omits hidden fields', () => {
    expect(validate(form, { env: 'dev', ticket: 'junk' })).toEqual({
      ok: true,
      inputs: { env: 'dev', region: 'us-east-1' },
    });
  });

  it('applies conditional rules', () => {
    expect(validate(form, { env: 'prod' })).toMatchObject({ errors: { ticket: 'Change ticket is required' } });
    expect(validate(form, { env: 'prod', ticket: 'x' })).toMatchObject({ errors: { ticket: 'Use the format CHG-1234' } });
    expect(validate(form, { env: 'prod', ticket: 'CHG-4821' }).ok).toBe(true);
  });

  it('rejects filtered options and unknown inputs', () => {
    expect(validate(form, { env: 'dev', region: 'eu-west-1', extra: '1' })).toMatchObject({
      ok: false,
      errors: { region: expect.any(String), extra: expect.any(String) },
    });
  });
});

describe('compile errors', () => {
  it.each([
    ['bad JSON', '      # @form {oops}\n      a: {type: string}\n', 'not valid JSON'],
    ['unknown key', '      # @form {"lable": "A"}\n      a: {type: string}\n', 'unknown key'],
    ['wrong type', '      # @validate {"min": 1}\n      a: {type: string}\n', 'does not apply'],
    ['unknown field', '      # @form {"showIf": {"field": "b", "equals": "x"}}\n      a: {type: string}\n', 'unknown input'],
    ['misspelled name', '      # @validte {"required": true}\n      a: {type: string}\n', 'not allowed here'],
    ['planned name', '      # @secret {}\n      a: {type: string}\n', 'not supported yet'],
    ['key in the wrong annotation', '      # @form {"pattern": "a"}\n      a: {type: string}\n', 'unknown key'],
    ['half an @options', '      # @options {"map": {}}\n      a: {type: choice}\n', 'needs both'],
    ['detached', '      a:\n        # @form {"label": "A"}\n        type: string\n', 'not attached'],
    ['hidden and required', '      b: {type: boolean}\n      # @form {"showIf": {"field": "b", "equals": true}}\n      a: {type: string, required: true}\n', 'must not be required'],
    ['cycle', '      # @form {"showIf": {"field": "b", "equals": "x"}}\n      a: {type: string}\n      # @form {"showIf": {"field": "a", "equals": "x"}}\n      b: {type: string}\n', 'circular'],
  ])('%s', (_, inputs, message) => {
    expect(errorsFor(inputs)).toContain(message);
  });

  it('warns about stale options', () => {
    const { warnings } = compileWorkflow(workflow(
      '      a: {type: string}\n      # @options {"dependsOn": "a", "map": {"x": ["gone"]}}\n      b: {type: choice, options: [y]}\n',
    ));
    expect(warnings[0]).toContain('gone');
  });

  const above = (line: string) => compileWorkflow(`on:\n  ${line}\n  workflow_dispatch:\n`);

  it('rejects unsafe links and unreadable accents', () => {
    expect(above('# @docs {"links": [{"label": "x", "url": "javascript:alert(1)"}]}').errors[0]).toContain('links');
    expect(above('# @theme {"accent": "#ffff00"}').errors[0]).toContain('accent');
    expect(above('# @theme {"accent": "#4f46e5"}').errors).toEqual([]);
  });

  it('reads workflow annotations', () => {
    const { form, errors } = compileWorkflow(example);
    expect(errors).toEqual([]);
    expect(form.usage?.when).toEqual(['Releasing a tested build']);
    expect(form.confirm?.when).toEqual({ field: 'env', equals: 'prod' });
    expect(form.fields[2]!.docs?.help).toContain('change record');
  });

  it('ignores other @ comments and script text', () => {
    expect(compileWorkflow('# @author me\non: workflow_dispatch\njobs:\n  a:\n    steps:\n      - run: |\n          # @form {}\n').errors).toEqual([]);
  });
});
