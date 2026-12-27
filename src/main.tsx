import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { WebsiteUpdates } from './components/WebsiteUpdates';
import './i18n';
import './index.css';
import App from './App';
import {platformRoute} from './lib/supabase';


const root=createRoot(document.getElementById('root')!);
if(platformRoute){
  import('./Platform').then(({Platform})=>root.render(<Platform/>))
}else root.render(
  <StrictMode>
    <App />
    <WebsiteUpdates />
  </StrictMode>
);
