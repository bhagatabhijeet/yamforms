# Using YamForms

YamForms compiles a GitHub Actions workflow into a form, validates what the user enters, and returns the `inputs` to send to GitHub.

It does not yet render the form, sign users in or call GitHub for you.

## Install

The packages are not on npm yet. Build them from a clone, with Node.js 24:

```sh
corepack pnpm install
corepack pnpm build
node examples/demo.mjs
```

## 1. Annotate your workflow

Put one `# @form` line, containing JSON, directly above an input name. An input without one still appears in the form, with its native type and options.

```yaml
on:
  workflow_dispatch:
    inputs:
      # @form {"label": "Release notes", "widget": "textarea", "minLength": 10}
      notes:
        type: string
```

| Key | Applies to | Meaning |
|---|---|---|
| `label`, `placeholder` | all | Display text |
| `widget` | string | `input` or `textarea` |
| `pattern`, `patternError` | string | [RE2](https://github.com/google/re2/wiki/Syntax) expression and its message. Lookarounds and backreferences are not supported. |
| `minLength`, `maxLength` | string | Length bounds |
| `min`, `max` | number | Value bounds |
| `showIf` | all | Show the field only when the rule is true |
| `requiredIf` | all | Require the field when the rule is true |
| `forbiddenIf` | all | Disallow a value when the rule is true |
| `optionsWhen` | choice | Narrow the options by another field's value |

### Rules

A rule names another input and uses exactly one operator:

```json
{"field": "env", "equals": "prod"}
{"field": "env", "notEquals": "dev"}
{"field": "env", "in": ["staging", "prod"]}
```

### Dependent dropdowns

List every option in the native `options`, then narrow them:

```json
{"optionsWhen": {"field": "env", "map": {"dev": ["us-east-1"], "prod": ["us-east-1", "eu-west-1"]}}}
```

A value of `env` with no entry in `map` leaves all options available.

## 2. Compile

```ts
import { compileWorkflow } from '@yamforms/github-actions';

const { form, errors, warnings } = compileWorkflow(yamlText);
```

Do not dispatch a form that has `errors`. `warnings` are safe to show and continue.

## 3. Drive the form

```ts
import { isRequired, isVisible, optionsFor } from '@yamforms/core';

const values = { env: 'prod' };

for (const field of form.fields) {
  if (!isVisible(form, field, values)) continue;
  const required = isRequired(form, field, values);
  const options = optionsFor(form, field, values);
  // render the field
}
```

When a selected option is no longer in `optionsFor`, clear it and tell the user.

## 4. Validate and dispatch

```ts
import { validate } from '@yamforms/core';

const result = validate(form, values);

if (!result.ok) {
  console.log(result.errors); // { ticket: 'Change ticket is required' }
} else {
  await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    body: JSON.stringify({ ref, inputs: result.inputs }),
  });
}
```

Run this on a server. Never put a token in a public web page.

## Things to know

- **Rules are not enforced by GitHub.** Runs started from the Actions tab or the API skip them. Check anything critical inside the workflow too.
- **Hidden fields are not sent**, so GitHub applies their native default.
- **A field with `showIf` cannot be `required: true` without a default.** Use `requiredIf`.
- **`environment` inputs** are not checked against the repository's environments yet.
- **Pass inputs to scripts through `env:`**, not `${{ inputs.x }}` inside `run:`, to avoid shell injection.
