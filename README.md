<p align="center">
  <img src="docs/assets/logo.jpg" alt="YamForms: YAML to beautiful forms" width="420">
</p>

# YamForms

[![CI](https://github.com/bhagatabhijeet/yamforms/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/bhagatabhijeet/yamforms/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Status: early development](https://img.shields.io/badge/status-early%20development-orange)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)

**An open-source framework for transforming YAML into beautiful, interactive forms with dynamic fields, validation, and themes.**

The first source is GitHub Actions: YamForms reads a `workflow_dispatch` workflow and builds a form from it. Think Swagger UI, for workflows.

![Design preview of the Deploy Service form for dev and prod](docs/assets/demo-form.svg)

*Design mock-up in two states. To use the working React renderer, run the [playground](#try-it).*

## From YAML to form

Your workflow stays the only definition of the inputs. `# @` comments add the rest, and GitHub ignores them.

```yaml
on:
  # @docs {"summary": "Deploys the service to one region."}
  # @usage {"when": ["Releasing a tested build"], "prerequisites": ["The build passed CI"], "outcome": "The service runs in the chosen region."}
  # @theme {"preset": "indigo"}
  # @confirm {"message": "This changes production.", "acknowledge": "I have checked the change window", "when": {"field": "env", "equals": "prod"}}
  workflow_dispatch:
    inputs:
      # @form {"label": "Environment", "group": "Target"}
      env:
        type: choice
        options: [dev, prod]
        default: dev
        required: true

      # @form {"label": "Region", "group": "Target"}
      # @options {"dependsOn": "env", "map": {"dev": ["us-east-1"], "prod": ["us-east-1", "eu-west-1"]}}
      region:
        type: choice
        options: [us-east-1, eu-west-1]
        default: us-east-1
        required: true

      # @form {"label": "Change ticket", "placeholder": "CHG-1234", "showIf": {"field": "env", "equals": "prod"}}
      # @validate {"required": true, "pattern": "^CHG-[0-9]{4}$", "patternError": "Use the format CHG-1234"}
      # @docs {"help": "The approved change record for this release."}
      ticket:
        type: string
        required: false
```

## Features

- **No second schema.** Names, types, options and defaults come from the workflow.
- **Dependent dropdowns** with `@options`.
- **Conditional fields** with `showIf`, `requiredIf` and `forbiddenIf`.
- **Validation** with patterns, lengths and ranges, using the same code in browser and server.
- **Guidance in the form** with `@usage`, `@docs` and `@confirm`, and a look set by `@theme`.
- **Mistakes are reported** when the workflow is compiled: misspelled keys, unknown fields, circular rules.

## Try it

You need Node.js 24. The packages are not on npm yet.

```sh
git clone https://github.com/bhagatabhijeet/yamforms.git
cd yamforms
corepack pnpm install
corepack pnpm test
node examples/demo.mjs
corepack pnpm playground   # edit YAML, use the form
```

## Packages

| Package | Purpose | Status |
|---|---|---|
| [`@yamforms/core`](packages/core) | Form model, rules and validation | Working |
| [`@yamforms/github-actions`](packages/github-actions) | Workflow file to form | Working |
| [`@yamforms/react`](packages/react) | Form renderer and themes | Working |
| `@yamforms/cli` | Lint annotations in pull requests | Planned |

## Documentation

- [Usage guide](docs/usage.md)
- [Specification](SPEC.md)
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE)
