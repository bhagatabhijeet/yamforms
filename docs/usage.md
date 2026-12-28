# Using YamForms

YamForms compiles a GitHub Actions workflow into a form, validates what the user enters, and returns the `inputs` to send to GitHub.

It does not sign users in or call GitHub for you.

## Install

The packages are not on npm yet. Build them from a clone, with Node.js 24:

```sh
corepack pnpm install
corepack pnpm build
node examples/demo.mjs
corepack pnpm playground
```

The playground compiles the YAML you type and shows the form and the payload. It sends nothing to GitHub.

## 1. Annotate your workflow

Each annotation is one comment line containing JSON. An input without any still appears in the form, with its native type and options.

```yaml
on:
  # @usage {"when": ["Publishing a release"]}
  workflow_dispatch:
    inputs:
      # @form {"label": "Release notes", "widget": "textarea"}
      # @validate {"minLength": 10}
      notes:
        type: string
```

Above an input:

| Annotation | Use it for |
|---|---|
| `@form` | `label`, `placeholder`, `widget`, `group`, `showIf` |
| `@validate` | `required`, `requiredIf`, `forbiddenIf`, `pattern`, `patternError`, lengths and ranges |
| `@options` | `dependsOn` and `map`, for dependent dropdowns |
| `@docs` | `help`, `example`, `links` |

Above `workflow_dispatch:`:

| Annotation | Use it for |
|---|---|
| `@usage` | `when`, `prerequisites`, `notFor`, `outcome` |
| `@docs` | `summary`, `links` |
| `@theme` | `preset`, `mode`, `density`, `accent` |
| `@confirm` | `message`, `acknowledge`, `when` |

[The specification](../SPEC.md#3-annotations) lists every value.

`pattern` uses [RE2 syntax](https://github.com/google/re2/wiki/Syntax), without lookarounds or backreferences.

### Rules

A rule names another input and uses exactly one operator:

```json
{"field": "env", "equals": "prod"}
{"field": "env", "notEquals": "dev"}
{"field": "env", "in": ["staging", "prod"]}
```

### Dependent dropdowns

List every option in the native `options`, then narrow them:

```yaml
# @options {"dependsOn": "env", "map": {"dev": ["us-east-1"], "prod": ["us-east-1", "eu-west-1"]}}
```

A value of `env` with no entry in `map` leaves all options available.

## 2. Compile

```ts
import { compileWorkflow } from '@yamforms/github-actions';

const { form, errors, warnings } = compileWorkflow(yamlText);
```

Do not dispatch a form that has `errors`. `warnings` are safe to show and continue.

## 3. Render the form

```tsx
import { YamForm } from '@yamforms/react';
import '@yamforms/react/styles.css';

<YamForm form={form} theme="indigo" onSubmit={(inputs) => sendToYourServer(inputs)} />;
```

The component applies the rules, clears selections that are no longer allowed and calls `onSubmit` only with valid inputs. The `theme` and `mode` props override `@theme`.

### Without React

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

On your server, compile the workflow again and validate what the browser sent before dispatching.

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
