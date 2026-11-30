import { createContext } from 'react';

export const FinanceDraftContext = createContext<{
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  setUploadInProgress?: (uploading: boolean) => void;
} | null>(null);
