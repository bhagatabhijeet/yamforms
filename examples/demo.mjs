// Run from the repository root after building: node examples/demo.mjs
import { readFileSync } from 'node:fs';
import { optionsFor, validate } from '../packages/core/dist/index.js';
import { compileWorkflow } from '../packages/github-actions/dist/index.js';

const source = readFileSync(new URL('./deploy-service.yml', import.meta.url), 'utf8');
const { form, errors } = compileWorkflow(source);
if (errors.length > 0) throw new Error(errors.join('\n'));

const region = form.fields.find((field) => field.name === 'region');

for (const values of [{ env: 'dev' }, { env: 'prod', ticket: 'oops' }, { env: 'prod', ticket: 'CHG-4821' }]) {
  console.log('\nvalues: ', JSON.stringify(values));
  console.log('regions:', optionsFor(form, region, values).join(', '));
  console.log('result: ', JSON.stringify(validate(form, values)));
}
