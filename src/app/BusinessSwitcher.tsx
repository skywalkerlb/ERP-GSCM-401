import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { Select } from '@/components/Select';
import { useAuth } from '@/hooks/useAuth';
import { selectedBusiness, selectBusiness } from '@/lib/businessContext';
import { appPath } from '@/lib/appUrl';
import { homeFor } from '@/hooks/useRole';

export function BusinessSwitcher() {
  const [error, setError] = useState('');
  const { profile } = useAuth();
  const memberships = profile?.memberships;
  if (!memberships?.length) return null;
  return <><Select className="app-business-switcher" label="Business" value={selectedBusiness()?.business_id ?? profile?.business_id ?? ''} options={[...memberships.map(b => ({ value: b.business_id, label: b.name })), { value: 'create', label: 'Create a business' }]} onChange={event => {
    if (event.target.value === 'create') { window.location.assign(appPath('/create-business')); return; }
    const business = memberships.find(b => b.business_id === event.target.value);
    if (!business) return;
    // A fresh document discards old components, pending requests and cached business data.
    try { selectBusiness(business); window.location.assign(appPath(homeFor(business.role))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not switch business. Try again.'); }
  }} />{error && <Alert tone="warning" title="Could not switch business">{error}</Alert>}</>;
}
