import { useState } from 'react';
import { Icon } from '../../shared/components/Icon';
import type { PlaceImage } from './places';
import styles from './PlacePhoto.module.css';

export function PlacePhoto({
  image,
  name,
  compact = false,
  linked = false,
}: {
  image: PlaceImage | null | undefined;
  name: string;
  compact?: boolean;
  linked?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const available = image && failedUrl !== image.url;
  return (
    <span className={styles.photo} data-place-photo data-compact={compact || undefined}>
      {available ? (
        <>
          <img
            key={image.url}
            src={compact ? image.smallUrl : image.thumbnailUrl}
            alt={`Ảnh ${name}`}
            srcSet={`${image.smallUrl} 320w, ${image.thumbnailUrl} 640w, ${image.url} 1280w`}
            sizes={compact ? '78px' : 'auto, (max-width: 768px) 100vw, 354px'}
            loading="lazy"
            decoding="async"
            onError={() => setFailedUrl(image.url)}
          />
          <span className={styles.credit} data-photo-credit>
            {linked ? (
              <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">
                {image.attribution}
              </a>
            ) : (
              image.attribution
            )}
          </span>
        </>
      ) : (
        <span className={styles.placeholder} role="img" aria-label={`Chưa có ảnh ${name}`}>
          <Icon name="map" size={compact ? 20 : 30} />
        </span>
      )}
    </span>
  );
}
