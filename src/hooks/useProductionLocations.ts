import { useAppSettings } from '@/features/items/api';
import { useSelectedLocation } from './useLocations';

/** Business-specific operations. Legacy businesses keep their central production setup. */
export function useProductionLocations() {
  const settings = useAppSettings();
  const { locations, locationId, loading } = useSelectedLocation();
  const atShops = settings.data?.produce_at_shops === true;
  const productionLocations = locations.filter((location) => location.is_active && (!atShops || location.kind === 'shop'));
  const defaultLocation = (atShops ? productionLocations.find((location) => location.id === locationId) : undefined)
    ?? productionLocations.find((location) => location.kind === 'kitchen') ?? productionLocations[0] ?? null;
  return { atShops, productionLocations, defaultLocation, loading: loading || settings.isLoading, error: settings.error, refetch: settings.refetch };
}
