import { compileWorkflow } from '@yamforms/github-actions';
import { YamForm, type Theme } from '@yamforms/react';
import '@yamforms/react/styles.css';
import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import example from '../../deploy-service.yml?raw';
import './playground.css';

const themes: Theme[] = ['indigo', 'emerald', 'sunset'];

function App() {
  const [source, setSource] = useState(example);
  const [theme, setTheme] = useState<Theme>();
  const [payload, setPayload] = useState<Record<string, string>>();
  const { form, errors, warnings } = useMemo(() => compileWorkflow(source), [source]);

  function edit(next: string) {
    setSource(next);
    setPayload(undefined);
  }

  return (
    <main>
      <header>
        <h1>YamForms playground</h1>
        <label>
          Theme{' '}
          <select value={theme ?? ''} onChange={(e) => setTheme((e.target.value || undefined) as Theme | undefined)}>
            <option value="">from YAML</option>
            {themes.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => edit(example)}>
          Reset
        </button>
      </header>
      <section>
        <h2>Workflow YAML</h2>
        <textarea aria-label="Workflow YAML" value={source} spellCheck={false} onChange={(e) => edit(e.target.value)} />
      </section>
      <section>
        <h2>Form</h2>
        {errors.map((message) => (
          <p key={message} className="error">{message}</p>
        ))}
        {warnings.map((message) => (
          <p key={message} className="warning">{message}</p>
        ))}
        {errors.length === 0 && form.fields.length > 0 && <YamForm form={form} theme={theme} onSubmit={setPayload} />}
        {errors.length === 0 && form.fields.length === 0 && <p>No workflow_dispatch inputs found.</p>}
        <h2>Dispatch payload</h2>
        <pre>{payload ? JSON.stringify({ ref: 'main', inputs: payload }, null, 2) : 'Submit the form to see it. Nothing is sent to GitHub.'}</pre>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
