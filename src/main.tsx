import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { BookmarkProvider } from './contexts/BookmarkContext';
import { AuthProvider } from './contexts/AuthContext';
import { LikeProvider } from './contexts/LikeContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ReportProvider } from './contexts/ReportContext';
import { EventFilterProvider } from './contexts/EventFilterContext';
import { EventReminderProvider } from './contexts/EventReminderContext';
import { ShareProvider } from './contexts/ShareContext';

import { SecurityRouteGuard } from './components/SecurityRouteGuard';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SecurityRouteGuard>
      <AuthProvider>
        <LikeProvider>
          <ShareProvider>
            <NotificationProvider>
              <BookmarkProvider>
                <ReportProvider>
                  <EventFilterProvider>
                    <EventReminderProvider>
                      <App />
                    </EventReminderProvider>
                  </EventFilterProvider>
                </ReportProvider>
              </BookmarkProvider>
            </NotificationProvider>
          </ShareProvider>
        </LikeProvider>
      </AuthProvider>
    </SecurityRouteGuard>
  </StrictMode>,
);
