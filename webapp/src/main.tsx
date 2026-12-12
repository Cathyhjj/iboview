import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './theme.css';
import './components/appearance-tabs.css';
import './workspace.css';

createRoot(document.getElementById('root')!).render(<App />);
