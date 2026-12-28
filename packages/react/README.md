# @yamforms/react

```tsx
import { YamForm } from '@yamforms/react';
import '@yamforms/react/styles.css';

<YamForm form={form} theme="indigo" onSubmit={(inputs) => dispatch(inputs)} />;
```

`form` comes from `compileWorkflow` in `@yamforms/github-actions`. The button text is the `submitLabel` prop, then `form.submitLabel`, then "Submit". `onSubmit` decides what a click does.

The workflow picks the look with `# @theme`. The `theme` (`indigo`, `emerald`, `sunset`) and `mode` (`dark`, `light`) props override it.
