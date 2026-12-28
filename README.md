# YamForms

[![CI](https://github.com/bhagatabhijeet/yamforms/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/bhagatabhijeet/yamforms/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Status: early development](https://img.shields.io/badge/status-early%20development-orange)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)

**An open-source framework for transforming YAML into beautiful, interactive forms with dynamic fields, validation, and themes.**

The first source is GitHub Actions: YamForms reads a `workflow_dispatch` workflow and builds a form from it. Think Swagger UI, for workflows.

![Design preview of the Deploy Service form for dev and prod](docs/assets/demo-form.svg)

*Design preview. The form renderer is not built yet; the compiler and validation behind it work today.*

## From YAML to form

Your workflow stays the only definition of the inputs. A `# @form` comment adds the rest, and GitHub ignores it.

```yaml
on:
  workflow_dispatch:
    inputs:
      # @form {"label": "Environment"}
      env:
        type: choice
        options: [dev, prod]
        default: dev
        required: true

      # @form {"label": "Region", "optionsWhen": {"field": "env", "map": {"dev": ["us-east-1"], "prod": ["us-east-1", "eu-west-1"]}}}
      region:
        type: choice
        options: [us-east-1, eu-west-1]
        default: us-east-1
        required: true

      # @form {"label": "Change ticket", "showIf": {"field": "env", "equals": "prod"}, "requiredIf": {"field": "env", "equals": "prod"}, "pattern": "^CHG-[0-9]{4}$"}
      ticket:
        type: string
        required: false
```

## Features

- **No second schema.** Names, types, options and defaults come from the workflow.
- **Dependent dropdowns** with `optionsWhen`.
- **Conditional fields** with `showIf`, `requiredIf` and `forbiddenIf`.
- **Validation** with patterns, lengths and ranges, using the same code in browser and server.
- **Mistakes are reported** when the workflow is compiled: misspelled keys, unknown fields, circular rules.

## Try it

You need Node.js 24. The packages are not on npm yet.

```sh
git clone https://github.com/bhagatabhijeet/yamforms.git
cd yamforms
corepack pnpm install
corepack pnpm test
node examples/demo.mjs
```

## Packages

| Package | Purpose | Status |
|---|---|---|
| [`@yamforms/core`](packages/core) | Form model, rules and validation | Working |
| [`@yamforms/github-actions`](packages/github-actions) | Workflow file to form | Working |
| `@yamforms/react` | Form renderer and themes | Planned |
| `@yamforms/cli` | Lint annotations in pull requests | Planned |

## Documentation

- [Usage guide](docs/usage.md)
- [Specification](SPEC.md)
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE)
