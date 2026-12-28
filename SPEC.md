# YamForms v0.1 specification (draft)

YamForms turns YAML into validated, interactive web forms. v0.1 has one source: GitHub Actions `workflow_dispatch` workflows, like Swagger UI for workflows.

## 1. Principles

1. The workflow YAML is the only definition of the inputs. There is no companion schema file.
2. YamForms adds presentation and validation through `# @form` comments. GitHub ignores them.
3. YamForms reads workflow files and never writes them.

## 2. Example

```yaml
name: Deploy Service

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

      # @form {"label": "Change ticket", "showIf": {"field": "env", "equals": "prod"}, "requiredIf": {"field": "env", "equals": "prod"}, "pattern": "^CHG-[0-9]{4}$", "patternError": "Use the format CHG-1234"}
      ticket:
        type: string
        required: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      # Pass inputs through env vars. Interpolating them into the script allows shell injection.
      - env:
          TARGET: ${{ inputs.env }}
          REGION: ${{ inputs.region }}
        run: echo "Deploying to $TARGET in $REGION"
```

## 3. Annotation format

- One line, `# @form ` followed by a JSON object.
- It belongs to the input whose name is on the next non-blank, non-comment line.
- Unknown keys, invalid JSON and annotations attached to nothing are errors.

| Key | Applies to | Meaning |
|---|---|---|
| `label`, `placeholder` | all | Display text |
| `widget` | string | `input` (default) or `textarea` |
| `pattern`, `patternError` | string | Regular expression and its message |
| `minLength`, `maxLength` | string | Length bounds |
| `min`, `max` | number | Value bounds |
| `showIf` | all | Show the field only when the predicate is true |
| `requiredIf`, `forbiddenIf` | all | Conditional rules; `forbiddenIf` on a boolean forbids `true` |
| `optionsWhen` | choice | `{field, map}`: narrow the options by another field's value |

A predicate is `{"field": name}` plus exactly one of `equals`, `notEquals` or `in`.

## 4. Evaluation rules

1. Native YAML owns name, type, options, default and `required`.
2. `optionsWhen` can only narrow the native options. A value missing from them is dropped with a warning.
3. A controlling value with no entry in `map` leaves all native options available.
4. A selected value that stops being available is cleared, and the user is told.
5. A predicate that refers to a hidden field is false. Circular references are errors.
6. Hidden fields are not sent. **GitHub then applies their native default.**
7. An input with `showIf` must not be natively `required: true` without a default.
8. The server rejects unknown input names.

## 5. Parsing

Use the `yaml` package (eemeli/yaml) for structure. To find annotations, take each input key's source position and read the comment lines directly above it.

Do not read `pair.commentBefore`: it is not populated. In a test, the first input's comment was on the parent map's `commentBefore` and the second input's on its key node.

The same compiler and validator package runs in the browser, on the server and in the linter.

## 6. GitHub integration

- Register a GitHub App with Actions (read and write), Contents (read) and Metadata (read).
- Users sign in with GitHub through the same app.
- Dispatch with `POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches`. The current REST docs list a 200 response with `workflow_run_id`, `run_url` and `html_url`. With an older API version, send `return_run_details: true`.
- GitHub allows at most 25 inputs.
- `environment` inputs take their options from the repository's environments, not from the YAML.

## 7. Hosting

**Proposed: one self-hosted container** serving both the web app and the API.

- The GitHub App private key stays on the server, so a static site is not enough.
- Each organisation keeps its own key and data.
- v0.1 needs no database or Redis. Configuration is a file, sessions are signed cookies, and the audit log is JSON lines on stdout.

A hosted multi-tenant service can come later. It adds tenant isolation and custody of other people's repository access.

## 8. Access and security

Dispatching with the app's token lets a user do something their own GitHub account may not allow. The server therefore decides access on every request.

- By default, a user needs write access to the repository.
- To let others run a workflow, the operator lists the user, repository, workflow and allowed refs in the server configuration.
- Access rules are never read from the workflow file, because anyone who can push a branch could change them.
- A delegated user can dispatch only the listed refs.
- The server re-reads the YAML at the chosen ref and validates again before dispatching. If the file changed since the form loaded, it asks the user to reload.
- Regular expressions are evaluated with a linear-time engine such as RE2.
- Inputs are recorded in the audit log, so they must not carry secrets.

**Limit:** `# @form` rules apply only to runs started through YamForms. The GitHub Actions tab and the API bypass them. Anything that must always hold has to be checked inside the workflow or with environment protection rules.

## 9. Packages

| Package | Contents | Status |
|---|---|---|
| `@yamforms/core` | Form model, rules and validation, independent of GitHub | started |
| `@yamforms/github-actions` | Compiles a workflow file into a form | started |
| `@yamforms/react` | Form renderer | not started |
| `@yamforms/cli` | `yamforms lint` | not started |

## 10. Scope

In v0.1:

- Sign-in, repository and workflow list, ref selection
- Form rendering and the rules above
- Dispatch with a link to the run
- `yamforms lint` for pull requests

Later: live run status, themes, external validators (tickets, freeze windows), file uploads, SSO groups, approvals.

## 11. Open decisions

1. Is delegation to users without write access needed in v0.1? Dropping it removes most of the security work.
2. Is self-hosted first the right order?
3. Is GitHub Enterprise Server support needed? Its API may lag behind github.com.
