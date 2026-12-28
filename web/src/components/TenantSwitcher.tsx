import { cn } from '../lib/utils';

type TenantOption = { slug: string; name: string };

export function TenantSwitcher({
  tenants,
  value,
  onChange,
  isAdminScreen,
}: {
  tenants: TenantOption[];
  value: string;
  onChange: (value: string) => void;
  isAdminScreen: boolean;
}): JSX.Element {
  return (
    <label className="tenant-switcher-label">
      <span className="sr-only">テナント</span>
      <select
        className={cn(
          'tenant-switcher',
          isAdminScreen && 'admin-tenant-switcher',
        )}
        aria-label="テナント"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {tenants.map((tenant) => (
          <option value={tenant.slug} key={tenant.slug}>
            {tenant.name}
          </option>
        ))}
        <option value="admin">SuperAdmin</option>
      </select>
    </label>
  );
}
