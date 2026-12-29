import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth';
import { ToastProvider } from './toast';
import { DialogHost } from './dialog';
import App from './App';
import { registerSw } from './push';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';

// 이미지가 깨져도 자리(크기)는 그대로 두고 빈 칸처럼 보이게
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
document.addEventListener(
  'error',
  (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLImageElement && el.src !== BLANK) {
      el.alt = '';
      el.src = BLANK;
      el.classList.add('img-broken');
    }
  },
  true,
);

registerSw();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
        <DialogHost />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
