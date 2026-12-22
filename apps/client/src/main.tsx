import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './game/Root.tsx';
import './styles.css';
import { setImported } from '@rugby/shared';
import { loadRoster } from './game/storage.ts';

// Eigene Kader aus einem Import (vor dem ersten Kader)
setImported(loadRoster());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
