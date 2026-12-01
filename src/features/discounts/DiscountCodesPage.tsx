import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Checkbox, DataTable, Dialog, PageHeader, TextField, useToast, type DataTableColumn } from '@/components';
import { queryKeys } from '@/lib/queryKeys';
import { rpcErrorMessage } from '@/lib/rpc';
import { saveDiscountCode, useDiscountCodes, type ManagedDiscountCode } from './api';

// ds-exception: Title Case UI names requested by the user (README §8.2).
export default function DiscountCodesPage() {
  const codes = useDiscountCodes();
  const [editing, setEditing] = useState<ManagedDiscountCode | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const rows = (codes.data ?? []).filter((code) => `${code.name} ${code.code}`.toLowerCase().includes(search.trim().toLowerCase()));
  const columns: DataTableColumn<ManagedDiscountCode>[] = [
    { key: 'name', header: 'Name', sortable: true, render: (code) => <strong>{code.name}</strong> },
    { key: 'code', header: 'Discount Code', mono: true, sortable: true },
    { key: 'percent', header: 'Percent Off', align: 'right', sortable: true, render: (code) => `${code.percent}%` },
    { key: 'status', header: 'Status', render: (code) => <Badge tone={code.is_active ? 'success' : 'neutral'}>{code.is_active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'edit', header: 'Actions', render: (code) => <Button size="sm" onClick={() => setEditing(code)} aria-label={`Edit ${code.name}`}>Edit</Button> },
  ];
  return <div className="gz-stack">
    <PageHeader title="Discount Codes" breadcrumb={[{ label: 'Stock' }, { label: 'Discount Codes' }]} subtitle="Create and manage the codes available at your registers."
      actions={<Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Add Discount Code</Button>} />
    {codes.isError && <Alert tone="danger" title="Could not load discount codes" action={<Button onClick={() => void codes.refetch()}>Try Again</Button>}>{rpcErrorMessage(codes.error)}</Alert>}
    <TextField label="Search Discount Codes" icon="search" value={search} onChange={(e) => setSearch(e.target.value)} />
    <DataTable aria-label="Discount Codes" columns={columns} rows={rows} loading={codes.isLoading} defaultSort={{ key: 'name', dir: 'asc' }} empty={codes.isError ? 'Retry loading discount codes.' : 'No discount codes match. Add a code or clear the search.'} />
    {editing !== null && <DiscountCodeDialog key={editing === 'new' ? 'new' : editing.id} code={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
  </div>;
}

function DiscountCodeDialog({ code, onClose }: { code: ManagedDiscountCode | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(code?.name ?? '');
  const [value, setValue] = useState(code?.code ?? '');
  const [percent, setPercent] = useState(String(code?.percent ?? ''));
  const [active, setActive] = useState(code?.is_active ?? true);
  const [attempted, setAttempted] = useState(false);
  const nameError = name.trim().length < 1 || name.trim().length > 100 ? 'Enter a name of 1–100 characters.' : undefined;
  const codeError = !/^[A-Za-z0-9_-]{1,40}$/.test(value.trim()) ? 'Use 1–40 letters, numbers, underscores or hyphens.' : undefined;
  const percentError = !Number.isFinite(Number(percent)) || Number(percent) <= 0 || Number(percent) > 100 || !/^\d+(\.\d{1,2})?$/.test(percent) ? 'Enter a percentage greater than 0 and at most 100, with up to two decimals.' : undefined;
  const save = useMutation({
    mutationFn: () => saveDiscountCode({ name: name.trim(), code: value.trim(), percent: Number(percent), is_active: active }, code?.id ?? null),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.discounts.all });
      toast.success('Discount code saved');
      onClose();
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    setAttempted(true);
    if (!nameError && !codeError && !percentError && !save.isPending) save.mutate();
  }
  return <Dialog open title={code ? 'Edit Discount Code' : 'Add Discount Code'} onClose={save.isPending ? () => undefined : onClose}
    footer={<><Button onClick={onClose} disabled={save.isPending}>Cancel</Button><Button variant="primary" type="submit" form="discount-code-form" disabled={save.isPending}>{save.isPending ? 'Saving' : 'Save Discount Code'}</Button></>}>
    <form id="discount-code-form" onSubmit={submit} noValidate className="gz-stack gz-stack--sm">
      <TextField label="Name" required maxLength={100} value={name} disabled={save.isPending} onChange={(e) => setName(e.target.value)} error={attempted ? nameError : undefined} />
      <TextField label="Discount Code" required maxLength={40} autoComplete="off" spellCheck={false} value={value} disabled={save.isPending} onChange={(e) => setValue(e.target.value)} error={attempted ? codeError : undefined} hint="Codes ignore capitalization and surrounding spaces." />
      <TextField label="Percent Off" required type="number" min="0.01" max="100" step="0.01" inputMode="decimal" suffix="%" value={percent} disabled={save.isPending} onChange={(e) => setPercent(e.target.value)} error={attempted ? percentError : undefined} />
      <Checkbox label="Active" checked={active} disabled={save.isPending} onChange={(e) => setActive(e.target.checked)} />
      <p className="text-body-sm gz-muted">Inactive codes cannot be applied at checkout. Codes cannot be combined with manual overrides.</p>
      {save.isError && <Alert tone="danger" title="Could not save discount code">{rpcErrorMessage(save.error)}</Alert>}
    </form>
  </Dialog>;
}
