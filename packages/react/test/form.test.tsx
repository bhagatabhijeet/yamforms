// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { compileWorkflow } from '@yamforms/github-actions';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { YamForm } from '../src/index.js';

const { form } = compileWorkflow(readFileSync('examples/deploy-service.yml', 'utf8'));

afterEach(cleanup);

const select = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button'));
const options = () => [...(screen.getByLabelText(/Region/) as HTMLSelectElement).options].map((o) => o.value);

describe('YamForm', () => {
  it('shows fields and options according to other values', () => {
    render(<YamForm form={form} onSubmit={() => {}} />);
    expect(options()).toEqual(['', 'us-east-1']);
    expect(screen.queryByLabelText(/Change ticket/)).toBeNull();

    select(/Environment/, 'prod');
    expect(options()).toEqual(['', 'us-east-1', 'eu-west-1']);
    expect(screen.getByLabelText(/Change ticket/)).toBeTruthy();
  });

  it('clears a selection that is no longer available and says so', () => {
    render(<YamForm form={form} onSubmit={() => {}} />);
    select(/Environment/, 'prod');
    select(/Region/, 'eu-west-1');
    select(/Environment/, 'dev');

    expect((screen.getByLabelText(/Region/) as HTMLSelectElement).value).toBe('');
    expect(screen.getByRole('status').textContent).toContain('"eu-west-1" is no longer available');
  });

  it('blocks invalid input, then submits the dispatch payload', () => {
    const onSubmit = vi.fn();
    render(<YamForm form={form} onSubmit={onSubmit} />);
    select(/Environment/, 'prod');
    submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Change ticket is required')).toBeTruthy();

    select(/Change ticket/, 'CHG-4821');
    submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Tick the box to continue')).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/change window/));
    submit();
    expect(onSubmit).toHaveBeenCalledWith({ env: 'prod', region: 'us-east-1', ticket: 'CHG-4821' });
  });

  it('takes the button text from the form, with a generic fallback', () => {
    render(<YamForm form={form} onSubmit={() => {}} />);
    expect(screen.getByRole('button').textContent).toBe('Run workflow');
    cleanup();
    render(<YamForm form={{ fields: form.fields }} onSubmit={() => {}} />);
    expect(screen.getByRole('button').textContent).toBe('Submit');
  });

  it('asks again after a value changes', () => {
    render(<YamForm form={form} onSubmit={() => {}} />);
    select(/Environment/, 'prod');
    const box = () => screen.getByLabelText(/change window/) as HTMLInputElement;
    fireEvent.click(box());
    select(/Region/, 'eu-west-1');
    expect(box().checked).toBe(false);
  });

  it('shows an error thrown by onSubmit', async () => {
    render(<YamForm form={form} onSubmit={() => Promise.reject(new Error('403 from GitHub'))} />);
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('403 from GitHub');
  });
});
