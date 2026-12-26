import toast from 'react-hot-toast';
import i18n from '@/config/i18n';
import { sessionExpired } from '@/store/auth.slice';
import { selectCurrentUser } from '@/store/selectors';
import { setUnauthorizedHandler } from './axiosClient';

export const registerSessionHandler = store => {
  setUnauthorizedHandler(() => {
    if (!selectCurrentUser(store.getState())) return;
    store.dispatch(sessionExpired());
    toast.error(i18n.t('auth.sessionExpired'), { id: 'session-expired' });
  });
};
