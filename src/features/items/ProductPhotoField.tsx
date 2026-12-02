import { useRef, useState } from 'react';
import { Alert, Button } from '@/components';
import { queryKeys } from '@/lib/queryKeys';
import { rpc, rpcErrorMessage } from '@/lib/rpc';
import { supabase } from '@/lib/supabase';
import type { Item } from '@/types/domain';
import { useMutation, useQueryClient } from '@tanstack/react-query';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// ds-exception: Title Case for new UI labels follows README §8.2.
const PHOTO_LABEL = 'Product Photo';
const photoAction = (hasPhoto: boolean, uploading: boolean) => uploading ? 'Uploading Photo' : hasPhoto ? 'Replace Photo' : 'Upload Photo';

export function ProductPhotoField({ item }: { item: Item }) {
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const photo = useMutation({
    mutationFn: async (file: File) => {
      if (!TYPES.has(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.');
      if (file.size > MAX_BYTES) throw new Error('Choose an image smaller than 5 MB.');
      const path = `${item.business_id}/${item.id}/cover`;
      const { error: uploadError } = await supabase.storage.from('product-images').upload(path, file, {
        upsert: true, contentType: file.type, cacheControl: '0',
      });
      if (uploadError) throw new Error(uploadError.message);
      await rpc.setItemProductImage({ item_id: item.id, image_path: path });
    },
    onSuccess: async () => {
      setError(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.items.all }),
        qc.invalidateQueries({ queryKey: queryKeys.catalog.all }),
      ]);
    },
    onError: (cause) => setError(rpcErrorMessage(cause)),
  });
  const preview = item.image_path
    ? supabase.storage.from('product-images').getPublicUrl(item.image_path).data.publicUrl
    : null;

  return (
    <section className="gz-stack gz-stack--sm" aria-label={PHOTO_LABEL}>
      <div className="text-body-strong">{PHOTO_LABEL}</div>
      <div className="gz-row" style={{ alignItems: 'center' }}>
        <div className="item-photo-preview">
          {preview ? <img src={preview} alt={`Current photo of ${item.name}`} /> : <span className="text-body-sm gz-muted">No photo added</span>}
        </div>
        <div className="gz-stack gz-stack--sm">
          <input
            ref={input}
            className="gz-sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Choose product photo"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) photo.mutate(file);
              event.currentTarget.value = '';
            }}
          />
          <Button variant="secondary" onClick={() => input.current?.click()} disabled={photo.isPending}>
            {photoAction(Boolean(preview), photo.isPending)}
          </Button>
          <span className="text-body-sm gz-muted">JPEG, PNG or WebP, up to 5 MB.</span>
        </div>
      </div>
      {error && <Alert tone="danger" title="Could not upload photo">{error}</Alert>}
    </section>
  );
}
