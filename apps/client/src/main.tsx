import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './game/Root.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
